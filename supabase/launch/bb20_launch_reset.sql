-- Andaaza launch reset: wipes all test game data and loads the Bigg Boss 20 picks.
-- Keeps player accounts (profiles) so you stay signed in as admin.
-- Run once in Supabase: SQL Editor > New query > paste the whole file > Run.

begin;

truncate table
  public.scores,
  public.results,
  public.picks,
  public.options,
  public.events,
  public.seasons,
  public.shows,
  public.contestants,
  public.league_members,
  public.leagues,
  public.app_events
restart identity;

do $$
declare
  v_show uuid;
  v_season uuid;
  v_event uuid;
  v_names text[] := array['Qazi Touqeer', 'ScoutOP', 'Yung DSA', 'Gullu', 'Arishfa Khan', 'Aamrapali Dubey', 'Kanika Mann'];
  v_name text;
  i int;
begin
  insert into public.shows (name, network) values ('Bigg Boss', 'Colors / JioHotstar') returning id into v_show;
  insert into public.seasons (show_id, name, slug, status)
    values (v_show, 'Bigg Boss 20', 'bigg-boss-20', 'live') returning id into v_season;

  foreach v_name in array v_names loop
    insert into public.contestants (name) values (v_name);
  end loop;

  -- 1. Ticket to Finale (Kanika, Gullu, ScoutOP and Arishfa are out of the race)
  insert into public.events (season_id, title, kind, sort, lock_at)
    values (v_season, 'Ticket to Finale kaun jeetega?', 'ticket_to_finale', 1, '2026-12-10 21:00+05:30')
    returning id into v_event;
  insert into public.options (event_id, label, contestant_id, sort)
    select v_event, n, (select id from public.contestants where name = n), o
    from unnest(array['Qazi Touqeer', 'Yung DSA', 'Aamrapali Dubey']) with ordinality as t(n, o);

  -- 2. This weekend's eviction (all 7 nominated). Double eviction: settle with both names.
  insert into public.events (season_id, title, kind, sort, lock_at)
    values (v_season, 'Is weekend ghar se bahar kaun?', 'eviction', 2, '2026-12-11 23:00+05:30')
    returning id into v_event;
  insert into public.options (event_id, label, contestant_id, sort)
    select v_event, n, (select id from public.contestants where name = n), o
    from unnest(v_names) with ordinality as t(n, o);

  -- 3. Double eviction?
  insert into public.events (season_id, title, kind, sort, lock_at)
    values (v_season, 'Is weekend double eviction hoga?', 'yesno', 3, '2026-12-11 23:00+05:30')
    returning id into v_event;
  insert into public.options (event_id, label, sort) values (v_event, 'Haan', 0), (v_event, 'Nahi', 1);

  -- 4. Salman back? Haan = he hosts at least one Weekend Ka Vaar episode this weekend.
  insert into public.events (season_id, title, kind, sort, lock_at)
    values (v_season, 'Is Weekend Ka Vaar Salman Khan aayenge?', 'yesno', 4, '2026-12-11 23:00+05:30')
    returning id into v_event;
  insert into public.options (event_id, label, sort) values (v_event, 'Haan', 0), (v_event, 'Nahi', 1);

  -- 5. Winner
  insert into public.events (season_id, title, kind, sort, lock_at)
    values (v_season, 'Bigg Boss 20 kaun jeetega?', 'winner', 5, '2026-12-20 20:00+05:30')
    returning id into v_event;
  insert into public.options (event_id, label, contestant_id, sort)
    select v_event, n, (select id from public.contestants where name = n), o
    from unnest(v_names) with ordinality as t(n, o);

  -- 6. Runner-up
  insert into public.events (season_id, title, kind, sort, lock_at)
    values (v_season, 'Runner-up kaun banega?', 'runner_up', 6, '2026-12-20 20:00+05:30')
    returning id into v_event;
  insert into public.options (event_id, label, contestant_id, sort)
    select v_event, n, (select id from public.contestants where name = n), o
    from unnest(v_names) with ordinality as t(n, o);
end $$;

commit;

-- Check: should list 6 picks with their option counts.
select e.sort, e.title, to_char(e.lock_at at time zone 'Asia/Kolkata', 'Dy DD Mon HH24:MI') as locks_ist,
       count(o.id) as options
from public.events e join public.options o on o.event_id = e.id
group by e.id order by e.sort;
