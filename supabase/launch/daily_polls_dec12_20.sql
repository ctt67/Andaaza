-- "Aaj ka Andaaza": one unscored poll per show per day, Dec 12 to Dec 20.
-- Each poll locks at 23:59 IST on its day. Options are copied from the show's open winner
-- question (Bigg Boss) or gang question (Roadies), so they match who's still in.
-- Re-runnable: skips any poll whose title already exists for that show and day.

with q(slug, day, title, src_kind) as (
  values
  -- Bigg Boss 20 (Hinglish)
  ('bigg-boss-20', '2026-12-12', 'Is hafte sabse smart game kisne khela?', 'winner'),
  ('bigg-boss-20', '2026-12-13', 'Weekend Ka Vaar mein daant kisko padni chahiye?', 'winner'),
  ('bigg-boss-20', '2026-12-14', 'Ghar ka sabse fake kaun lagta hai?', 'winner'),
  ('bigg-boss-20', '2026-12-15', 'Sabse zyada entertain kisne kiya?', 'winner'),
  ('bigg-boss-20', '2026-12-16', 'Finale week ka sabse strong player kaun?', 'winner'),
  ('bigg-boss-20', '2026-12-17', 'Sabse underrated kaun raha?', 'winner'),
  ('bigg-boss-20', '2026-12-18', 'Kiski journey sabse best rahi?', 'winner'),
  ('bigg-boss-20', '2026-12-19', 'Dil se: trophy kiske haath mein dekhna chahte ho?', 'winner'),
  ('bigg-boss-20', '2026-12-20', 'Season ka MVP kaun?', 'winner'),
  -- Bigg Boss Telugu 10 (English)
  ('bigg-boss-telugu-10', '2026-12-12', 'Who played the smartest game this week?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-13', 'Who deserves to be saved this weekend?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-14', 'Who is the most entertaining in the house?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-15', 'Who is the most underrated contestant?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-16', 'Strongest player in finale week?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-17', 'Whose journey has been the best?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-18', 'Who is the real fan favourite?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-19', 'Heart over head: who do you want to lift the trophy?', 'winner'),
  ('bigg-boss-telugu-10', '2026-12-20', 'Season MVP?', 'winner'),
  -- Bigg Boss Tamil 10 (English)
  ('bigg-boss-tamil-10', '2026-12-12', 'Who played the smartest game this week?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-13', 'Who deserves to be saved this weekend?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-14', 'Who is the most entertaining in the house?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-15', 'Who is the most underrated contestant?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-16', 'Strongest player in finale week?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-17', 'Whose journey has been the best?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-18', 'Who is the real fan favourite?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-19', 'Heart over head: who do you want to lift the trophy?', 'winner'),
  ('bigg-boss-tamil-10', '2026-12-20', 'Season MVP?', 'winner'),
  -- Roadies Rebirth (Hinglish), gang leaders
  ('roadies-rebirth', '2026-12-12', 'Sabse savage gang leader kaun?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-13', 'Kis leader ki gang mein jaana chahoge?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-14', 'Sabse fair leader kaun?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-15', 'Vote out mein sabse smart chaal kiski?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-16', 'Kis leader se sabse zyada darr lagta hai?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-17', 'Sabse entertaining leader kaun?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-18', 'Kiski gang sabse united hai?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-19', 'Best mentor kaun hai?', 'gang_winner'),
  ('roadies-rebirth', '2026-12-20', 'Is season ka fan favourite leader?', 'gang_winner')
),
src as (
  -- The open source question per show (latest one if there are several).
  select distinct on (s.slug, e.kind) s.slug, s.id as season_id, e.id as event_id, e.kind
  from public.seasons s
  join public.events e on e.season_id = s.id
  where e.kind in ('winner', 'gang_winner') and e.status = 'open'
  order by s.slug, e.kind, e.lock_at desc
),
ins as (
  insert into public.events (season_id, title, kind, lock_at, status, sort)
  select src.season_id, q.title, 'poll', (q.day || ' 23:59:00+05:30')::timestamptz, 'open', -100
  from q
  join src on src.slug = q.slug and src.kind = q.src_kind
  where not exists (
    select 1 from public.events x
    where x.season_id = src.season_id and x.kind = 'poll' and x.title = q.title
      and x.lock_at = (q.day || ' 23:59:00+05:30')::timestamptz
  )
  returning id, season_id, title
)
insert into public.options (event_id, label, sort)
select ins.id, o.label, o.sort
from ins
join src on src.season_id = ins.season_id
join q on q.slug = src.slug and q.title = ins.title and q.src_kind = src.kind
join public.options o on o.event_id = src.event_id;

select s.slug, count(*) as polls, min(e.lock_at) as first_lock, max(e.lock_at) as last_lock,
       min((select count(*) from public.options o where o.event_id = e.id)) as min_options
from public.events e join public.seasons s on s.id = e.season_id
where e.kind = 'poll'
group by s.slug order by s.slug;
