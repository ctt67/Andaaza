-- Distinct real (non-test) players per live season in the last 7 days, for the homepage tiles.
create or replace function public.season_players_week()
returns table (season_id uuid, players integer)
language sql stable security definer set search_path = public as $$
  select e.season_id, count(distinct p.user_id)::int
  from picks p join events e on e.id = p.event_id
  where p.created_at > now() - interval '7 days' and not is_test_user(p.user_id)
  group by e.season_id;
$$;
revoke all on function public.season_players_week() from public;
grant execute on function public.season_players_week() to anon, authenticated;
