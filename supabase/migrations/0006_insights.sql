-- Andaaza: admin insights.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run twice.

-- Tracking stays open to everyone, but oversized payloads are dropped.
create or replace function public.track(p_name text, p_props jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = public as $$
  insert into public.app_events (name, props, user_id, is_guest)
  select left(p_name, 40), coalesce(p_props, '{}'::jsonb), auth.uid(),
    case when auth.uid() is null then null else not public.is_signed_in() end
  where pg_column_size(coalesce(p_props, '{}'::jsonb)) <= 2000
$$;
grant execute on function public.track(text, jsonb) to anon, authenticated;

create index if not exists app_events_time_idx on public.app_events (created_at);

-- Everything the insights page shows, in one call. "who" is the browser id (vid),
-- falling back to the account id for events tracked before vids existed.
create or replace function public.insights(p_since timestamptz)
returns jsonb
language sql stable security definer set search_path = public as $$
  with ev as (
    select
      name,
      props,
      is_guest,
      created_at,
      coalesce(props->>'vid', user_id::text) as who,
      coalesce(nullif(props->>'src', ''), 'unknown') as src
    from public.app_events
    where created_at >= p_since
  ),
  real_picks as (
    select p.*, coalesce(u.is_anonymous, false) as guest
    from public.picks p
    join auth.users u on u.id = p.user_id
    where p.created_at >= p_since
  )
  select jsonb_build_object(
    'visitors', (select count(distinct who) from ev where name = 'page_view'),
    'new_visitors', (select count(distinct who) from ev where name = 'page_view' and props->>'new' = 'true'),
    'views', (select count(*) from ev where name = 'page_view'),
    'returning', (
      select count(*) from (
        select who from ev where name = 'page_view'
        group by who
        having count(distinct (created_at at time zone 'Asia/Kolkata')::date) > 1
      ) r
    ),
    'pickers_tracked', (select count(distinct who) from ev where name = 'pick'),
    'pickers', (select count(distinct user_id) from real_picks),
    'pickers_signed_in', (select count(distinct user_id) from real_picks where not guest),
    'picks', (select count(*) from real_picks),
    'signin_clicks', (select count(distinct who) from ev where name = 'signin_click'),
    'signins', (select count(distinct who) from ev where name = 'signin_done'),
    'new_accounts', (
      select count(*) from auth.users u
      where not coalesce(u.is_anonymous, false) and u.created_at >= p_since
    ),
    'sharers', (select count(distinct who) from ev where name = 'share'),
    'shares', (select count(*) from ev where name = 'share'),
    'share_visits', (
      select count(distinct who) from ev
      where name = 'page_view' and props->>'via' like 'share\_%'
    ),
    'leagues_created', (select count(*) from ev where name = 'league_create'),
    'league_joins', (select count(*) from ev where name = 'league_join'),
    'double_downs', (select count(*) from ev where name = 'double_down' and props->>'on' = 'true'),
    'reminders', (select count(*) from ev where name = 'remind'),
    'reveals', (select count(distinct who) from ev where name = 'reveal_view'),
    'challenge_opens', (select count(*) from ev where name = 'challenge_open'),
    'mobile_share', (
      select round(100.0 * count(distinct who) filter (where props->>'mobile' = 'true')
                   / nullif(count(distinct who), 0))
      from ev where name = 'page_view'
    ),
    'sources', (
      select coalesce(jsonb_agg(s order by s.visitors desc, s.src), '[]'::jsonb) from (
        select
          src,
          count(distinct who) filter (where name = 'page_view') as visitors,
          count(distinct who) filter (where name = 'pick') as pickers,
          count(distinct who) filter (where name = 'signin_done') as signins,
          count(distinct who) filter (where name = 'share') as sharers
        from ev
        group by src
      ) s
    ),
    'shares_by', (
      select coalesce(jsonb_agg(s order by s.n desc), '[]'::jsonb) from (
        select coalesce(props->>'kind', '?') as kind, coalesce(props->>'channel', '?') as channel, count(*) as n
        from ev where name = 'share'
        group by 1, 2
      ) s
    ),
    'daily', (
      select coalesce(jsonb_agg(d order by d.day), '[]'::jsonb) from (
        select
          to_char((created_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as day,
          count(distinct who) filter (where name = 'page_view') as visitors,
          count(distinct who) filter (where name = 'pick') as pickers,
          count(*) filter (where name = 'share') as shares
        from ev
        group by 1
      ) d
    ),
    'hourly', (
      select coalesce(jsonb_agg(h order by h.hour), '[]'::jsonb) from (
        select
          to_char(date_trunc('hour', created_at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD"T"HH24') as hour,
          count(distinct who) filter (where name = 'page_view') as visitors,
          count(distinct who) filter (where name = 'pick') as pickers
        from public.app_events e,
             lateral (select coalesce(e.props->>'vid', e.user_id::text) as who) w
        where created_at >= now() - interval '24 hours'
        group by 1
      ) h
    ),
    'pages', (
      select coalesce(jsonb_agg(pg order by pg.views desc), '[]'::jsonb) from (
        select
          regexp_replace(coalesce(props->>'path', '?'), '^/(p|vs|l)/[^/]+', '/\1/…') as path,
          count(*) as views,
          count(distinct who) as people
        from ev where name = 'page_view'
        group by 1
        order by 2 desc
        limit 12
      ) pg
    ),
    'questions', (
      select coalesce(jsonb_agg(q order by q.lock_at), '[]'::jsonb) from (
        select
          e.title,
          e.status,
          e.lock_at,
          count(p.id) filter (where not coalesce(u.is_anonymous, false)) as signed_in,
          count(p.id) filter (where coalesce(u.is_anonymous, false)) as guests,
          count(p.id) filter (where p.doubled) as doubled
        from public.events e
        join public.seasons s on s.id = e.season_id and s.status = 'live'
        left join public.picks p on p.event_id = e.id
        left join auth.users u on u.id = p.user_id
        group by e.id
      ) q
    ),
    'actions', (
      select coalesce(jsonb_agg(a order by a.total desc), '[]'::jsonb) from (
        select name, count(*) as total, count(distinct who) as people
        from ev group by name
      ) a
    ),
    'recent', (
      select coalesce(jsonb_agg(r order by r.at desc), '[]'::jsonb) from (
        select
          name,
          src,
          is_guest,
          created_at as at,
          coalesce(props->>'path', props->>'channel', props->>'kind', props->>'name', '') as detail
        from ev
        order by created_at desc
        limit 40
      ) r
    )
  )
$$;

revoke execute on function public.insights(timestamptz) from public, anon, authenticated;
grant execute on function public.insights(timestamptz) to service_role;
