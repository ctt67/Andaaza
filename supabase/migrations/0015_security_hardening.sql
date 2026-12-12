-- Applied 13 Dec 2026 via the Supabase connector.
-- Visitors and players never need TRUNCATE, TRIGGER or REFERENCES on any table.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;

-- Only used inside other functions (which run as the owner), never called directly.
revoke execute on function public.is_test_user(uuid) from public, anon, authenticated;

alter function public.set_updated_at() set search_path = public;
-- set_display_name was also recreated with a slur filter matching usernames; see the database for the full body.
