-- Andaaza: "This week" leaderboard. Points earned since Monday 00:00 IST, so a new player
-- isn't hundreds of points behind on day one. Same rules as get_leaderboard otherwise.
create or replace function public.get_leaderboard_week(p_season uuid)
returns table (user_id uuid, display_name text, points bigint, correct bigint)
language sql stable security definer set search_path = public as $$
  select pr.id, pr.display_name, sum(sc.points)::bigint, count(*) filter (where sc.points > 0)::bigint
  from public.scores sc
  join public.events e on e.id = sc.event_id
  join public.profiles pr on pr.id = sc.user_id
  join auth.users u on u.id = sc.user_id
  where (p_season is null or e.season_id = p_season)
    and not coalesce(u.is_anonymous, false)
    and sc.created_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
  group by pr.id, pr.display_name
  order by 3 desc, 4 desc, pr.display_name
  limit 100
$$;
grant execute on function public.get_leaderboard_week(uuid) to anon, authenticated;
