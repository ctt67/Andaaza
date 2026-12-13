-- Guests (anonymous accounts) now count: on leaderboards and in fan armies, at half points.
-- Scores stay stored at full value; the guest halving is applied when points are read, so a
-- guest who signs in (same account, is_anonymous flips to false) gets full points straight away.
-- Crowd counts and tiers (pick_tier, settle_event's crowd share, get_crowd) still ignore guests,
-- so nobody can game Dark horse / Leader with throwaway guest sessions. Test users stay excluded.

create or replace function public.is_guest(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select u.is_anonymous from auth.users u where u.id = p_user), false)
$$;
revoke all on function public.is_guest(uuid) from public;

-- +5 for playing stays whole; everything else (tier points, Double Down) is halved for guests.
create or replace function public.guest_pts(p_points integer, p_guest boolean)
returns integer language sql immutable as $$
  select case when p_points is null then null
              when p_guest then 5 + round((p_points - 5) / 2.0)::int
              else p_points end
$$;

-- Stable nickname for a guest with no profile name, e.g. "Fan #4821".
create or replace function public.guest_name(p_user uuid)
returns text language sql immutable as $$
  select 'Fan #' || ((abs(hashtext(p_user::text)) % 9000) + 1000)::text
$$;

-- Leaderboards: everyone except test users; guests halved and tagged.
drop function if exists public.get_leaderboard(uuid);
create function public.get_leaderboard(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint, is_guest boolean)
language sql stable security definer set search_path = public as $$
  select sc.user_id,
         coalesce(nullif(trim(pr.display_name), ''), public.guest_name(sc.user_id)),
         sum(public.guest_pts(sc.points, coalesce(u.is_anonymous, false)))::bigint,
         count(*) filter (where exists (
           select 1 from public.picks pk join public.results r on r.event_id = pk.event_id and r.option_id = pk.option_id
           where pk.id = sc.pick_id))::bigint,
         coalesce(u.is_anonymous, false)
  from public.scores sc
  join public.events e on e.id = sc.event_id
  join auth.users u on u.id = sc.user_id
  left join public.profiles pr on pr.id = sc.user_id
  where (p_season is null or e.season_id = p_season)
    and not public.is_test_user(sc.user_id)
  group by sc.user_id, pr.display_name, u.is_anonymous
  order by 3 desc, 4 desc, 2
  limit 100
$$;
grant execute on function public.get_leaderboard(uuid) to anon, authenticated;

drop function if exists public.get_leaderboard_week(uuid);
create function public.get_leaderboard_week(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint, is_guest boolean)
language sql stable security definer set search_path = public as $$
  select sc.user_id,
         coalesce(nullif(trim(pr.display_name), ''), public.guest_name(sc.user_id)),
         sum(public.guest_pts(sc.points, coalesce(u.is_anonymous, false)))::bigint,
         count(*) filter (where exists (
           select 1 from public.picks pk join public.results r on r.event_id = pk.event_id and r.option_id = pk.option_id
           where pk.id = sc.pick_id))::bigint,
         coalesce(u.is_anonymous, false)
  from public.scores sc
  join public.events e on e.id = sc.event_id
  join auth.users u on u.id = sc.user_id
  left join public.profiles pr on pr.id = sc.user_id
  where (p_season is null or e.season_id = p_season)
    and not public.is_test_user(sc.user_id)
    and sc.created_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
  group by sc.user_id, pr.display_name, u.is_anonymous
  order by 3 desc, 4 desc, 2
  limit 100
$$;
grant execute on function public.get_leaderboard_week(uuid) to anon, authenticated;

