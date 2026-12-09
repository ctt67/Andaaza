-- Andaaza: leagues, a player's own record, and simple event tracking.
-- Tables here have no direct grants: the app reaches them only through the functions below.

-- ---------------------------------------------------------------------------
-- Leagues
-- ---------------------------------------------------------------------------

create table public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique default lower(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  created_at timestamptz not null default now()
);

create table public.league_members (
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index league_members_user_idx on public.league_members (user_id);

alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
grant all on public.leagues, public.league_members to service_role;

-- Only Google-signed-in players can own or join leagues.
create or replace function public.is_signed_in()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid() and not coalesce(u.is_anonymous, false)
  )
$$;

create or replace function public.create_league(p_name text)
returns table (league_id uuid, invite_code text)
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_code text;
begin
  if not public.is_signed_in() then
    raise exception 'Sign in with Google to create a league';
  end if;
  if (select count(*) from public.leagues where owner_id = auth.uid()) >= 10 then
    raise exception 'You can own up to 10 leagues';
  end if;
  insert into public.leagues (name, owner_id)
  values (trim(p_name), auth.uid())
  returning id, leagues.invite_code into v_id, v_code;
  insert into public.league_members (league_id, user_id) values (v_id, auth.uid());
  return query select v_id, v_code;
end $$;

create or replace function public.join_league(p_code text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.is_signed_in() then
    raise exception 'Sign in with Google to join a league';
  end if;
  select id into v_id from public.leagues where invite_code = lower(trim(p_code));
  if v_id is null then
    raise exception 'That invite link is not valid';
  end if;
  insert into public.league_members (league_id, user_id)
  values (v_id, auth.uid())
  on conflict do nothing;
  return v_id;
end $$;

create or replace function public.leave_league(p_league uuid)
returns void
language sql security definer set search_path = public as $$
  delete from public.league_members where league_id = p_league and user_id = auth.uid()
$$;

-- Public details for an invite link.
create or replace function public.get_league(p_code text)
returns table (league_id uuid, name text, invite_code text, owner_name text, members bigint, is_member boolean)
language sql stable security definer set search_path = public as $$
  select
    l.id,
    l.name,
    l.invite_code,
    coalesce(p.display_name, 'A fan'),
    (select count(*) from public.league_members m where m.league_id = l.id),
    exists (select 1 from public.league_members m where m.league_id = l.id and m.user_id = auth.uid())
  from public.leagues l
  left join public.profiles p on p.id = l.owner_id
  where l.invite_code = lower(trim(p_code))
$$;

create or replace function public.get_my_leagues()
returns table (league_id uuid, name text, invite_code text, members bigint)
language sql stable security definer set search_path = public as $$
  select l.id, l.name, l.invite_code,
    (select count(*) from public.league_members m2 where m2.league_id = l.id)
  from public.league_members m
  join public.leagues l on l.id = m.league_id
  where m.user_id = auth.uid()
  order by m.joined_at
$$;

-- League table for one season. Every member appears, even with no points yet.
create or replace function public.get_league_leaderboard(p_code text, p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint)
language sql stable security definer set search_path = public as $$
  select
    m.user_id,
    coalesce(p.display_name, 'A fan'),
    coalesce(sum(sc.points), 0)::bigint,
    count(sc.pick_id)::bigint
  from public.leagues l
  join public.league_members m on m.league_id = l.id
  left join public.profiles p on p.id = m.user_id
  left join public.scores sc
    on sc.user_id = m.user_id
   and sc.event_id in (select e.id from public.events e where e.season_id = p_season)
  where l.invite_code = lower(trim(p_code))
  group by m.user_id, p.display_name
  order by 3 desc, 4 desc, 2
$$;

-- ---------------------------------------------------------------------------
-- A player's own record
-- ---------------------------------------------------------------------------

create or replace function public.get_my_picks()
returns table (
  pick_id uuid,
  event_title text,
  season_name text,
  option_label text,
  lock_at timestamptz,
  event_status text,
  is_correct boolean,
  points int,
  picked_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select
    p.id,
    e.title,
    s.name,
    o.label,
    e.lock_at,
    e.status,
    case when e.status = 'settled' then exists (
      select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id
    ) end,
    sc.points,
    p.updated_at
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.scores sc on sc.pick_id = p.id
  where p.user_id = auth.uid()
  order by e.lock_at desc
$$;

-- ---------------------------------------------------------------------------
-- Event tracking (for judging the test)
-- ---------------------------------------------------------------------------

create table public.app_events (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) <= 40),
  props jsonb not null default '{}'::jsonb,
  user_id uuid,
  is_guest boolean,
  created_at timestamptz not null default now()
);
create index app_events_name_time_idx on public.app_events (name, created_at);
alter table public.app_events enable row level security;
grant all on public.app_events to service_role;

create or replace function public.track(p_name text, p_props jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = public as $$
  insert into public.app_events (name, props, user_id, is_guest)
  select left(p_name, 40), coalesce(p_props, '{}'::jsonb), auth.uid(),
    case when auth.uid() is null then null else not public.is_signed_in() end
$$;

-- Admin summary: counts per event over a window.
create or replace function public.event_counts(p_since timestamptz)
returns table (name text, total bigint, people bigint)
language sql stable security definer set search_path = public as $$
  select name, count(*), count(distinct user_id)
  from public.app_events
  where created_at >= p_since
  group by name
  order by 2 desc
$$;

-- Headline numbers for the admin page.
create or replace function public.game_stats()
returns table (signed_in_players bigint, guest_players bigint, signed_in_picks bigint, guest_picks bigint, leagues bigint, league_members bigint)
language sql stable security definer set search_path = public as $$
  select
    (select count(distinct p.user_id) from public.picks p join auth.users u on u.id = p.user_id where not coalesce(u.is_anonymous, false)),
    (select count(distinct p.user_id) from public.picks p join auth.users u on u.id = p.user_id where coalesce(u.is_anonymous, false)),
    (select count(*) from public.picks p join auth.users u on u.id = p.user_id where not coalesce(u.is_anonymous, false)),
    (select count(*) from public.picks p join auth.users u on u.id = p.user_id where coalesce(u.is_anonymous, false)),
    (select count(*) from public.leagues),
    (select count(*) from public.league_members)
$$;

grant execute on function public.is_signed_in() to anon, authenticated;
grant execute on function public.create_league(text) to authenticated;
grant execute on function public.join_league(text) to authenticated;
grant execute on function public.leave_league(uuid) to authenticated;
grant execute on function public.get_league(text) to anon, authenticated;
grant execute on function public.get_my_leagues() to authenticated;
grant execute on function public.get_league_leaderboard(text, uuid) to anon, authenticated;
grant execute on function public.get_my_picks() to authenticated;
grant execute on function public.track(text, jsonb) to anon, authenticated;

revoke execute on function public.event_counts(timestamptz) from public, anon, authenticated;
revoke execute on function public.game_stats() from public, anon, authenticated;
grant execute on function public.event_counts(timestamptz) to service_role;
grant execute on function public.game_stats() to service_role;
