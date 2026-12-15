-- Instant bonuses, credited the moment a player acts (not when the result comes in):
--   pick   +5  for each question picked (once per question, changing the pick doesn't re-award)
--   army   +25 for joining a fan army on a show (once per show)
--   sweep  +20 for picking every open question on a show (once per show per day)
-- Points go into daily_points so they count for the overall and weekly boards and for armies.
-- The server decides eligibility and amounts; the browser only says what just happened.

create table if not exists public.instant_awards (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  points int not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.instant_awards enable row level security;

create or replace function public.claim_bonus(p_kind text, p_ref uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_key text;
  v_pts int;
  v_kind text;
  v_open int;
  v_mine int;
begin
  if v_me is null or p_ref is null then return jsonb_build_object('status', 'no_user'); end if;

  if p_kind = 'pick' then
    if not exists (
      select 1 from public.picks p join public.events e on e.id = p.event_id
       where p.user_id = v_me and p.event_id = p_ref and e.kind <> 'poll'
    ) then return jsonb_build_object('status', 'not_eligible'); end if;
    v_key := 'pick:' || p_ref; v_pts := 5; v_kind := 'pick_bonus';

  elsif p_kind = 'army' then
    if not exists (
      select 1 from public.picks p join public.events e on e.id = p.event_id
       where p.user_id = v_me and e.season_id = p_ref and e.kind in ('winner', 'gang_winner')
    ) then return jsonb_build_object('status', 'not_eligible'); end if;
    v_key := 'army:' || p_ref; v_pts := 25; v_kind := 'army_bonus';

  elsif p_kind = 'sweep' then
    select count(*) into v_open from public.events e
     where e.season_id = p_ref and e.status = 'open' and e.lock_at > now() and e.kind <> 'poll';
    select count(*) into v_mine from public.events e join public.picks p on p.event_id = e.id and p.user_id = v_me
     where e.season_id = p_ref and e.status = 'open' and e.lock_at > now() and e.kind <> 'poll';
    if v_open < 2 or v_mine < v_open then
      return jsonb_build_object('status', 'not_eligible', 'open', v_open, 'mine', v_mine);
    end if;
    v_key := 'sweep:' || p_ref || ':' || v_today; v_pts := 20; v_kind := 'sweep_bonus';

  else
    return jsonb_build_object('status', 'bad_kind');
  end if;

  insert into public.instant_awards (user_id, key, points) values (v_me, v_key, v_pts)
  on conflict do nothing;
  if not found then return jsonb_build_object('status', 'already'); end if;

  insert into public.daily_points (user_id, day, kind, points)
  values (v_me, v_today, v_kind, v_pts)
  on conflict (user_id, day, kind) do update set points = public.daily_points.points + excluded.points;

  return jsonb_build_object('status', 'awarded', 'points', v_pts);
end $$;
revoke all on function public.claim_bonus(text, uuid) from public, anon;
grant execute on function public.claim_bonus(text, uuid) to authenticated;
