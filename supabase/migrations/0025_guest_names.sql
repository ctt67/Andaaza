-- Guests can set a display name too. Creates their profile row if it doesn't exist yet.
-- Same name rules as before. Signing in later keeps the name (Google) or replaces it with
-- the chosen username (username sign-up).
create or replace function public.set_display_name(p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare v text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if auth.uid() is null then raise exception 'Make a pick first, then set your name'; end if;
  if char_length(v) < 2 or char_length(v) > 24 then raise exception 'Names need 2 to 24 characters'; end if;
  if v ~* '(https?:|www\.|\.(com|in|net|org|io|app|gg|me)\M|@|t\.me)' then raise exception 'No links or @handles in names'; end if;
  if v ~ '[<>{}\[\]\\/|`]' then raise exception 'Use letters, numbers and simple punctuation only'; end if;
  if lower(v) ~ '(admin|andaaza|moderator|official)' then raise exception 'Pick a name that doesn''t look official'; end if;
  if lower(v) ~ '^fan\s*#' then raise exception 'Pick your own name'; end if;
  if regexp_replace(lower(v), '[^a-z]', '', 'g') ~ '(chutiya|chutia|madarchod|behenchod|bhenchod|bsdk|gandu|randi|lauda|bhosdi|fuck|bitch|slut|whore|nigger|nigga|rape|porn)'
     or regexp_replace(lower(v), '[^a-z]', '', 'g') in ('mc', 'bc', 'lund', 'loda')
  then raise exception 'Pick a different name'; end if;
  insert into public.profiles (id, display_name) values (auth.uid(), v)
  on conflict (id) do update set display_name = excluded.display_name;
  return v;
end $$;

-- Receipts show a guest's chosen name or their Fan # instead of "A fan".
create or replace function public.get_receipt(p_pick uuid)
returns table (pick_id uuid, user_id uuid, display_name text, event_id uuid, event_title text, season_name text, option_label text, picked_at timestamptz, lock_at timestamptz, event_status text, option_picks bigint, total_picks bigint, is_correct boolean, points integer, doubled boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.user_id, coalesce(nullif(trim(pr.display_name), ''), public.guest_name(p.user_id)), e.id, e.title, s.name, o.label, p.updated_at, e.lock_at, e.status,
    (select count(*) from public.picks x join auth.users u on u.id = x.user_id
      where x.option_id = p.option_id and (not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id))),
    (select count(*) from public.picks x join auth.users u on u.id = x.user_id
      where x.event_id = p.event_id and (not coalesce(u.is_anonymous, false) and not public.is_test_user(u.id))),
    case when e.status = 'settled' then exists (
      select 1 from public.results r where r.event_id = e.id and r.option_id = p.option_id) else null end,
    public.guest_pts(sc.points, public.is_guest(p.user_id)),
    p.doubled
  from public.picks p
  join public.events e on e.id = p.event_id
  join public.seasons s on s.id = e.season_id
  join public.options o on o.id = p.option_id
  left join public.profiles pr on pr.id = p.user_id
  left join public.scores sc on sc.pick_id = p.id
  where p.id = p_pick
$$;
