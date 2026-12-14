-- Referrals: a friend who arrives through your link and makes 2+ picks earns you both +25.
-- The referrer is credited for at most 5 friends. Only new players (account under 3 days old) can be referred.
-- Points go into daily_points (kind 'referral'), so they count for overall and weekly boards and armies,
-- and guests see half, like everything else.

create table if not exists public.referrals (
  referee uuid primary key references auth.users(id) on delete cascade,
  referrer uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  credited_at timestamptz
);
create index if not exists referrals_referrer on public.referrals(referrer);
alter table public.referrals enable row level security;

-- A player's referral code: the first 10 hex characters of their id.
create or replace function public.ref_code(p_user uuid)
returns text language sql immutable as $$
  select left(replace(p_user::text, '-', ''), 10)
$$;

create or replace function public.add_referral_points(p_user uuid, p_points int)
returns void language sql security definer set search_path = public as $$
  insert into public.daily_points (user_id, day, kind, points)
  values (p_user, (now() at time zone 'Asia/Kolkata')::date, 'referral', p_points)
  on conflict (user_id, day, kind) do update set points = public.daily_points.points + excluded.points
$$;
revoke all on function public.add_referral_points(uuid, int) from public, anon, authenticated;

-- Called by the referred player's browser after a pick. Safe to call repeatedly.
create or replace function public.claim_referral(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_ref uuid;
  v_row public.referrals;
  v_picks int;
  v_done int;
begin
  if v_me is null then return jsonb_build_object('status', 'no_user'); end if;
  if p_code is null or p_code !~ '^[0-9a-f]{10}$' then return jsonb_build_object('status', 'bad_code'); end if;

  select * into v_row from public.referrals where referee = v_me;
  if not found then
    select id into v_ref from auth.users where public.ref_code(id) = p_code limit 1;
    if v_ref is null or v_ref = v_me then return jsonb_build_object('status', 'bad_code'); end if;
    if (select created_at from auth.users where id = v_me) < now() - interval '3 days' then
      return jsonb_build_object('status', 'not_new');
    end if;
    insert into public.referrals (referee, referrer) values (v_me, v_ref) returning * into v_row;
  end if;

  if v_row.credited_at is not null then return jsonb_build_object('status', 'credited'); end if;

  select count(*) into v_picks from public.picks p join public.events e on e.id = p.event_id
   where p.user_id = v_me and e.kind <> 'poll';
  if v_picks < 2 then return jsonb_build_object('status', 'pending', 'picks', v_picks); end if;

  update public.referrals set credited_at = now() where referee = v_me and credited_at is null;
  if not found then return jsonb_build_object('status', 'credited'); end if;

  perform public.add_referral_points(v_me, 25);
  select count(*) into v_done from public.referrals where referrer = v_row.referrer and credited_at is not null;
  if v_done <= 5 then perform public.add_referral_points(v_row.referrer, 25); end if;
  return jsonb_build_object('status', 'credited_now');
end $$;
grant execute on function public.claim_referral(text) to authenticated;

-- The current player's code and how many friends have joined through it.
create or replace function public.my_referrals()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', public.ref_code(auth.uid()),
    'credited', (select count(*) from public.referrals where referrer = auth.uid() and credited_at is not null),
    'pending', (select count(*) from public.referrals where referrer = auth.uid() and credited_at is null)
  ) where auth.uid() is not null
$$;
grant execute on function public.my_referrals() to authenticated;
