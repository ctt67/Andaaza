-- Result emails: after a pick is settled, signed-in players get one email with how their picks went.
-- The site's /api/notify route sends them; this file adds the bookkeeping and a schedule.

alter table public.profiles add column if not exists email_opt_out boolean not null default false;

-- One row per pick that has been emailed (or skipped), so nobody gets the same result twice.
create table if not exists public.result_emails (
  pick_id uuid primary key references public.picks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  skipped boolean not null default false
);
alter table public.result_emails enable row level security; -- no policies: server only
grant select, insert, update, delete on public.result_emails to service_role;

-- Settled picks of signed-in players that haven't been emailed yet. Only results from the last
-- 3 days, so turning this on never mails people about old results.
create or replace function public.pending_result_emails()
returns table (
  pick_id uuid,
  user_id uuid,
  email text,
  display_name text,
  opted_out boolean,
  season_name text,
  season_slug text,
  show_language text,
  event_title text,
  picked text,
  winners text,
  points int,
  doubled boolean,
  settled_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select
    p.id,
    p.user_id,
    u.email,
    coalesce(pr.display_name, 'there'),
    coalesce(pr.email_opt_out, false),
    s.name,
    s.slug,
    sh.language,
    e.title,
    o.label,
    (select string_agg(wo.label, ', ' order by wo.sort) from public.results r join public.options wo on wo.id = r.option_id where r.event_id = e.id),
    coalesce(sc.points, 0),
    coalesce(p.doubled, false),
    (select max(r.settled_at) from public.results r where r.event_id = e.id)
  from public.picks p
  join public.events e on e.id = p.event_id and e.status = 'settled'
  join public.seasons s on s.id = e.season_id
  join public.shows sh on sh.id = s.show_id
  join public.options o on o.id = p.option_id
  join auth.users u on u.id = p.user_id and not coalesce(u.is_anonymous, false) and u.email is not null
  left join public.profiles pr on pr.id = p.user_id
  left join public.scores sc on sc.pick_id = p.id
  where not exists (select 1 from public.result_emails re where re.pick_id = p.id)
    and (select max(r.settled_at) from public.results r where r.event_id = e.id) > now() - interval '3 days'
  order by p.user_id
  limit 2000
$$;
revoke execute on function public.pending_result_emails() from public, anon, authenticated;
grant execute on function public.pending_result_emails() to service_role;

-- Every 10 minutes, ask the site to send any pending result emails. The route is idempotent,
-- so a call with nothing pending does nothing.
create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.unschedule('andaaza-result-emails') where exists (select 1 from cron.job where jobname = 'andaaza-result-emails');
select cron.schedule(
  'andaaza-result-emails',
  '*/10 * * * *',
  $$ select net.http_post(url := 'https://andaaza.in/api/notify', body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb) $$
);
