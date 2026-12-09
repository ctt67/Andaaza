-- Andaaza: table permissions for the app's database roles.
-- Newer Supabase projects don't grant these automatically for tables created in SQL.
-- Row level security (in 0001) still decides which rows each player can see or change.

grant usage on schema public to anon, authenticated, service_role;

-- Everyone can read game data. RLS limits picks, scores and profiles to their owner.
grant select on all tables in schema public to anon, authenticated;

-- Signed-in players (including anonymous ones) can make and change their own picks.
grant insert, update, delete on public.picks to authenticated;

-- Signed-in players can create and update their own profile.
grant insert, update on public.profiles to authenticated;

-- The admin page (service role) can do everything.
grant all on all tables in schema public to service_role;
