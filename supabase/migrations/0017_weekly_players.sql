-- Homepage "N fans playing this week" pill: a single count, no rows exposed.
create or replace function public.weekly_players()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct p.user_id)::int
  from public.picks p
  where p.created_at > now() - interval '7 days'
    and not public.is_test_user(p.user_id);
$$;
revoke all on function public.weekly_players() from public;
grant execute on function public.weekly_players() to anon, authenticated;
