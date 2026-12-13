-- Each player's current army per show, with its rank and points. Used by result emails and pushes.
create or replace function public.user_armies(p_users uuid[])
returns table (user_id uuid, season_slug text, label text, rank_now int, points bigint, evicted boolean)
language sql stable security definer set search_path = public
as $$
  select p.user_id, s.slug, o.label, st.rank_now, st.points, st.evicted
  from public.seasons s
  cross join lateral (select public.army_event(s.id) as ev) a
  join public.picks p on p.event_id = a.ev and p.user_id = any (p_users)
  join public.options o on o.id = p.option_id
  join lateral (select * from public.army_standings(s.id)) st on st.option_id = p.option_id
  where s.status = 'live'
$$;
revoke all on function public.user_armies(uuid[]) from public, anon, authenticated;
grant execute on function public.user_armies(uuid[]) to service_role;
