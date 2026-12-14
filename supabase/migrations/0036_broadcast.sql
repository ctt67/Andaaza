-- One-off announcement emails: each player at most once per broadcast; opt-outs and username-only
-- placeholder addresses (@u.andaaza.in, which reach no one) are skipped.
create table if not exists public.broadcast_sends (
  broadcast text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (broadcast, user_id)
);
alter table public.broadcast_sends enable row level security;

create or replace function public.broadcast_recipients(p_broadcast text)
returns table (user_id uuid, email text, ref text)
language sql stable security definer set search_path = public as $$
  select u.id, coalesce(nullif(pr.contact_email, ''), u.email), public.ref_code(u.id)
  from auth.users u
  left join public.profiles pr on pr.id = u.id
  where coalesce(nullif(pr.contact_email, ''), u.email) is not null
    and coalesce(nullif(pr.contact_email, ''), u.email) not ilike '%@u.andaaza.in'
    and coalesce(pr.email_opt_out, false) = false
    and not exists (select 1 from public.broadcast_sends b where b.broadcast = p_broadcast and b.user_id = u.id)
$$;
revoke all on function public.broadcast_recipients(text) from public, anon, authenticated;
grant execute on function public.broadcast_recipients(text) to service_role;
