-- Test accounts (RG's own) stay usable for testing but stop counting anywhere:
-- fan armies, scoring, leaderboards, stats and the insights page.
-- Safe to run twice.

create table if not exists public.test_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);
alter table public.test_users enable row level security;
grant all on public.test_users to service_role;

create or replace function public.is_test_user(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select exists (select 1 from public.test_users t where t.user_id = p_user) $$;
grant execute on function public.is_test_user(uuid) to anon, authenticated, service_role;

-- RG's signed-in accounts: display name Rohan on his gar... Gmail addresses.
insert into public.test_users (user_id, note)
select u.id, 'RG'
from auth.users u join public.profiles p on p.id = u.id
where not coalesce(u.is_anonymous, false) and p.display_name = 'Rohan' and u.email ilike 'gar%@gmail.com'
on conflict do nothing;

-- Add "and not a test user" next to every signed-in check in the counting functions.
do $$
declare
  f record;
  def text;
begin
  for f in
    select p.oid, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('game_stats', 'get_crowd', 'get_leaderboard', 'get_leaderboard_week', 'get_receipt', 'insights', 'settle_event')
      and p.prosrc not ilike '%is_test_user%'
  loop
    def := pg_get_functiondef(f.oid);
    def := regexp_replace(def, 'not\s+coalesce\(u\.is_anonymous,\s*false\)', '(not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id))', 'g');
    def := regexp_replace(def, 'not\s+coalesce\(u\.is_anonymous,\s*true\)', '(not coalesce(u.is_anonymous, true) and not public.is_test_user(u.id))', 'g');
    if f.proname = 'insights' then
      -- Visitors and all-picker counts too, not just signed-in ones.
      def := regexp_replace(def, '(from\s+public\.app_events\s+where\s+created_at\s*>=\s*p_since)', '\1 and (user_id is null or not public.is_test_user(user_id))', 'g');
      def := regexp_replace(def, '(join\s+auth\.users\s+u\s+on\s+u\.id\s*=\s*p\.user_id\s+where\s+p\.created_at\s*>=\s*p_since)', '\1 and not public.is_test_user(p.user_id)', 'g');
      def := regexp_replace(def, '(where\s+created_at\s*>=\s*now\(\)\s*-\s*interval\s+''24 hours'')', '\1 and (e.user_id is null or not public.is_test_user(e.user_id))', 'g');
    end if;
    execute def;
  end loop;
end $$;
