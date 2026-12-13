-- Evicted contestants: anyone who is a result of a settled 'eviction' question in the season.
-- (Roadies vote-outs name gang leaders, not contestants, so only 'eviction' counts.)
create or replace function public.evicted_options(p_season uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select o.id
  from public.options o
  join public.events e on e.id = o.event_id and e.season_id = p_season
  where lower(trim(o.label)) in (
    select lower(trim(wo.label))
    from public.results r
    join public.options wo on wo.id = r.option_id
    join public.events ev on ev.id = r.event_id
    where ev.season_id = p_season and ev.kind = 'eviction' and ev.status = 'settled'
  )
$$;
revoke all on function public.evicted_options(uuid) from public;
grant execute on function public.evicted_options(uuid) to anon, authenticated;

-- Tiers ignore picks on evicted names, so they can't skew who is Leader or Dark horse.
create or replace function public.pick_tier(p_event uuid, p_option uuid, p_user uuid)
returns table (tier text, pts integer)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_total bigint; v_mine bigint; v_max bigint; v_season uuid;
begin
  select season_id into v_season from public.events where id = p_event;
  with gone as (select public.evicted_options(v_season) as id),
  c as (
    select p.option_id, count(*) as n
    from public.picks p
    where p.event_id = p_event and p.user_id <> p_user and not public.is_test_user(p.user_id)
      and p.option_id not in (select id from gone)
    group by p.option_id
  )
  select coalesce(sum(n), 0), coalesce(max(n), 0), coalesce(max(n) filter (where option_id = p_option), 0)
    into v_total, v_max, v_mine
  from c;
  if v_total < 10 then return query select 'race'::text, 75;
  elsif v_mine = v_max then return query select 'leader'::text, 50;
  elsif v_mine::numeric / v_total >= 0.15 then return query select 'race'::text, 75;
  else return query select 'dark'::text, 100;
  end if;
end;
$$;
revoke all on function public.pick_tier(uuid, uuid, uuid) from public, anon, authenticated;

-- No new or changed picks on an evicted contestant.
create or replace function public.picks_set_tier()
returns trigger language plpgsql security definer set search_path = public
as $$
declare r record; v_season uuid;
begin
  if tg_op = 'UPDATE' and new.option_id = old.option_id then
    new.tier := old.tier; new.tier_points := old.tier_points; return new;
  end if;
  select season_id into v_season from public.events where id = new.event_id;
  if new.option_id in (select public.evicted_options(v_season)) then
    raise exception 'That contestant has been evicted. Pick someone still in the house.' using errcode = 'P0001';
  end if;
  select * into r from public.pick_tier(new.event_id, new.option_id, new.user_id);
  new.tier := r.tier; new.tier_points := r.pts;
  return new;
end;
$$;

-- Army standings: evicted armies are flagged and ranked after everyone still in.
drop function if exists public.army_standings(uuid);
create function public.army_standings(p_season uuid)
returns table (option_id uuid, label text, points bigint, week_points bigint, fans bigint, rank_now int, rank_before int, evicted boolean)
language sql stable security definer set search_path = public
as $$
  with ev as (select public.army_event(p_season) as id),
  gone as (select public.evicted_options(p_season) as id),
  week_start as (select (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as t),
  members as (
    select p.option_id, p.user_id
    from public.picks p
    join auth.users u on u.id = p.user_id
    where p.event_id = (select id from ev)
      and not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id)
  ),
  pts as (
    select sc.user_id,
           sum(sc.points) as total,
           sum(sc.points) filter (where sc.created_at >= (select t from week_start)) as week,
           sum(sc.points) filter (where sc.created_at < (select t from week_start)) as before
    from public.scores sc
    join public.events e on e.id = sc.event_id and e.season_id = p_season
    group by sc.user_id
  ),
  agg as (
    select o.id as option_id, o.label, o.sort,
           o.id in (select id from gone) as evicted,
           coalesce(sum(pts.total), 0)::bigint as points,
           coalesce(sum(pts.week), 0)::bigint as week_points,
           coalesce(sum(pts.before), 0)::bigint as before_points,
           count(m.user_id)::bigint as fans
    from public.options o
    left join members m on m.option_id = o.id
    left join pts on pts.user_id = m.user_id
    where o.event_id = (select id from ev)
    group by o.id, o.label, o.sort
  )
  select option_id, label, points, week_points, fans,
         (rank() over (order by evicted, points desc, fans desc, sort))::int,
         (rank() over (order by evicted, before_points desc, fans desc, sort))::int,
         evicted
  from agg
  order by evicted, points desc, fans desc, sort
$$;
revoke all on function public.army_standings(uuid) from public;
grant execute on function public.army_standings(uuid) to anon, authenticated;
