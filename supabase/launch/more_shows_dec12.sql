-- Adds three more live shows next to Bigg Boss 20. Nothing existing is changed or deleted.
-- Bigg Boss Telugu 10 and Bigg Boss Tamil 10 (both reported to have their finale on Sun 20 Dec)
-- and Roadies Rebirth (Fri and Sat, 7 pm). Safe to run twice: a season that already exists is skipped.
-- Run once in Supabase: SQL Editor > New query > paste the whole file > Run.

begin;

do $$
declare
  v_show uuid;
  v_season uuid;
  v_event uuid;
  v_names text[];
begin
  -- ---------------------------------------------------------------- Bigg Boss Telugu 10
  if not exists (select 1 from public.seasons where slug = 'bigg-boss-telugu-10') then
    insert into public.shows (name, network, language) values ('Bigg Boss Telugu', 'Star Maa / JioHotstar', 'te')
      returning id into v_show;
    insert into public.seasons (show_id, name, slug, status, created_at)
      values (v_show, 'Bigg Boss Telugu 10', 'bigg-boss-telugu-10', 'live', now() + interval '1 second')
      returning id into v_season;

    -- In the house after the Shiva and Sudheer double eviction. Ramakrishna (RK) is the first finalist.
    v_names := array['Ramakrishna', 'Thrigun', 'Mukesh', 'Debjani', 'Ram Prasad', 'Aman', 'Naresh'];

    -- Last elimination before the finale. RK is safe, so six names.
    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Who gets evicted this weekend?', 'eviction', 1, '2026-12-12 14:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(array['Thrigun', 'Mukesh', 'Debjani', 'Ram Prasad', 'Aman', 'Naresh']) with ordinality as t(n, o);

    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Who wins Bigg Boss Telugu 10?', 'winner', 2, '2026-12-20 18:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(v_names) with ordinality as t(n, o);

    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Who finishes runner-up?', 'runner_up', 3, '2026-12-20 18:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(v_names) with ordinality as t(n, o);
  end if;

  -- ---------------------------------------------------------------- Bigg Boss Tamil 10
  if not exists (select 1 from public.seasons where slug = 'bigg-boss-tamil-10') then
    insert into public.shows (name, network, language) values ('Bigg Boss Tamil', 'Vijay TV / JioHotstar', 'ta')
      returning id into v_show;
    insert into public.seasons (show_id, name, slug, status, created_at)
      values (v_show, 'Bigg Boss Tamil 10', 'bigg-boss-tamil-10', 'live', now() + interval '2 seconds')
      returning id into v_season;

    -- The Ticket to Finale eight minus Prithvi (reported to have left with the money box on 9 Dec).
    -- Jason is the first finalist.
    v_names := array['Jason', 'TTF Vasan', 'Dhanya', 'Lakshmi Priya', 'Ansar', 'Vinoth', 'Muniyamma'];

    -- If there is no eviction this weekend, void this pick in admin.
    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Who gets evicted this weekend?', 'eviction', 1, '2026-12-12 14:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(array['TTF Vasan', 'Dhanya', 'Lakshmi Priya', 'Ansar', 'Vinoth', 'Muniyamma']) with ordinality as t(n, o);

    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Who wins Bigg Boss Tamil 10?', 'winner', 2, '2026-12-20 18:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(v_names) with ordinality as t(n, o);

    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Who finishes runner-up?', 'runner_up', 3, '2026-12-20 18:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(v_names) with ordinality as t(n, o);
  end if;

  -- ---------------------------------------------------------------- Roadies Rebirth
  if not exists (select 1 from public.seasons where slug = 'roadies-rebirth') then
    insert into public.shows (name, network, language) values ('Roadies', 'MTV / JioHotstar / Netflix', 'hi')
      returning id into v_show;
    insert into public.seasons (show_id, name, slug, status, created_at)
      values (v_show, 'Roadies Rebirth', 'roadies-rebirth', 'live', now() + interval '3 seconds')
      returning id into v_season;

    -- Saturday 12 Dec, 7 pm episode. OGs: Nikhil, Neha, Prince. NewGs: Abhishek Malhan, Bani J, Baseer.
    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Aaj ka task kaun jeetega: OGs ya NewGs?', 'task', 1, '2026-12-12 19:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort) values (v_event, 'OGs', 0), (v_event, 'NewGs', 1);

    -- Haan = at least one Roadie is voted out or eliminated in this episode.
    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Aaj ke episode mein vote out hoga?', 'yesno', 2, '2026-12-12 19:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort) values (v_event, 'Haan', 0), (v_event, 'Nahi', 1);
  end if;
end $$;

commit;

-- Check: one row per live season with its number of open picks.
select s.name, s.slug, count(e.id) as picks
from public.seasons s
left join public.events e on e.season_id = s.id
where s.status = 'live'
group by s.name, s.slug, s.created_at
order by s.created_at;
