-- Andaaza: "Aaj ka Andaaza" daily polls.
-- A poll is an event with kind = 'poll'. It is never settled, never scored and never emailed.
-- Poll results count every vote, guests included, so a first-time visitor sees the split at once.
-- Predictions still count signed-in players only.

create or replace function public.get_crowd(p_event_ids uuid[])
returns table (event_id uuid, option_id uuid, picks bigint)
language sql stable security definer set search_path = public as $$
  select o.event_id, o.id,
         count(p.id) filter (where e.kind = 'poll' or not coalesce(u.is_anonymous, true))
  from public.options o
  join public.events e on e.id = o.event_id
  left join public.picks p on p.option_id = o.id
  left join auth.users u on u.id = p.user_id
  where o.event_id = any (p_event_ids)
  group by o.event_id, o.id
$$;
grant execute on function public.get_crowd(uuid[]) to anon, authenticated;

-- No Double Down on a poll: it would use up the week's Double Down on something that never scores.
create or replace function public.set_double_down(p_pick uuid, p_on boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event uuid;
  v_lock timestamptz;
  v_status text;
  v_kind text;
begin
  if not public.is_signed_in() then
    raise exception 'Sign in with Google to Double Down';
  end if;

  select p.event_id, e.lock_at, e.status, e.kind into v_event, v_lock, v_status, v_kind
  from public.picks p join public.events e on e.id = p.event_id
  where p.id = p_pick and p.user_id = auth.uid();

  if v_event is null then raise exception 'Pick not found'; end if;
  if v_kind = 'poll' then raise exception 'Polls don''t take a Double Down'; end if;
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

  update public.picks set doubled = p_on where id = p_pick and user_id = auth.uid();
end;
$$;
grant execute on function public.set_double_down(uuid, boolean) to authenticated;
