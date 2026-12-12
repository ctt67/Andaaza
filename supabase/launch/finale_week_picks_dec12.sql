-- Finale-week picks so every show has something open for ad traffic.
-- All of these settle on or before finale night and can't be leaked by Saturday shoots.
-- Names are copied from each show's open winner pick, so labels match exactly.
-- Safe to run twice: a pick with the same title in the same season is skipped.
-- Run in Supabase: SQL Editor > New query > paste the whole file > Run.

begin;

create temp table new_picks (slug text, title text, kind text, sort int, lock_at timestamptz, opts text[]) on commit drop;

insert into new_picks values
  -- Bigg Boss 20 (finale Sun 20 Dec)
  ('bigg-boss-20', 'Finale mein sabse pehle bahar kaun?', 'finale_first_out', 7, '2026-12-20 20:00+05:30', null),
  ('bigg-boss-20', 'Bigg Boss 20 ki winner ladki hogi?', 'yesno', 8, '2026-12-20 20:00+05:30', array['Haan', 'Nahi']),
  ('bigg-boss-20', 'Is hafte mid-week eviction hoga?', 'yesno', 9, '2026-12-14 23:00+05:30', array['Haan', 'Nahi']),
  ('bigg-boss-20', 'Finale mein kitne finalists honge?', 'count', 10, '2026-12-15 23:00+05:30', array['4', '5', '6 ya zyada']),
  -- Bigg Boss Telugu 10 and Tamil 10 (English copy, like their other picks)
  ('bigg-boss-telugu-10', 'Who finishes runner-up?', 'runner_up', 3, '2026-12-20 18:00+05:30', null),
  ('bigg-boss-telugu-10', 'Who is the first finalist out on finale night?', 'finale_first_out', 4, '2026-12-20 18:00+05:30', null),
  ('bigg-boss-tamil-10', 'Who finishes runner-up?', 'runner_up', 3, '2026-12-20 18:00+05:30', null),
  ('bigg-boss-tamil-10', 'Who is the first finalist out on finale night?', 'finale_first_out', 4, '2026-12-20 18:00+05:30', null),
  -- Roadies Rebirth (next episodes Fri 18 and Sat 19 Dec, 7 pm)
  ('roadies-rebirth', 'Agla vote out kis camp se: OGs ya NewGs?', 'camp', 5, '2026-12-18 19:00+05:30', array['OGs', 'NewGs']),
  ('roadies-rebirth', 'Agle vote out mein double elimination hoga?', 'yesno', 6, '2026-12-18 19:00+05:30', array['Haan', 'Nahi']),
  ('roadies-rebirth', 'Roadies Rebirth winner: OG ya NewG?', 'camp_winner', 7, '2027-01-31 19:00+05:30', array['OG', 'NewG']);

do $$
declare
  r record;
  v_season uuid;
  v_winner uuid;
  v_event uuid;
begin
  for r in select * from new_picks loop
    select id into v_season from public.seasons where slug = r.slug;
    if v_season is null then
      raise notice 'Skipped %: season not found', r.slug;
      continue;
    end if;
    if exists (select 1 from public.events where season_id = v_season and title = r.title) then
      continue;
    end if;

    if r.opts is null then
      -- Copy the contestant names from this season's open winner pick.
      select id into v_winner from public.events
        where season_id = v_season and kind = 'winner' and status = 'open'
        order by lock_at desc limit 1;
      if v_winner is null then
        raise notice 'Skipped "%": no open winner pick to copy names from', r.title;
        continue;
      end if;
    end if;

    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, r.title, r.kind, r.sort, r.lock_at)
      returning id into v_event;

    if r.opts is null then
      insert into public.options (event_id, label, sort, contestant_id)
        select v_event, o.label, o.sort, o.contestant_id from public.options o where o.event_id = v_winner;
    else
      insert into public.options (event_id, label, sort)
        select v_event, n, i - 1 from unnest(r.opts) with ordinality as t(n, i);
    end if;
  end loop;
end $$;

commit;

-- Check: every open scored pick per show, soonest lock first.
select s.slug, e.title, to_char(e.lock_at at time zone 'Asia/Kolkata', 'Dy DD Mon HH24:MI') as locks_ist, count(o.id) as options
from public.events e
join public.seasons s on s.id = e.season_id
left join public.options o on o.event_id = e.id
where e.status = 'open' and e.kind <> 'poll' and e.lock_at > now()
group by s.slug, e.title, e.lock_at
order by s.slug, e.lock_at;