-- Armies: guests are members too; their points count at half.
create or replace function public.army_standings(p_season uuid)
returns table (option_id uuid, label text, points bigint, week_points bigint, fans bigint, rank_now integer, rank_before integer, evicted boolean)
language sql stable security definer set search_path = public as $$
  with ev as (select public.army_event(p_season) as id),
  gone as (select public.evicted_options(p_season) as id),
  week_start as (select (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as t),
  members as (
    select p.option_id, p.user_id
    from public.picks p
    where p.event_id = (select id from ev) and not public.is_test_user(p.user_id)
  ),
  pts as (
    select sc.user_id,
           sum(public.guest_pts(sc.points, coalesce(u.is_anonymous, false))) as total,
           sum(public.guest_pts(sc.points, coalesce(u.is_anonymous, false))) filter (where sc.created_at >= (select t from week_start)) as week,
           sum(public.guest_pts(sc.points, coalesce(u.is_anonymous, false))) filter (where sc.created_at < (select t from week_start)) as before
    from public.scores sc
    join public.events e on e.id = sc.event_id and e.season_id = p_season
    join auth.users u on u.id = sc.user_id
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

drop function if exists public.army_fans(uuid, uuid);
create function public.army_fans(p_season uuid, p_option uuid)
returns table (user_id uuid, display_name text, points bigint, week_points bigint, rnk integer, is_me boolean, is_guest boolean)
language sql stable security definer set search_path = public as $$
  with week_start as (select (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as t),
  members as (
    select p.user_id, coalesce(u.is_anonymous, false) as guest
    from public.picks p
    join auth.users u on u.id = p.user_id
    where p.event_id = public.army_event(p_season) and p.option_id = p_option
      and not public.is_test_user(p.user_id)
  ),
  ranked as (
    select m.user_id, m.guest,
           coalesce(nullif(trim(pr.display_name), ''), public.guest_name(m.user_id)) as display_name,
           coalesce(sum(public.guest_pts(sc.points, m.guest)), 0)::bigint as points,
           coalesce(sum(public.guest_pts(sc.points, m.guest)) filter (where sc.created_at >= (select t from week_start)), 0)::bigint as week_points,
           (rank() over (order by coalesce(sum(public.guest_pts(sc.points, m.guest)), 0) desc))::int as rnk
    from members m
    left join public.profiles pr on pr.id = m.user_id
    left join public.scores sc on sc.user_id = m.user_id
      and sc.event_id in (select id from public.events where season_id = p_season)
    group by m.user_id, m.guest, pr.display_name
  )
  select user_id, display_name, points, week_points, rnk, user_id = auth.uid(), guest
  from ranked
  where rnk <= 10 or user_id = auth.uid()
  order by rnk, display_name
$$;
grant execute on function public.army_fans(uuid, uuid) to anon, authenticated;

-- The player's own numbers, halved while they're a guest.
create or replace function public.get_my_picks()
returns table (pick_id uuid, event_id uuid, event_title text, season_name text, option_label text, lock_at timestamptz, event_status text, is_correct boolean, points integer, doubled boolean, picked_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, e.id, e.title, s.name, o.label, e.lock_at, e.status,
         case when e.status = 'settled' then exists (
           select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id) end,
         public.guest_pts(sc.points, public.is_guest(auth.uid())),
         p.doubled, p.updated_at
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.scores sc on sc.pick_id = p.id
  where p.user_id = auth.uid()
  order by e.lock_at desc
$$;

create or replace function public.get_my_stats()
returns table (points bigint, streak integer, best_streak integer, settled integer, correct integer)
language sql stable security definer set search_path = public as $$
  with mine as (
    select e.lock_at,
           exists (select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id) as ok
    from public.picks p
    join public.events e on e.id = p.event_id
    where p.user_id = auth.uid() and e.status = 'settled'
  ),
  ordered as (
    select ok, row_number() over (order by lock_at desc) as rn,
           row_number() over (order by lock_at) - row_number() over (partition by ok order by lock_at) as grp
    from mine
  )
  select
    (select coalesce(sum(public.guest_pts(points, public.is_guest(auth.uid()))), 0)::bigint from public.scores where user_id = auth.uid()),
    coalesce((select min(rn) - 1 from ordered where not ok), (select count(*) from ordered))::int,
    coalesce((select max(n) from (select count(*) as n from ordered where ok group by grp) g), 0)::int,
    (select count(*) from mine)::int,
    (select count(*) from mine where ok)::int
$$;

create or replace function public.get_receipt(p_pick uuid)
returns table (pick_id uuid, user_id uuid, display_name text, event_id uuid, event_title text, season_name text, option_label text, picked_at timestamptz, lock_at timestamptz, event_status text, option_picks bigint, total_picks bigint, is_correct boolean, points integer, doubled boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.user_id, coalesce(pr.display_name, 'A fan'), e.id, e.title, s.name, o.label, p.updated_at, e.lock_at, e.status,
    (select count(*) from public.picks x join auth.users u on u.id = x.user_id
      where x.option_id = p.option_id and (not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id))),
    (select count(*) from public.picks x join auth.users u on u.id = x.user_id
      where x.event_id = p.event_id and (not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id))),
    case when e.status = 'settled' then exists (
      select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id) else null end,
    public.guest_pts(sc.points, public.is_guest(p.user_id)),
    p.doubled
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.profiles pr on pr.id = p.user_id
  left join public.scores sc on sc.pick_id = p.id
  where p.id = p_pick
$$;

create or replace function public.pending_pushes()
returns table (endpoint text, p256dh text, auth text, user_id uuid, event_id uuid, event_title text, season_slug text, picked text, called boolean, winners text, points integer, signed_in boolean)
language sql stable security definer set search_path = public as $$
  select ps.endpoint, ps.p256dh, ps.auth, ps.user_id, e.id, e.title, s.slug, o.label,
    exists (select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id),
    (select string_agg(wo.label, ' and ' order by wo.sort) from public.results r join public.options wo on wo.id = r.option_id where r.event_id = e.id),
    coalesce(public.guest_pts(sc.points, coalesce(u.is_anonymous, false)), 0),
    not coalesce(u.is_anonymous, false)
  from public.push_subscriptions ps
  join public.picks p on p.user_id = ps.user_id
  join public.events e on e.id = p.event_id and e.status = 'settled'
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  join auth.users u on u.id = ps.user_id
  left join public.scores sc on sc.pick_id = p.id
  where (select max(r.settled_at) from public.results r where r.event_id = e.id) > now() - interval '2 days'
    and not exists (select 1 from public.push_log pl where pl.endpoint = ps.endpoint and pl.event_id = e.id)
    and ps.failures < 3 and (select max(r.settled_at) from public.results r where r.event_id = e.id) > ps.created_at
  order by ps.endpoint
  limit 1000
$$;
