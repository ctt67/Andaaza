-- Andaaza: fairer counting.
-- 1. Crowd percentages and scoring count only signed-in (Google) players.
--    Guests can still pick; their pick starts counting once they sign in.
-- 2. Score = 50 for a correct pick + up to 50 bonus the fewer fans called it.
-- 3. Admin can wipe all picks on a question (for testing).

-- Pick counts per option, signed-in players only.
create or replace function public.get_crowd(p_event_ids uuid[])
returns table (event_id uuid, option_id uuid, picks bigint)
language sql stable security definer set search_path = public as $$
  select o.event_id, o.id, count(u.id)
  from public.options o
  left join public.picks p on p.option_id = o.id
  left join auth.users u on u.id = p.user_id and not coalesce(u.is_anonymous, false)
  where o.event_id = any (p_event_ids)
  group by o.event_id, o.id
$$;

-- Receipt data, with crowd numbers from signed-in players only.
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
    sc.points
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.profiles pr on pr.id = p.user_id
  left join public.scores sc on sc.pick_id = p.id
  where p.id = p_pick
$$;

-- Settle: every correct pick scores (guests too, so points appear if they sign in later),
-- but the crowd share used for the bonus comes from signed-in players only.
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
    (50 + round(50 * (1 - coalesce(c.cnt, 0)::numeric / greatest(v_total, 1))))::int,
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
    and p.option_id = any (p_options);

  update public.events set status = 'settled' where id = p_event;
end $$;

-- Wipe every pick, score and result on one question. For clearing test runs.
create or replace function public.reset_event(p_event uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.scores where event_id = p_event;
  delete from public.results where event_id = p_event;
  delete from public.picks where event_id = p_event;
  update public.events set status = 'open' where id = p_event;
end $$;

grant execute on function public.get_crowd(uuid[]) to anon, authenticated;
grant execute on function public.get_receipt(uuid) to anon, authenticated;
revoke execute on function public.settle_event(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.reset_event(uuid) from public, anon, authenticated;
grant execute on function public.settle_event(uuid, uuid[]) to service_role;
grant execute on function public.reset_event(uuid) to service_role;
