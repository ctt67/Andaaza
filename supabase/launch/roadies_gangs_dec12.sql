-- Two more Roadies Rebirth picks built on the six gang leaders (names every fan knows).
-- Safe to run twice: a pick with the same title is skipped.

do $$
declare
  v_season uuid;
  v_event uuid;
  v_leaders text[] := array['Prince Narula', 'Neha Dhupia', 'Nikhil Chinapa', 'Abhishek Malhan', 'Bani J', 'Baseer Ali'];
begin
  select id into v_season from public.seasons where slug = 'roadies-rebirth';
  if v_season is null then
    raise exception 'Run more_shows_dec12.sql first';
  end if;

  -- Settle with the gang leader whose Roadie goes out in the next vote-out (tick two if two go).
  if not exists (select 1 from public.events where season_id = v_season and kind = 'vote_out' and status = 'open') then
    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Agla vote out kiski gang se hoga?', 'vote_out', 3, '2026-12-12 19:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(v_leaders) with ordinality as t(n, o);
  end if;

  -- Season winner by gang. The finale date isn't announced: move lock_at once it is.
  if not exists (select 1 from public.events where season_id = v_season and kind = 'gang_winner') then
    insert into public.events (season_id, title, kind, sort, lock_at)
      values (v_season, 'Roadies Rebirth kiski gang jeetegi?', 'gang_winner', 4, '2027-01-31 19:00+05:30')
      returning id into v_event;
    insert into public.options (event_id, label, sort)
      select v_event, n, o from unnest(v_leaders) with ordinality as t(n, o);
  end if;
end $$;

select e.title, e.kind, to_char(e.lock_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH24:MI') as locks, count(o.id) as options
from public.events e
join public.seasons s on s.id = e.season_id
join public.options o on o.event_id = e.id
where s.slug = 'roadies-rebirth'
group by e.title, e.kind, e.lock_at, e.sort
order by e.sort;
