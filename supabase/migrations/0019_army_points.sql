-- Fan army points. Your army is your current pick on the season's "who wins" question.
-- An army's points are its current fans' points from that season (they move with you if you switch).
-- Weekly = points earned since Monday 00:00 IST. Movement compares the season ranking now
-- with the season ranking at the start of this week.

create or replace function public.army_event(p_season uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select e.id from public.events e
  where e.season_id = p_season and e.kind in ('winner', 'gang_winner')
  order by (e.status = 'open') desc, e.lock_at desc
  limit 1
$$;

create or replace function public.army_standings(p_season uuid)
returns table (option_id uuid, label text, points bigint, week_points bigint, fans bigint, rank_now int, rank_before int)
language sql
stable
security definer
set search_path = public
as $$
  with ev as (select public.army_event(p_season) as id),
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
         (rank() over (order by points desc, fans desc, sort))::int,
         (rank() over (order by before_points desc, fans desc, sort))::int
  from agg
  order by points desc, fans desc, sort
$$;

-- An army's top fans by season points, plus the caller's own spot.
create or replace function public.army_fans(p_season uuid, p_option uuid)
returns table (user_id uuid, display_name text, points bigint, week_points bigint, rnk int, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with week_start as (select (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as t),
  members as (
    select p.user_id
    from public.picks p
    join auth.users u on u.id = p.user_id
    where p.event_id = public.army_event(p_season) and p.option_id = p_option
      and not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id)
  ),
  ranked as (
    select m.user_id, coalesce(pr.display_name, 'A fan') as display_name,
           coalesce(sum(sc.points), 0)::bigint as points,
           coalesce(sum(sc.points) filter (where sc.created_at >= (select t from week_start)), 0)::bigint as week_points,
           (rank() over (order by coalesce(sum(sc.points), 0) desc))::int as rnk
    from members m
    left join public.profiles pr on pr.id = m.user_id
    left join public.scores sc on sc.user_id = m.user_id
      and sc.event_id in (select id from public.events where season_id = p_season)
    group by m.user_id, pr.display_name
  )
  select user_id, display_name, points, week_points, rnk, user_id = auth.uid()
  from ranked
  where rnk <= 10 or user_id = auth.uid()
  order by rnk, display_name
$$;

revoke all on function public.army_event(uuid) from public;
revoke all on function public.army_standings(uuid) from public;
revoke all on function public.army_fans(uuid, uuid) from public;
grant execute on function public.army_event(uuid) to anon, authenticated;
grant execute on function public.army_standings(uuid) to anon, authenticated;
grant execute on function public.army_fans(uuid, uuid) to anon, authenticated;

-- Weekly leaderboard: "correct" means matched a result (wrong picks now score 5 for playing).
create or replace function public.get_leaderboard_week(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint)
language sql stable security definer set search_path = public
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
    and sc.created_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
  group by pr.id, pr.display_name
  order by 3 desc, 4 desc, pr.display_name
  limit 100
$$;
