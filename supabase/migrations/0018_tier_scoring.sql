-- Tier scoring: points freeze at the moment you pick.
--   Leader (most-picked name) 50, In the race (15%+ of picks) 75, Dark horse (<15%) 100.
--   Until a question has 10 picks from others, every name counts as In the race.
-- Every settled pick also earns 5 points just for playing.

alter table public.picks add column if not exists tier text;
alter table public.picks add column if not exists tier_points integer;

create or replace function public.pick_tier(p_event uuid, p_option uuid, p_user uuid)
returns table (tier text, pts integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total bigint;
  v_mine bigint;
  v_max bigint;
begin
  with c as (
    select p.option_id, count(*) as n
    from public.picks p
    where p.event_id = p_event and p.user_id <> p_user and not public.is_test_user(p.user_id)
    group by p.option_id
  )
  select coalesce(sum(n), 0), coalesce(max(n), 0), coalesce(max(n) filter (where option_id = p_option), 0)
    into v_total, v_max, v_mine
  from c;

  if v_total < 10 then
    return query select 'race'::text, 75;
  elsif v_mine = v_max then
    return query select 'leader'::text, 50;
  elsif v_mine::numeric / v_total >= 0.15 then
    return query select 'race'::text, 75;
  else
    return query select 'dark'::text, 100;
  end if;
end;
$$;
revoke all on function public.pick_tier(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.picks_set_tier()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  -- Clients can never set their own tier: it's recomputed on a new or changed option, kept otherwise.
  if tg_op = 'UPDATE' and new.option_id = old.option_id then
    new.tier := old.tier;
    new.tier_points := old.tier_points;
    return new;
  end if;
  select * into r from public.pick_tier(new.event_id, new.option_id, new.user_id);
  new.tier := r.tier;
  new.tier_points := r.pts;
  return new;
end;
$$;

-- Settle with frozen tiers plus 5 for playing. Double Down: x2 if right, -25 if wrong.
create or replace function public.settle_event(p_event uuid, p_options uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total bigint;
begin
  if p_options is null or array_length(p_options, 1) is null then
    raise exception 'Choose at least one winning option';
  end if;
  if exists (select 1 from unnest(p_options) as x(id) where x.id not in (select id from public.options where event_id = p_event)) then
    raise exception 'Option does not belong to this event';
  end if;

  delete from public.scores where event_id = p_event;
  delete from public.results where event_id = p_event;
  insert into public.results (event_id, option_id) select p_event, x.id from unnest(p_options) as x(id);

  select count(*) into v_total
  from public.picks p join auth.users u on u.id = p.user_id
  where p.event_id = p_event and not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id);

  insert into public.scores (pick_id, user_id, event_id, points, crowd_share)
  select
    p.id, p.user_id, p.event_id,
    case
      when p.option_id = any (p_options) then coalesce(p.tier_points, 75) * (case when p.doubled then 2 else 1 end)
      when p.doubled then -25
      else 0
    end + 5,
    round(coalesce(c.cnt, 0)::numeric / greatest(v_total, 1), 4)
  from public.picks p
  left join (
    select p2.option_id, count(*) as cnt
    from public.picks p2 join auth.users u on u.id = p2.user_id
    where p2.event_id = p_event and not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id)
    group by p2.option_id
  ) c on c.option_id = p.option_id
  where p.event_id = p_event;

  update public.events set status = 'settled' where id = p_event;
end;
$$;

-- "Correct" now means the pick matched a result, not "scored above zero".
create or replace function public.get_leaderboard(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint)
language sql
stable
security definer
set search_path = public
as $$
  select pr.id, pr.display_name, sum(sc.points)::bigint,
         count(*) filter (where exists (
           select 1 from public.picks pk join public.results r on r.event_id = pk.event_id and r.option_id = pk.option_id
           where pk.id = sc.pick_id))::bigint
  from public.scores sc
  join public.events e on e.id = sc.event_id
  join public.profiles pr on pr.id = sc.user_id
  join auth.users u on u.id = sc.user_id
  where (p_season is null or e.season_id = p_season)
    and not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id)
  group by pr.id, pr.display_name
  order by 3 desc, 4 desc, pr.display_name
  limit 100
$$;

-- Result emails need to know right vs wrong now that wrong picks score 5.
drop function if exists public.pending_result_emails();
create function public.pending_result_emails()
returns table (pick_id uuid, user_id uuid, email text, display_name text, opted_out boolean, season_name text,
               season_slug text, show_language text, event_title text, picked text, winners text, points integer,
               doubled boolean, settled_at timestamptz, called boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.user_id,
         coalesce(pr.contact_email, case when u.email ilike '%@u.andaaza.in' then null else u.email end),
         coalesce(pr.display_name, 'there'), coalesce(pr.email_opt_out, false),
         s.name, s.slug, sh.language, e.title, o.label,
         (select string_agg(wo.label, ', ' order by wo.sort) from public.results r join public.options wo on wo.id = r.option_id where r.event_id = e.id),
         coalesce(sc.points, 0), coalesce(p.doubled, false),
         (select max(r.settled_at) from public.results r where r.event_id = e.id),
         exists (select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id)
  from public.picks p
  join public.events e on e.id = p.event_id and e.status = 'settled'
  join public.seasons s on s.id = e.season_id
  join public.shows sh on sh.id = s.show_id
  join public.options o on o.id = p.option_id
  join auth.users u on u.id = p.user_id and not coalesce(u.is_anonymous, false)
  left join public.profiles pr on pr.id = p.user_id
  left join public.scores sc on sc.pick_id = p.id
  where (pr.contact_email is not null or (u.email is not null and u.email not ilike '%@u.andaaza.in'))
    and not exists (select 1 from public.result_emails re where re.pick_id = p.id)
    and (select max(r.settled_at) from public.results r where r.event_id = e.id) > now() - interval '3 days'
  order by p.user_id
  limit 2000
$$;
revoke all on function public.pending_result_emails() from public, anon, authenticated;
grant execute on function public.pending_result_emails() to service_role;

-- Give open picks a tier from the crowd as it stands today (before the trigger exists, so it doesn't interfere).
alter table public.picks disable trigger picks_updated_at;
update public.picks p
set (tier, tier_points) = (select t.tier, t.pts from public.pick_tier(p.event_id, p.option_id, p.user_id) t)
where exists (select 1 from public.events e where e.id = p.event_id and e.status = 'open' and e.kind <> 'poll');
alter table public.picks enable trigger picks_updated_at;

drop trigger if exists picks_set_tier on public.picks;
create trigger picks_set_tier before insert or update on public.picks
  for each row execute function public.picks_set_tier();
