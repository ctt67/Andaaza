-- Username and password accounts (see src/app/api/account/username). Applied 13 Dec 2026.
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists contact_email text;
create unique index if not exists profiles_username_key on public.profiles (lower(username)) where username is not null;

-- Turns a guest into a permanent account once the server has given it a username login.
create or replace function public.promote_user(p_user uuid)
returns void
language sql
security definer
set search_path = public
as $$ update auth.users set is_anonymous = false where id = p_user $$;
revoke execute on function public.promote_user(uuid) from public, anon, authenticated;
grant execute on function public.promote_user(uuid) to service_role;

-- Result emails: username accounts log in with a placeholder address (@u.andaaza.in) that is never mailed;
-- use the optional contact email they gave instead.
do $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'pending_result_emails';
  if def not ilike '%contact_email%' then
    def := regexp_replace(def, 'u\.email,\s*coalesce\(pr\.display_name', 'coalesce(pr.contact_email, case when u.email ilike ''%@u.andaaza.in'' then null else u.email end), coalesce(pr.display_name');
    def := regexp_replace(def, '\s+and\s+u\.email\s+is\s+not\s+null', '');
    def := regexp_replace(def, 'where\s+not\s+exists\s+\(select\s+1\s+from\s+public\.result_emails', 'where (pr.contact_email is not null or (u.email is not null and u.email not ilike ''%@u.andaaza.in'')) and not exists (select 1 from public.result_emails');
    execute def;
  end if;
end $$;

-- Only the server sets username and contact_email; players can create their own profile with the other columns.
revoke insert on public.profiles from authenticated, anon;
grant insert (id, display_name, adult_confirmed, email_opt_out, created_at) on public.profiles to authenticated;

-- Server-side check so a taken name gets a clear message.
create or replace function public.username_taken(p_username text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from auth.users where lower(email) = lower(p_username) || '@u.andaaza.in')
      or exists (select 1 from public.profiles where lower(username) = lower(p_username))
$$;
revoke execute on function public.username_taken(text) from public, anon, authenticated;
grant execute on function public.username_taken(text) to service_role;
