-- Bigg Boss-dle (daily guess-the-housemate) and daily streaks.
-- Points from both go to the player's overall points and to every fan army they're in.
-- Guests get half, like predictions. Everything runs through SECURITY DEFINER RPCs;
-- the tables themselves are closed to clients so the answer never leaks.

create or replace function public.ist_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

create table if not exists public.dle_people (
  id serial primary key,
  name text not null unique,
  season int not null,
  result text not null,   -- Winner | Runner-up
  work text not null,     -- Actor | Music | Comedian | Sports | Model | Reality star | Other
  gender text not null    -- M | F
);

create table if not exists public.dle_days (
  day date primary key,
  person_id int not null references public.dle_people(id)
);

create table if not exists public.dle_plays (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  guesses int[] not null default '{}',
  solved boolean not null default false,
  hint boolean not null default false,
  points int not null default 0,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table if not exists public.daily_points (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null,     -- dle | streak
  points int not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day, kind)
);
create index if not exists daily_points_user on public.daily_points(user_id);

create table if not exists public.daily_activity (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  streak int not null,
  saver_used boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.dle_people enable row level security;
alter table public.dle_days enable row level security;
alter table public.dle_plays enable row level security;
alter table public.daily_points enable row level security;
alter table public.daily_activity enable row level security;

-- Daily points as the player sees them: guests get half.
create or replace function public.guest_half(p_points integer, p_guest boolean)
returns integer language sql immutable as $$
  select case when p_guest then round(p_points / 2.0)::int else p_points end
$$;

-- Streak: the first thing a player does on a day (a pick, a poll vote, a Bigg Boss-dle guess)
-- marks the day. Missing one day is forgiven once per week (the streak saver).
-- Bonus = 3 x (streak - 1), max 21.
create or replace function public.mark_active(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.ist_today();
  v_prev int;
  v_streak int;
  v_saver boolean := false;
begin
  if p_user is null then return 0; end if;
  select streak into v_streak from public.daily_activity where user_id = p_user and day = v_today;
  if found then return v_streak; end if;

  select streak into v_prev from public.daily_activity where user_id = p_user and day = v_today - 1;
  if v_prev is not null then
    v_streak := v_prev + 1;
  else
    select streak into v_prev from public.daily_activity where user_id = p_user and day = v_today - 2;
    if v_prev is not null and not exists (
      select 1 from public.daily_activity
      where user_id = p_user and saver_used
        and date_trunc('week', day) = date_trunc('week', v_today)
    ) then
      v_streak := v_prev + 1;
      v_saver := true;
    else
      v_streak := 1;
    end if;
  end if;

  insert into public.daily_activity (user_id, day, streak, saver_used)
  values (p_user, v_today, v_streak, v_saver)
  on conflict do nothing;

  if v_streak > 1 then
    insert into public.daily_points (user_id, day, kind, points)
    values (p_user, v_today, 'streak', least(3 * (v_streak - 1), 21))
    on conflict do nothing;
  end if;
  return v_streak;
end $$;
revoke all on function public.mark_active(uuid) from public;

create or replace function public.picks_mark_active() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.mark_active(new.user_id);
  return new;
end $$;
drop trigger if exists picks_mark_active on public.picks;
create trigger picks_mark_active after insert on public.picks
  for each row execute function public.picks_mark_active();

-- The player's streak, for the UI.
create or replace function public.my_streak()
returns table (streak int, active_today boolean, saver_left boolean)
language sql stable security definer set search_path = public as $$
  with last as (
    select day, streak from public.daily_activity
    where user_id = auth.uid() order by day desc limit 1
  )
  select
    case
      when (select day from last) >= public.ist_today() - 1 then coalesce((select streak from last), 0)
      when (select day from last) = public.ist_today() - 2 and not exists (
        select 1 from public.daily_activity where user_id = auth.uid() and saver_used
          and date_trunc('week', day) = date_trunc('week', public.ist_today())) then (select streak from last)
      else 0 end,
    coalesce((select day from last) = public.ist_today(), false),
    not exists (select 1 from public.daily_activity where user_id = auth.uid() and saver_used
      and date_trunc('week', day) = date_trunc('week', public.ist_today()))
$$;
grant execute on function public.my_streak() to anon, authenticated;

-- ---------- Bigg Boss-dle ----------

create or replace function public.dle_number(p_day date) returns int language sql immutable as $$
  select (p_day - date '2026-12-13') + 1
$$;

create or replace function public.dle_people_list()
returns table (id int, name text, season int)
language sql stable security definer set search_path = public as $$
  select id, name, season from public.dle_people order by name
$$;
grant execute on function public.dle_people_list() to anon, authenticated;

create or replace function public.dle_compare(p_guess int, p_answer int)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name,
    'season', g.season,
    'season_hit', case when g.season = a.season then 'g' when abs(g.season - a.season) <= 2 then 'y' else 'x' end,
    'season_dir', case when a.season > g.season then 'up' when a.season < g.season then 'down' else '' end,
    'result', g.result, 'result_hit', case when g.result = a.result then 'g' else 'x' end,
    'work', g.work, 'work_hit', case when g.work = a.work then 'g' else 'x' end,
    'gender', g.gender, 'gender_hit', case when g.gender = a.gender then 'g' else 'x' end,
    'correct', g.id = a.id)
  from public.dle_people g, public.dle_people a
  where g.id = p_guess and a.id = p_answer
$$;
revoke all on function public.dle_compare(int, int) from public;

create or replace function public.dle_state()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_day date := public.ist_today();
  v_answer int;
  v_play public.dle_plays;
  v_guest boolean := public.is_guest(auth.uid());
  v_rows jsonb := '[]'::jsonb;
  g int;
  v_played int;
  v_solved int;
  v_rank int;
  v_done boolean;
begin
  select person_id into v_answer from public.dle_days where day = v_day;
  if v_answer is null then return jsonb_build_object('error', 'No puzzle today'); end if;
  if auth.uid() is not null then
    select * into v_play from public.dle_plays where user_id = auth.uid() and day = v_day;
  end if;
  if v_play.guesses is not null then
    foreach g in array v_play.guesses loop
      v_rows := v_rows || public.dle_compare(g, v_answer);
    end loop;
  end if;
  v_done := v_play.finished_at is not null;
  select count(*), count(*) filter (where solved) into v_played, v_solved
  from public.dle_plays where day = v_day and finished_at is not null and not public.is_test_user(user_id);
  if v_play.solved then
    select count(*) + 1 into v_rank from public.dle_plays p
    where p.day = v_day and p.solved and not public.is_test_user(p.user_id)
      and (cardinality(p.guesses) < cardinality(v_play.guesses)
        or (cardinality(p.guesses) = cardinality(v_play.guesses) and p.finished_at < v_play.finished_at));
  end if;
  return jsonb_build_object(
    'number', public.dle_number(v_day),
    'guesses', v_rows,
    'solved', coalesce(v_play.solved, false),
    'done', v_done,
    'hint', coalesce(v_play.hint, false),
    'hint_season', case when coalesce(v_play.hint, false) or v_done then (select season from public.dle_people where id = v_answer) end,
    'points', case when v_done then public.guest_half(coalesce(v_play.points, 0), v_guest) end,
    'answer', case when v_done then (select jsonb_build_object('name', name, 'season', season, 'result', result, 'work', work) from public.dle_people where id = v_answer) end,
    'played', v_played,
    'solved_pct', case when v_played > 0 then round(100.0 * v_solved / v_played) end,
    'rank', v_rank,
    'guest', v_guest,
    'next_at', ((v_day + 1)::timestamp at time zone 'Asia/Kolkata')
  );
end $$;
grant execute on function public.dle_state() to anon, authenticated;

create or replace function public.dle_guess(p_person int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_day date := public.ist_today();
  v_answer int;
  v_play public.dle_plays;
  v_n int;
  v_pts int;
  v_ladder int[] := array[30, 25, 20, 15, 10, 5];
begin
  if auth.uid() is null then raise exception 'Start a session first'; end if;
  select person_id into v_answer from public.dle_days where day = v_day;
  if v_answer is null then raise exception 'No puzzle today'; end if;
  if not exists (select 1 from public.dle_people where id = p_person) then raise exception 'Pick a name from the list'; end if;

  insert into public.dle_plays (user_id, day) values (auth.uid(), v_day) on conflict do nothing;
  select * into v_play from public.dle_plays where user_id = auth.uid() and day = v_day for update;
  if v_play.finished_at is not null then raise exception 'Aaj ka ho gaya. Kal naya housemate'; end if;
  if p_person = any (v_play.guesses) then raise exception 'Already guessed'; end if;

  v_n := cardinality(v_play.guesses) + 1;
  if v_n = 1 then perform public.mark_active(auth.uid()); end if;

  if p_person = v_answer then
    v_pts := greatest(v_ladder[v_n] - case when v_play.hint then 5 else 0 end, 0);
    update public.dle_plays set guesses = guesses || p_person, solved = true, points = v_pts, finished_at = now()
    where user_id = auth.uid() and day = v_day;
    insert into public.daily_points (user_id, day, kind, points) values (auth.uid(), v_day, 'dle', v_pts)
    on conflict do nothing;
  elsif v_n >= 6 then
    update public.dle_plays set guesses = guesses || p_person, finished_at = now()
    where user_id = auth.uid() and day = v_day;
  else
    update public.dle_plays set guesses = guesses || p_person where user_id = auth.uid() and day = v_day;
  end if;
  return public.dle_state();
end $$;
grant execute on function public.dle_guess(int) to authenticated;

create or replace function public.dle_use_hint()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_day date := public.ist_today();
begin
  if auth.uid() is null then raise exception 'Start a session first'; end if;
  insert into public.dle_plays (user_id, day, hint) values (auth.uid(), v_day, true)
  on conflict (user_id, day) do update set hint = true where public.dle_plays.finished_at is null;
  return public.dle_state();
end $$;
grant execute on function public.dle_use_hint() to authenticated;

-- ---------- Points everywhere: leaderboards, armies, my stats ----------

-- Overall boards include daily points; a single show's board stays predictions only.
drop function if exists public.get_leaderboard(uuid);
create function public.get_leaderboard(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint, is_guest boolean)
language sql stable security definer set search_path = public as $$
  with rows as (
    select sc.user_id, public.guest_pts(sc.points, coalesce(u.is_anonymous, false)) as pts,
           (exists (select 1 from public.picks pk join public.results r on r.event_id = pk.event_id and r.option_id = pk.option_id
                    where pk.id = sc.pick_id))::int as ok
    from public.scores sc
    join public.events e on e.id = sc.event_id
    join auth.users u on u.id = sc.user_id
    where p_season is null or e.season_id = p_season
    union all
    select dp.user_id, public.guest_half(dp.points, coalesce(u.is_anonymous, false)), 0
    from public.daily_points dp join auth.users u on u.id = dp.user_id
    where p_season is null
  )
  select r.user_id,
         coalesce(nullif(trim(pr.display_name), ''), public.guest_name(r.user_id)),
         sum(r.pts)::bigint, sum(r.ok)::bigint,
         coalesce(u.is_anonymous, false)
  from rows r
  join auth.users u on u.id = r.user_id
  left join public.profiles pr on pr.id = r.user_id
  where not public.is_test_user(r.user_id)
  group by r.user_id, pr.display_name, u.is_anonymous
  order by 3 desc, 4 desc, 2
  limit 100
$$;
grant execute on function public.get_leaderboard(uuid) to anon, authenticated;

drop function if exists public.get_leaderboard_week(uuid);
create function public.get_leaderboard_week(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint, is_guest boolean)
language sql stable security definer set search_path = public as $$
  with ws as (select (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as t),
  rows as (
    select sc.user_id, public.guest_pts(sc.points, coalesce(u.is_anonymous, false)) as pts,
           (exists (select 1 from public.picks pk join public.results r on r.event_id = pk.event_id and r.option_id = pk.option_id
                    where pk.id = sc.pick_id))::int as ok
    from public.scores sc
    join public.events e on e.id = sc.event_id
    join auth.users u on u.id = sc.user_id
    where (p_season is null or e.season_id = p_season) and sc.created_at >= (select t from ws)
    union all
    select dp.user_id, public.guest_half(dp.points, coalesce(u.is_anonymous, false)), 0
    from public.daily_points dp join auth.users u on u.id = dp.user_id
    where p_season is null and dp.created_at >= (select t from ws)
  )
  select r.user_id,
         coalesce(nullif(trim(pr.display_name), ''), public.guest_name(r.user_id)),
         sum(r.pts)::bigint, sum(r.ok)::bigint,
         coalesce(u.is_anonymous, false)
  from rows r
  join auth.users u on u.id = r.user_id
  left join public.profiles pr on pr.id = r.user_id
  where not public.is_test_user(r.user_id)
  group by r.user_id, pr.display_name, u.is_anonymous
  order by 3 desc, 4 desc, 2
  limit 100
$$;
grant execute on function public.get_leaderboard_week(uuid) to anon, authenticated;

-- A member's points for an army: their predictions in that show, plus all their daily points.
create or replace function public.army_points_rows(p_season uuid)
returns table (user_id uuid, pts integer, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select sc.user_id, public.guest_pts(sc.points, coalesce(u.is_anonymous, false)), sc.created_at
  from public.scores sc
  join public.events e on e.id = sc.event_id and e.season_id = p_season
  join auth.users u on u.id = sc.user_id
  union all
  select dp.user_id, public.guest_half(dp.points, coalesce(u.is_anonymous, false)), dp.created_at
  from public.daily_points dp join auth.users u on u.id = dp.user_id
$$;
revoke all on function public.army_points_rows(uuid) from public;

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
    select r.user_id,
           sum(r.pts) as total,
           sum(r.pts) filter (where r.created_at >= (select t from week_start)) as week,
           sum(r.pts) filter (where r.created_at < (select t from week_start)) as before
    from public.army_points_rows(p_season) r
    where r.user_id in (select user_id from members)
    group by r.user_id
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

create or replace function public.army_fans(p_season uuid, p_option uuid)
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
  pr_rows as (select * from public.army_points_rows(p_season) r where r.user_id in (select user_id from members)),
  ranked as (
    select m.user_id, m.guest,
           coalesce(nullif(trim(pr.display_name), ''), public.guest_name(m.user_id)) as display_name,
           coalesce(sum(r.pts), 0)::bigint as points,
           coalesce(sum(r.pts) filter (where r.created_at >= (select t from week_start)), 0)::bigint as week_points
    from members m
    left join public.profiles pr on pr.id = m.user_id
    left join pr_rows r on r.user_id = m.user_id
    group by m.user_id, m.guest, pr.display_name
  ),
  ordered as (
    select r.*, (rank() over (order by points desc))::int as rnk,
           row_number() over (order by points desc, guest, display_name) as rn
    from ranked r
  )
  select user_id, display_name, points, week_points, rnk, user_id = auth.uid(), guest
  from ordered
  where rn <= 10 or user_id = auth.uid()
  order by rn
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
    ((select coalesce(sum(public.guest_pts(points, public.is_guest(auth.uid()))), 0) from public.scores where user_id = auth.uid())
     + (select coalesce(sum(public.guest_half(points, public.is_guest(auth.uid()))), 0) from public.daily_points where user_id = auth.uid()))::bigint,
    coalesce((select min(rn) - 1 from ordered where not ok), (select count(*) from ordered))::int,
    coalesce((select max(n) from (select count(*) as n from ordered where ok group by grp) g), 0)::int,
    (select count(*) from mine)::int,
    (select count(*) from mine where ok)::int
$$;

-- ---------- Data: winners and runners-up of Bigg Boss Hindi seasons 1 to 19 ----------
insert into public.dle_people (name, season, result, work, gender) values
  ('Rahul Roy', 1, 'Winner', 'Actor', 'M'),
  ('Carol Gracias', 1, 'Runner-up', 'Model', 'F'),
  ('Ashutosh Kaushik', 2, 'Winner', 'Reality star', 'M'),
  ('Raja Chaudhary', 2, 'Runner-up', 'Actor', 'M'),
  ('Vindu Dara Singh', 3, 'Winner', 'Actor', 'M'),
  ('Pravesh Rana', 3, 'Runner-up', 'Model', 'M'),
  ('Shweta Tiwari', 4, 'Winner', 'Actor', 'F'),
  ('The Great Khali', 4, 'Runner-up', 'Sports', 'M'),
  ('Juhi Parmar', 5, 'Winner', 'Actor', 'F'),
  ('Mahek Chahal', 5, 'Runner-up', 'Actor', 'F'),
  ('Urvashi Dholakia', 6, 'Winner', 'Actor', 'F'),
  ('Imam Siddique', 6, 'Runner-up', 'Other', 'M'),
  ('Gauahar Khan', 7, 'Winner', 'Actor', 'F'),
  ('Tanishaa Mukerji', 7, 'Runner-up', 'Actor', 'F'),
  ('Gautam Gulati', 8, 'Winner', 'Actor', 'M'),
  ('Karishma Tanna', 8, 'Runner-up', 'Actor', 'F'),
  ('Prince Narula', 9, 'Winner', 'Reality star', 'M'),
  ('Rishabh Sinha', 9, 'Runner-up', 'Model', 'M'),
  ('Manveer Gurjar', 10, 'Winner', 'Other', 'M'),
  ('Bani J', 10, 'Runner-up', 'Reality star', 'F'),
  ('Shilpa Shinde', 11, 'Winner', 'Actor', 'F'),
  ('Hina Khan', 11, 'Runner-up', 'Actor', 'F'),
  ('Dipika Kakar', 12, 'Winner', 'Actor', 'F'),
  ('S. Sreesanth', 12, 'Runner-up', 'Sports', 'M'),
  ('Sidharth Shukla', 13, 'Winner', 'Actor', 'M'),
  ('Asim Riaz', 13, 'Runner-up', 'Model', 'M'),
  ('Rubina Dilaik', 14, 'Winner', 'Actor', 'F'),
  ('Rahul Vaidya', 14, 'Runner-up', 'Music', 'M'),
  ('Tejasswi Prakash', 15, 'Winner', 'Actor', 'F'),
  ('Pratik Sehajpal', 15, 'Runner-up', 'Reality star', 'M'),
  ('MC Stan', 16, 'Winner', 'Music', 'M'),
  ('Shiv Thakare', 16, 'Runner-up', 'Reality star', 'M'),
  ('Munawar Faruqui', 17, 'Winner', 'Comedian', 'M'),
  ('Abhishek Kumar', 17, 'Runner-up', 'Actor', 'M'),
  ('Karan Veer Mehra', 18, 'Winner', 'Actor', 'M'),
  ('Vivian Dsena', 18, 'Runner-up', 'Actor', 'M'),
  ('Gaurav Khanna', 19, 'Winner', 'Actor', 'M'),
  ('Farrhana Bhatt', 19, 'Runner-up', 'Actor', 'F')
on conflict (name) do nothing;

-- Schedule: every housemate once in a random order, then again in a new order.
insert into public.dle_days (day, person_id)
select public.ist_today() + (row_number() over (order by r) - 1)::int, id
from (select id, random() r from public.dle_people) x
on conflict do nothing;
insert into public.dle_days (day, person_id)
select (select max(day) from public.dle_days) + (row_number() over (order by r))::int, id
from (select id, random() r from public.dle_people) x
on conflict do nothing;
