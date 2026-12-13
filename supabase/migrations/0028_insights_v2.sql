-- One focused insights payload for the admin page: retention first, then today, sources,
-- reach, armies and content health. Test users are excluded everywhere. Service role only.
create or replace function public.insights_v2(p_since timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.ist_today();
  v_out jsonb;
begin
  with acts as (
    select user_id, (created_at at time zone 'Asia/Kolkata')::date d, 'pick' k from public.picks
    union all select user_id, day, 'quiz' from public.quiz_plays
    union all select user_id, day, 'day' from public.daily_activity
  ),
  acts_r as (select * from acts where not public.is_test_user(user_id)),
  firsts as (select user_id, min(d) f from acts_r group by user_id),
  coh as (
    select fi.user_id, fi.f,
           exists (select 1 from acts_r a where a.user_id = fi.user_id and a.d > fi.f) as back,
           exists (select 1 from acts_r a where a.user_id = fi.user_id and a.d = fi.f + 1) as d1,
           coalesce(u.is_anonymous, false) as guest
    from firsts fi join auth.users u on u.id = fi.user_id
  ),
  cohorts as (
    select f, count(*) players, count(*) filter (where back) back, count(*) filter (where d1) d1,
           count(*) filter (where guest) guests, count(*) filter (where back and guest) back_guests
    from coh where f >= v_today - 7 group by f order by f desc
  ),
  today as (select distinct user_id from acts_r where d = v_today),
  pv as (
    select props->>'vid' vid, coalesce(props->>'src', 'direct') src, created_at
    from public.app_events where name = 'page_view' and props ? 'vid' and created_at >= p_since
  ),
  visits as (select distinct on (vid) vid, src from pv order by vid, created_at),
  vu as (select distinct props->>'vid' vid, user_id from public.app_events where user_id is not null and props ? 'vid'),
  src_rows as (
    select v.src,
           count(distinct v.vid) visitors,
           count(distinct v.vid) filter (where exists (select 1 from vu join public.picks p on p.user_id = vu.user_id where vu.vid = v.vid)) pickers,
           count(distinct v.vid) filter (where exists (select 1 from vu join public.quiz_plays q on q.user_id = vu.user_id where vu.vid = v.vid)) quiz,
           count(distinct v.vid) filter (where exists (select 1 from vu join coh on coh.user_id = vu.user_id where vu.vid = v.vid and coh.back)) returned,
           count(distinct v.vid) filter (where exists (select 1 from vu join auth.users u on u.id = vu.user_id where vu.vid = v.vid and not coalesce(u.is_anonymous, false))) signed
    from visits v group by v.src order by 2 desc limit 8
  ),
  ev as (
    select name, count(*) n, count(distinct coalesce(user_id::text, props->>'vid')) people
    from public.app_events
    where created_at >= p_since and (user_id is null or not public.is_test_user(user_id))
      and name in ('wa_channel','pick_wa','quiz_share','share','signin_done','push_ask','quiz_open','quiz_done','army_tap','ig_follow','double_down')
    group by name
  ),
  armies as (
    select s.slug, s.name,
           (select coalesce(jsonb_agg(jsonb_build_object('label', a.label, 'points', a.points, 'fans', a.fans, 'evicted', a.evicted) order by a.rank_now), '[]'::jsonb)
            from (select * from public.army_standings(s.id) order by rank_now limit 4) a) top
    from public.seasons s where s.status = 'live'
  ),
  locked as (
    select s.name show, e.title, e.lock_at
    from public.events e join public.seasons s on s.id = e.season_id
    where e.status = 'open' and e.lock_at < now() and e.kind <> 'poll'
    order by e.lock_at
  ),
  upcoming as (
    select s.name show, count(*) filter (where e.lock_at < now() + interval '48 hours') next48, count(*) open_n,
           min(e.lock_at) next_lock
    from public.seasons s left join public.events e on e.season_id = s.id and e.status = 'open' and e.lock_at > now() and e.kind <> 'poll'
    where s.status = 'live' group by s.name
  )
  select jsonb_build_object(
    'cohorts', (select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from cohorts c),
    'back_7d', (select jsonb_build_object('players', count(*), 'back', count(*) filter (where back))
                from coh where f >= v_today - 7 and f < v_today),
    'today', jsonb_build_object(
      'players', (select count(*) from today),
      'new_players', (select count(*) from firsts where f = v_today),
      'returning', (select count(*) from today t join firsts fi using (user_id) where fi.f < v_today),
      'picks', (select count(*) from public.picks p join public.events e on e.id = p.event_id
                where (p.created_at at time zone 'Asia/Kolkata')::date = v_today and e.kind <> 'poll' and not public.is_test_user(p.user_id)),
      'poll_votes', (select count(*) from public.picks p join public.events e on e.id = p.event_id
                where (p.created_at at time zone 'Asia/Kolkata')::date = v_today and e.kind = 'poll' and not public.is_test_user(p.user_id)),
      'quiz_started', (select count(*) from public.quiz_plays where day = v_today and not public.is_test_user(user_id)),
      'quiz_done', (select count(*) from public.quiz_plays where day = v_today and finished_at is not null and not public.is_test_user(user_id)),
      'quiz_avg', (select round(avg(correct), 1) from public.quiz_plays where day = v_today and finished_at is not null and not public.is_test_user(user_id)),
      'streak_1', (select count(*) from public.daily_activity where day = v_today and streak = 1 and not public.is_test_user(user_id)),
      'streak_2', (select count(*) from public.daily_activity where day = v_today and streak = 2 and not public.is_test_user(user_id)),
      'streak_3', (select count(*) from public.daily_activity where day = v_today and streak >= 3 and not public.is_test_user(user_id)),
      'best_streak', (select coalesce(max(streak), 0) from public.daily_activity where day >= v_today - 1 and not public.is_test_user(user_id))
    ),
    'sources', (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from src_rows r),
    'events', (select coalesce(jsonb_object_agg(name, jsonb_build_object('n', n, 'people', people)), '{}'::jsonb) from ev),
    'reach', jsonb_build_object(
      'players', (select count(*) from firsts),
      'signed_in', (select count(*) from firsts fi join auth.users u on u.id = fi.user_id where not coalesce(u.is_anonymous, false)),
      'emailable', (select count(*) from firsts fi join auth.users u on u.id = fi.user_id
                    left join public.profiles pr on pr.id = fi.user_id
                    where not coalesce(u.is_anonymous, false)
                      and coalesce(case when u.email like '%@u.andaaza.in' then null else u.email end, pr.contact_email) is not null
                      and coalesce(pr.email_opt_out, false) = false),
      'push', (select count(*) from public.push_subscriptions ps where ps.failures < 3 and not public.is_test_user(ps.user_id))
    ),
    'armies', (select coalesce(jsonb_agg(jsonb_build_object('show', a.name, 'top', a.top)), '[]'::jsonb) from armies a),
    'locked', (select coalesce(jsonb_agg(jsonb_build_object('show', l.show, 'title', l.title, 'lock_at', l.lock_at)), '[]'::jsonb) from locked l),
    'upcoming', (select coalesce(jsonb_agg(to_jsonb(u)), '[]'::jsonb) from upcoming u),
    'quiz_days_left', (select count(*) from public.quiz_days where day > v_today)
  ) into v_out;
  return v_out;
end $$;
revoke all on function public.insights_v2(timestamptz) from public, anon, authenticated;
grant execute on function public.insights_v2(timestamptz) to service_role;
