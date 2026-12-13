-- Game-level insights to sit next to the traffic ones: pick tiers and Double Down outcomes,
-- quiz question difficulty, streaks, polls, army switching, top players, sends and storage.
create or replace function public.insights_game(p_since timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.ist_today();
begin
  return jsonb_build_object(
    'tiers', (
      select coalesce(jsonb_agg(jsonb_build_object('tier', t.tier, 'picks', t.picks, 'settled', t.settled, 'right', t.right_n) order by t.tier), '[]'::jsonb)
      from (
        select coalesce(p.tier, 'none') tier, count(*) picks,
               count(*) filter (where e.status = 'settled') settled,
               count(*) filter (where e.status = 'settled' and exists (select 1 from public.results r where r.event_id = p.event_id and r.option_id = p.option_id)) right_n
        from public.picks p join public.events e on e.id = p.event_id
        where e.kind <> 'poll' and p.created_at >= p_since and not public.is_test_user(p.user_id)
        group by 1
      ) t),
    'double_down', (
      select jsonb_build_object(
        'picks', count(*),
        'won', count(*) filter (where e.status = 'settled' and exists (select 1 from public.results r where r.event_id = p.event_id and r.option_id = p.option_id)),
        'lost', count(*) filter (where e.status = 'settled' and not exists (select 1 from public.results r where r.event_id = p.event_id and r.option_id = p.option_id)))
      from public.picks p join public.events e on e.id = p.event_id
      where p.doubled and not public.is_test_user(p.user_id)),
    'changed_picks', (
      select count(*) from public.picks p join public.events e on e.id = p.event_id
      where e.kind <> 'poll' and p.updated_at > p.created_at + interval '5 seconds' and p.created_at >= p_since and not public.is_test_user(p.user_id)),
    'army_switches', (
      select count(*) from public.picks p join public.events e on e.id = p.event_id
      where e.kind in ('winner', 'gang_winner') and p.updated_at > p.created_at + interval '5 seconds' and not public.is_test_user(p.user_id)),
    'quiz_days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'started', d.started, 'done', d.done, 'avg', d.avg) order by d.day desc), '[]'::jsonb)
      from (
        select day, count(*) started, count(*) filter (where finished_at is not null) done,
               round(avg(correct) filter (where finished_at is not null), 1) avg
        from public.quiz_plays where not public.is_test_user(user_id) group by day order by day desc limit 7
      ) d),
    'quiz_questions', (
      select coalesce(jsonb_agg(jsonb_build_object('q', x.q, 'level', x.level, 'answered', x.answered, 'right', x.right_n) order by x.answered desc, x.q), '[]'::jsonb)
      from (
        select qq.q, qq.level, count(*) answered,
               count(*) filter (where qp.answers[i] = qq.answer) right_n
        from public.quiz_plays qp
        join public.quiz_days qd on qd.day = qp.day
        cross join lateral generate_subscripts(qp.answers, 1) i
        join public.quiz_questions qq on qq.id = qd.qids[i]
        where not public.is_test_user(qp.user_id) and qp.day >= v_today - 6
        group by qq.q, qq.level
      ) x),
    'quiz_scores', (
      select coalesce(jsonb_object_agg(correct, n), '{}'::jsonb)
      from (select correct, count(*) n from public.quiz_plays where finished_at is not null and not public.is_test_user(user_id) and day >= v_today - 6 group by correct) s),
    'streaks', (
      select coalesce(jsonb_object_agg(b, n), '{}'::jsonb)
      from (
        select case when m >= 7 then '7+' when m >= 3 then '3-6' else m::text end b, count(*) n
        from (select user_id, max(streak) m from public.daily_activity where not public.is_test_user(user_id) group by user_id) u
        group by 1) s),
    'polls', (
      select coalesce(jsonb_agg(jsonb_build_object('show', s.name, 'title', e.title, 'votes', v.n, 'lock_at', e.lock_at) order by e.lock_at desc), '[]'::jsonb)
      from public.events e join public.seasons s on s.id = e.season_id
      cross join lateral (select count(*) n from public.picks p where p.event_id = e.id and not public.is_test_user(p.user_id)) v
      where e.kind = 'poll' and e.lock_at >= p_since and e.lock_at <= now() + interval '1 day'),
    'top_players', (
      select coalesce(jsonb_agg(jsonb_build_object('name', l.display_name, 'points', l.points, 'correct', l.correct, 'guest', l.is_guest)), '[]'::jsonb)
      from (select * from public.get_leaderboard(null) limit 10) l),
    'guests_on_board', (select count(*) filter (where is_guest) from public.get_leaderboard(null)),
    'daily_points', (
      select coalesce(jsonb_object_agg(kind, pts), '{}'::jsonb)
      from (select kind, sum(points) pts from public.daily_points where created_at >= p_since and not public.is_test_user(user_id) group by kind) k),
    'emails_by_day', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d, 'n', n) order by d desc), '[]'::jsonb)
      from (select (sent_at at time zone 'Asia/Kolkata')::date d, count(*) n from public.result_emails group by 1 order by 1 desc limit 7) x),
    'pushes', (select count(*) from public.push_log),
    'storage', jsonb_build_object(
      'db', pg_size_pretty(pg_database_size(current_database())),
      'db_bytes', pg_database_size(current_database()),
      'events_rows', (select count(*) from public.app_events),
      'events_size', pg_size_pretty(pg_total_relation_size('public.app_events')),
      'oldest_event', (select min(created_at) from public.app_events))
  );
end $$;
revoke all on function public.insights_game(timestamptz) from public, anon, authenticated;
grant execute on function public.insights_game(timestamptz) to service_role;
