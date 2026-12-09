-- Andaaza: initial schema
-- Run this whole file once in Supabase: Dashboard > SQL Editor > New query > paste > Run.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.shows (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  network text,
  language text not null default 'hi',
  created_at timestamptz not null default now()
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.shows(id) on delete cascade,
  name text not null,
  slug text not null unique,
  status text not null default 'live' check (status in ('upcoming', 'live', 'ended')),
  created_at timestamptz not null default now()
);

create table public.contestants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

-- Something players predict, e.g. "Who wins?" or "Who is evicted this week?"
create table public.events (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  title text not null,
  kind text not null default 'eviction',
  sort int not null default 0,
  lock_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'settled', 'void')),
  created_at timestamptz not null default now()
);
create index events_season_idx on public.events (season_id, sort);

create table public.options (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  label text not null,
  contestant_id uuid references public.contestants(id) on delete set null,
  sort int not null default 0
);
create index options_event_idx on public.options (event_id, sort);

create table public.picks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  option_id uuid not null references public.options(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, event_id)
);
create index picks_event_option_idx on public.picks (event_id, option_id);

-- Official outcome. More than one row per event allowed (double eviction).
create table public.results (
  event_id uuid not null references public.events(id) on delete cascade,
  option_id uuid not null references public.options(id) on delete cascade,
  settled_at timestamptz not null default now(),
  primary key (event_id, option_id)
);

create table public.scores (
  pick_id uuid primary key references public.picks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  points int not null,
  crowd_share numeric(5, 4) not null,
  created_at timestamptz not null default now()
);
create index scores_user_idx on public.scores (user_id);
create index scores_event_idx on public.scores (event_id);

-- Only players who signed in with Google get a profile (and a leaderboard spot).
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Player',
  adult_confirmed boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at on picks
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger picks_updated_at before update on public.picks
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.shows enable row level security;
alter table public.seasons enable row level security;
alter table public.contestants enable row level security;
alter table public.events enable row level security;
alter table public.options enable row level security;
alter table public.picks enable row level security;
alter table public.results enable row level security;
alter table public.scores enable row level security;
alter table public.profiles enable row level security;

-- Public read for game data. Writes happen only through the admin (service role).
create policy "public read shows" on public.shows for select using (true);
create policy "public read seasons" on public.seasons for select using (true);
create policy "public read contestants" on public.contestants for select using (true);
create policy "public read events" on public.events for select using (true);
create policy "public read options" on public.options for select using (true);
create policy "public read results" on public.results for select using (true);

-- Players see and change only their own picks, and only before the event locks.
create policy "read own picks" on public.picks
  for select using (auth.uid() = user_id);

create policy "insert own picks before lock" on public.picks
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.events e
      join public.options o on o.event_id = e.id
      where e.id = picks.event_id
        and o.id = picks.option_id
        and e.status = 'open'
        and e.lock_at > now()
    )
  );

create policy "update own picks before lock" on public.picks
  for update using (
    auth.uid() = user_id
    and exists (
      select 1 from public.events e
      where e.id = picks.event_id and e.status = 'open' and e.lock_at > now()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.events e
      join public.options o on o.event_id = e.id
      where e.id = picks.event_id
        and o.id = picks.option_id
        and e.status = 'open'
        and e.lock_at > now()
    )
  );

create policy "delete own picks before lock" on public.picks
  for delete using (
    auth.uid() = user_id
    and exists (
      select 1 from public.events e
      where e.id = picks.event_id and e.status = 'open' and e.lock_at > now()
    )
  );

create policy "read own score rows" on public.scores
  for select using (auth.uid() = user_id);

create policy "read own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "insert own profile" on public.profiles
  for insert with check (auth.uid() = id);
create policy "update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- Public read functions (aggregates only, no private data)
-- ---------------------------------------------------------------------------

-- Pick counts per option, for the crowd split.
create or replace function public.get_crowd(p_event_ids uuid[])
returns table (event_id uuid, option_id uuid, picks bigint)
language sql stable security definer set search_path = public as $$
  select o.event_id, o.id, count(p.id)
  from public.options o
  left join public.picks p on p.option_id = o.id
  where o.event_id = any (p_event_ids)
  group by o.event_id, o.id
$$;

