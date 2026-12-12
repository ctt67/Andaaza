-- Settle the three Roadies picks that locked Sat 12 Dec, 7 pm (Episode 18).
-- Edit the three answers below, then run in Supabase SQL Editor.
-- For the gang pick, list every leader whose Roadie went out (one or two names).

do $$
declare
  task_winner text   := 'OGs';                -- 'OGs' or 'NewGs'
  vote_out    text   := 'Haan';               -- 'Haan' or 'Nahi'
  gangs_out   text[] := array['Baseer Ali'];  -- leader names exactly as in the pick
  v_season uuid;
  v_event uuid;
begin
  if not task_winner = any(array['OGs','NewGs']) or not vote_out = any(array['Haan','Nahi']) then
    raise exception 'Check the spelling of the answers at the top';
  end if;
  if vote_out = 'Haan' and exists (select 1 from unnest(gangs_out) g where g <> all(array['Prince Narula','Neha Dhupia','Nikhil Chinapa','Abhishek Malhan','Bani J','Baseer Ali'])) then
    raise exception 'A gang leader name is misspelled';
  end if;
  select id into v_season from public.seasons where slug = 'roadies-rebirth';

  select id into v_event from public.events where season_id = v_season and title = 'Aaj ka task kaun jeetega: OGs ya NewGs?' and status = 'open';
  perform public.settle_event(v_event, array(select id from public.options where event_id = v_event and label = task_winner));

  select id into v_event from public.events where season_id = v_season and title = 'Aaj ke episode mein vote out hoga?' and status = 'open';
  perform public.settle_event(v_event, array(select id from public.options where event_id = v_event and label = vote_out));

  -- No vote-out this episode means the gang pick stays open for the next vote-out.
  if vote_out = 'Haan' then
    select id into v_event from public.events where season_id = v_season and title = 'Agla vote out kiski gang se hoga?' and status = 'open';
    perform public.settle_event(v_event, array(select id from public.options where event_id = v_event and label = any(gangs_out)));
  end if;
end $$;

select e.title, e.status from public.events e join public.seasons s on s.id = e.season_id
where s.slug = 'roadies-rebirth' order by e.sort;
