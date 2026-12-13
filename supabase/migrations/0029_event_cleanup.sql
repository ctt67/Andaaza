-- Keep storage lean: roll raw activity events up into a tiny daily summary, keep the
-- visitor-to-player link permanently, then delete raw events.
--   UI noise (taps, sheet opens, tab switches, duplicate pick logs): kept 7 days
--   everything else (page views, sign-ins, shares, channel taps): kept 30 days
-- Game data (picks, scores, quiz plays, streaks) is never touched.

create table if not exists public.event_daily (
  day date not null,
  name text not null,
  src text not null default '',
  events int not null,
  people int not null,
  primary key (day, name, src)
);
alter table public.event_daily enable row level security;

create table if not exists public.visitor_users (
  vid text not null,
  user_id uuid not null,
  first_seen timestamptz not null default now(),
  primary key (vid, user_id)
);
alter table public.visitor_users enable row level security;

-- Backfill the link from events we still have, then keep it current.
insert into public.visitor_users (vid, user_id, first_seen)
select props->>'vid', user_id, min(created_at)
from public.app_events where user_id is not null and props ? 'vid'
group by 1, 2
on conflict do nothing;

create or replace function public.app_events_link_visitor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and new.props ? 'vid' then
    insert into public.visitor_users (vid, user_id) values (new.props->>'vid', new.user_id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists app_events_link_visitor on public.app_events;
create trigger app_events_link_visitor after insert on public.app_events
  for each row execute function public.app_events_link_visitor();

create or replace function public.cleanup_events() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.ist_today();
  v_rolled int;
  v_noise int;
  v_old int;
  v_cron int := 0;
begin
  insert into public.event_daily (day, name, src, events, people)
  select (created_at at time zone 'Asia/Kolkata')::date, name, coalesce(props->>'src', ''),
         count(*), count(distinct coalesce(user_id::text, props->>'vid'))
  from public.app_events
  where (created_at at time zone 'Asia/Kolkata')::date < v_today
  group by 1, 2, 3
  on conflict do nothing;
  get diagnostics v_rolled = row_count;

  delete from public.app_events
  where created_at < now() - interval '7 days'
    and name in ('pick','poll_vote','pick_sheet','sheet_next','next_pick','q_tab','army_tap','home_play',
                 'home_show_open','home_pick','kaccha_bar_open','quiz_answer','quiz_open','dle_open','dle_guess',
                 'dle_hint','dle_teaser','quiz_teaser','reveal_view');
  get diagnostics v_noise = row_count;

  delete from public.app_events where created_at < now() - interval '30 days';
  get diagnostics v_old = row_count;

  begin
    delete from cron.job_run_details where end_time < now() - interval '7 days';
    get diagnostics v_cron = row_count;
  exception when others then v_cron := -1;
  end;

  return jsonb_build_object('rolled_up', v_rolled, 'deleted_noise', v_noise, 'deleted_old', v_old, 'deleted_cron_logs', v_cron);
end $$;
revoke all on function public.cleanup_events() from public, anon, authenticated;

-- Every night at 3:30 am IST.
select cron.unschedule('andaaza-cleanup') where exists (select 1 from cron.job where jobname = 'andaaza-cleanup');
select cron.schedule('andaaza-cleanup', '0 22 * * *', $$select public.cleanup_events()$$);
