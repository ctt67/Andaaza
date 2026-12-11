-- Leaderboard per show and overall.
-- p_season = a season id: that show only. p_season = null: every show added up.
-- Guests (kaccha) are left out, and "correct" counts only calls that scored points
-- (a lost Double Down is a -25 score row, not a correct call).
create or replace function public.get_leaderboard(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint)
language sql stable security definer set search_path = public as $$
  select pr.id, pr.display_name, sum(sc.points)::bigint, count(*) filter (where sc.points > 0)::bigint
  from public.scores sc
  join public.events e on e.id = sc.event_id
  join public.profiles pr on pr.id = sc.user_id
  join auth.users u on u.id = sc.user_id
  where (p_season is null or e.season_id = p_season)
    and not coalesce(u.is_anonymous, false)
  group by pr.id, pr.display_name
  order by 3 desc, 4 desc, pr.display_name
  limit 100
$$;

grant execute on function public.get_leaderboard(uuid) to anon, authenticated;
