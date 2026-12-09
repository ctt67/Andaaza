-- Andaaza: Double Down, streaks and richer player stats.
-- Double Down: one pick per player per week (IST, by lock time) counts x2 if right, -25 if wrong.

alter table public.picks add column if not exists doubled boolean not null default false;

-- Players may only write the pick itself. Double Down goes through set_double_down() so the weekly limit holds.
revoke insert, update on public.picks from authenticated;
grant insert (user_id, event_id, option_id) on public.picks to authenticated;
grant update (user_id, event_id, option_id) on public.picks to authenticated;

create or replace function public.set_double_down(p_pick uuid, p_on boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event uuid;
  v_lock timestamptz;
  v_status text;
begin
  if not public.is_signed_in() then
    raise exception 'Sign in with Google to Double Down';
  end if;

  select p.event_id, e.lock_at, e.status into v_event, v_lock, v_status
  from public.picks p join public.events e on e.id = p.event_id
  where p.id = p_pick and p.user_id = auth.uid();

  if v_event is null then raise exception 'Pick not found'; end if;
  if v_status <> 'open' or v_lock <= now() then raise exception 'This pick is locked'; end if;

  if p_on then
    -- Move any other Double Down in the same week onto this pick.
    update public.picks p set doubled = false
    from public.events e
    where p.event_id = e.id
      and p.user_id = auth.uid()
      and p.id <> p_pick
      and p.doubled
      and e.status = 'open' and e.lock_at > now()
      and date_trunc('week', e.lock_at at time zone 'Asia/Kolkata')
        = date_trunc('week', v_lock at time zone 'Asia/Kolkata');
  end if;

  update public.picks set doubled = p_on where id = p_pick;
end $$;

-- Settle with Double Down: right and doubled scores x2, wrong and doubled scores -25.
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

  select count(*) into v_total
  from public.picks p
  join auth.users u on u.id = p.user_id
  where p.event_id = p_event and not coalesce(u.is_anonymous, false);

  insert into public.scores (pick_id, user_id, event_id, points, crowd_share)
  select
    p.id,
    p.user_id,
    p.event_id,
    case
      when p.option_id = any (p_options) then
        (50 + round(50 * (1 - coalesce(c.cnt, 0)::numeric / greatest(v_total, 1))))::int
        * (case when p.doubled then 2 else 1 end)
      else -25
    end,
    round(coalesce(c.cnt, 0)::numeric / greatest(v_total, 1), 4)
  from public.picks p
  left join (
    select p2.option_id, count(*) as cnt
    from public.picks p2
    join auth.users u on u.id = p2.user_id
    where p2.event_id = p_event and not coalesce(u.is_anonymous, false)
    group by p2.option_id
  ) c on c.option_id = p.option_id
  where p.event_id = p_event
    and (p.option_id = any (p_options) or p.doubled);

  update public.events set status = 'settled' where id = p_event;
end $$;

-- A player's headline numbers: total points, current and best streak of correct calls.
create or replace function public.get_my_stats()
returns table (points bigint, streak int, best_streak int, settled int, correct int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select
      e.lock_at,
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
    (select coalesce(sum(points), 0)::bigint from public.scores where user_id = auth.uid()),
    coalesce((select min(rn) - 1 from ordered where not ok), (select count(*) from ordered))::int,
    coalesce((select max(n) from (select count(*) as n from ordered where ok group by grp) g), 0)::int,
    (select count(*) from mine)::int,
    (select count(*) from mine where ok)::int
$$;

-- My picks, now with Double Down and the event id.
drop function if exists public.get_my_picks();
create function public.get_my_picks()
returns table (
  pick_id uuid,
  event_id uuid,
  event_title text,
  season_name text,
  option_label text,
  lock_at timestamptz,
  event_status text,
  is_correct boolean,
  points int,
  doubled boolean,
  picked_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select
    p.id,
    e.id,
    e.title,
    s.name,
    o.label,
    e.lock_at,
    e.status,
    case when e.status = 'settled' then exists (
      select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id
    ) end,
    sc.points,
    p.doubled,
    p.updated_at
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.scores sc on sc.pick_id = p.id
  where p.user_id = auth.uid()
  order by e.lock_at desc
$$;

-- Receipt with Double Down.
drop function if exists public.get_receipt(uuid);
create function public.get_receipt(p_pick uuid)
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
  points int,
  doubled boolean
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
    (select count(*) from public.picks x join auth.users u on u.id = x.user_id
      where x.option_id = p.option_id and not coalesce(u.is_anonymous, false)),
    (select count(*) from public.picks x join auth.users u on u.id = x.user_id
      where x.event_id = p.event_id and not coalesce(u.is_anonymous, false)),
    case
      when e.status = 'settled' then exists (
        select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id
      )
      else null
    end,
    sc.points,
    p.doubled
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.profiles pr on pr.id = p.user_id
  left join public.scores sc on sc.pick_id = p.id
  where p.id = p_pick
$$;

grant execute on function public.set_double_down(uuid, boolean) to authenticated;
grant execute on function public.get_my_stats() to authenticated;
grant execute on function public.get_my_picks() to authenticated;
grant execute on function public.get_receipt(uuid) to anon, authenticated;
revoke execute on function public.settle_event(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.settle_event(uuid, uuid[]) to service_role;
