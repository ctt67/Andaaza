-- Andaaza: players can change the name shown on the leaderboard, saboot cards and leagues.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run twice.

-- Names go through set_display_name() so they are always checked. Players can still
-- confirm they are 18+ directly.
revoke update on public.profiles from authenticated;
grant update (adult_confirmed) on public.profiles to authenticated;

alter table public.profiles drop constraint if exists profiles_display_name_length;
alter table public.profiles
  add constraint profiles_display_name_length check (char_length(display_name) between 1 and 24) not valid;

create or replace function public.set_display_name(p_name text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if auth.uid() is null or not public.is_signed_in() then
    raise exception 'Sign in with Google to change your name';
  end if;
  if char_length(v) < 2 or char_length(v) > 24 then
    raise exception 'Names need 2 to 24 characters';
  end if;
  if v ~* '(https?:|www\.|\.(com|in|net|org|io|app|gg|me)\M|@|t\.me)' then
    raise exception 'No links or @handles in names';
  end if;
  if v ~ '[<>{}\[\]\\/|`]' then
    raise exception 'Use letters, numbers and simple punctuation only';
  end if;
  if lower(v) ~ '(admin|andaaza|moderator|official)' then
    raise exception 'Pick a name that doesn''t look official';
  end if;

  update public.profiles set display_name = v where id = auth.uid();
  if not found then
    raise exception 'Open the site once after signing in, then try again';
  end if;
  return v;
end $$;

revoke execute on function public.set_display_name(text) from public, anon;
grant execute on function public.set_display_name(text) to authenticated;