-- Everything a receipt card needs for one pick.
create or replace function public.get_receipt(p_pick uuid)
returns table (
  pick_id uuid,
  user_id uuid,
  display_name text,
  event_id uuid,
  event_title text,
  season_name text,
  option_label text,
  picked_at timestamptz,
  lock_at timestamptz,
  event_status text,
  option_picks bigint,
  total_picks bigint,
  is_correct boolean,
  points int
)
language sql stable security definer set search_path = public as $$
  select
    p.id,
    p.user_id,
    coalesce(pr.display_name, 'A fan'),
    e.id,
    e.title,
    s.name,
    o.label,
    p.updated_at,
    e.lock_at,
    e.status,
    (select count(*) from public.picks x where x.option_id = p.option_id),
    (select count(*) from public.picks x where x.event_id = p.event_id),
    case
      when e.status = 'settled' then exists (
        select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id
      )
      else null
    end,
    sc.points
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.profiles pr on pr.id = p.user_id
  left join public.scores sc on sc.pick_id = p.id
  where p.id = p_pick
$$;

-- A player's public display name.
create or replace function public.get_player(p_user uuid)
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select id, display_name from public.profiles where id = p_user
$$;

-- A challenger's picks. Each one is revealed only once the viewer has picked
-- that event themselves, or once the event has locked. Stops copying.
create or replace function public.get_challenge_picks(p_user uuid, p_event_ids uuid[])
returns table (event_id uuid, option_id uuid, option_label text)
language sql stable security definer set search_path = public as $$
  select p.event_id, p.option_id, o.label
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.options o on o.id = p.option_id
  where p.user_id = p_user
    and p.event_id = any (p_event_ids)
    and (
      e.lock_at <= now()
      or e.status <> 'open'
      or exists (
        select 1 from public.picks v
        where v.event_id = p.event_id and v.user_id = auth.uid()
      )
    )
$$;

-- Season leaderboard. Only signed-in (Google) players appear.
create or replace function public.get_leaderboard(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint)
language sql stable security definer set search_path = public as $$
  select pr.id, pr.display_name, sum(sc.points)::bigint, count(*)::bigint
  from public.scores sc
  join public.events e on e.id = sc.event_id
  join public.profiles pr on pr.id = sc.user_id
  where e.season_id = p_season
  group by pr.id, pr.display_name
  order by 3 desc, 4 desc, pr.display_name
  limit 100
$$;

grant execute on function public.get_crowd(uuid[]) to anon, authenticated;
grant execute on function public.get_receipt(uuid) to anon, authenticated;
grant execute on function public.get_player(uuid) to anon, authenticated;
grant execute on function public.get_challenge_picks(uuid, uuid[]) to anon, authenticated;
grant execute on function public.get_leaderboard(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin-only functions (service role only)
-- ---------------------------------------------------------------------------

-- Settle an event. Correct picks score more when fewer people made them:
-- points = max(10, round(100 * (1 - share of players who picked that option))).
create or replace function public.settle_event(p_event uuid, p_options uuid[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_total bigint;
begin
  if p_options is null or array_length(p_options, 1) is null then
    raise exception 'Choose at least one winning option';
  end if;

  if exists (
    select 1 from unnest(p_options) as x(id)
    where x.id not in (select id from public.options where event_id = p_event)
  ) then
    raise exception 'Option does not belong to this event';
  end if;

  delete from public.scores where event_id = p_event;
  delete from public.results where event_id = p_event;

  insert into public.results (event_id, option_id)
  select p_event, x.id from unnest(p_options) as x(id);

  select count(*) into v_total from public.picks where event_id = p_event;

  insert into public.scores (pick_id, user_id, event_id, points, crowd_share)
  select
    p.id,
    p.user_id,
    p.event_id,
    greatest(10, round(100 * (1 - c.cnt::numeric / v_total)))::int,
    round(c.cnt::numeric / v_total, 4)
  from public.picks p
  join (
    select option_id, count(*) as cnt
    from public.picks
    where event_id = p_event
    group by option_id
  ) c on c.option_id = p.option_id
  where p.event_id = p_event
    and p.option_id = any (p_options);

  update public.events set status = 'settled' where id = p_event;
end $$;

-- Cancel an event (e.g. walkout, no eviction). No points for anyone.
create or replace function public.void_event(p_event uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.scores where event_id = p_event;
  delete from public.results where event_id = p_event;
  update public.events set status = 'void' where id = p_event;
end $$;

-- Undo a settlement or void. Scores are removed and the event is open again.
-- Players still cannot change picks if the lock time has passed.
create or replace function public.reopen_event(p_event uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.scores where event_id = p_event;
  delete from public.results where event_id = p_event;
  update public.events set status = 'open' where id = p_event;
end $$;

revoke execute on function public.settle_event(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.void_event(uuid) from public, anon, authenticated;
revoke execute on function public.reopen_event(uuid) from public, anon, authenticated;
grant execute on function public.settle_event(uuid, uuid[]) to service_role;
grant execute on function public.void_event(uuid) to service_role;
grant execute on function public.reopen_event(uuid) to service_role;
