import type { Metadata } from "next";
import Link from "next/link";
import { CreateLeague, EditName, SignInCard, SignOutButton } from "@/components/AccountBits";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";
import { formatIST } from "@/lib/types";
import { getLiveSeasons } from "@/lib/game";
import { getArmies, getMyArmy } from "@/lib/armies";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "You" };

type PickRow = {
  pick_id: string;
  event_id: string;
  event_title: string;
  season_name: string;
  option_label: string;
  lock_at: string;
  event_status: "open" | "settled" | "void";
  is_correct: boolean | null;
  points: number | null;
  doubled: boolean;
};
type LeagueRow = { league_id: string; name: string; invite_code: string; members: number };

export default async function MePage() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.is_anonymous) {
    const [{ data: gs }, { data: gp }, { data: gn }] = user
      ? await Promise.all([
          supabase.rpc("get_my_stats"),
          supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
          supabase.rpc("guest_name", { p_user: user.id }),
        ])
      : [{ data: null }, { data: null }, { data: null }];
    const guestPts = Number((gs as { points: number }[] | null)?.[0]?.points ?? 0);
    const guestName = (gp as { display_name?: string } | null)?.display_name?.trim() || (typeof gn === "string" ? gn : "Fan");
    return (
      <div className="space-y-6">
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          My picks
        </h1>
        {user && (
          <section className="space-y-2 rounded-[22px] bg-violet-2 p-4">
            <p className="text-sm font-bold text-marigold">You&apos;re playing as a guest</p>
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate font-display text-xl font-extrabold">{guestName}</p>
              <EditName current={guestName.startsWith("Fan #") ? "" : guestName} />
            </div>
            <p className="font-display text-3xl font-extrabold">{guestPts} pts</p>
            <ul className="space-y-1 text-sm leading-snug text-muted">
              <li>✕ Half points on every pick. Sign in and your points roughly double.</li>
              <li>✕ Saved only in this browser. Clear it or open Andaaza from another app and it&apos;s gone.</li>
              <li>✕ No result emails, and no playing from another phone.</li>
            </ul>
            <a
              href={BRAND.whatsappChannel}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block rounded-full bg-[#25D366] px-4 py-2.5 text-center text-sm font-bold text-[#0b2e17]"
            >
              Get every result on our WhatsApp channel
            </a>
          </section>
        )}
        <SignInCard
          next="/me"
          title="Sign in to see your record"
          body="Your picks, points and leagues, all in one place."
        />
      </div>
    );
  }

  await ensureProfile(supabase, user);
  const [{ data: profile }, { data: pickData }, { data: leagueData }, { data: statData }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.rpc("get_my_picks"),
    supabase.rpc("get_my_leagues"),
    supabase.rpc("get_my_stats"),
  ]);
  const st = (statData as { points: number; streak: number; best_streak: number }[] | null)?.[0];
  const { data: dayData } = await supabase.rpc("my_streak");
  const dayStreak = Number((dayData as { streak: number }[] | null)?.[0]?.streak ?? 0);

  // Frozen tier per open pick, and each show's army for this player.
  const seasons = await getLiveSeasons(supabase);
  const pickIds = ((pickData ?? []) as PickRow[]).map((p) => p.pick_id);
  const [{ data: tierData }, armies] = await Promise.all([
    pickIds.length
      ? supabase.from("picks").select("id,tier,tier_points").in("id", pickIds)
      : Promise.resolve({ data: [] as { id: string; tier: string | null; tier_points: number | null }[] }),
    Promise.all(
      seasons.map(async (ss) => {
        const [mineId, rows] = await Promise.all([getMyArmy(supabase, ss.id, user.id), getArmies(supabase, ss.id)]);
        const row = rows.find((r) => r.option_id === mineId);
        const live = rows.filter((r) => !r.evicted);
        return { season: ss, row, place: row ? live.findIndex((r) => r.option_id === row.option_id) + 1 : 0, of: live.length };
      }),
    ),
  ]);
  const tierOf = new Map(((tierData ?? []) as { id: string; tier: string | null; tier_points: number | null }[]).map((t) => [t.id, t]));
  const TIER_NAME: Record<string, string> = { leader: "Crowd pick", race: "Contender", dark: "Dark horse" };
  const picks = ((pickData ?? []) as PickRow[]).sort(
    (a, b) => a.season_name.localeCompare(b.season_name) || (a.event_status === "open" ? 0 : 1) - (b.event_status === "open" ? 0 : 1) || b.lock_at.localeCompare(a.lock_at),
  );
  const leagues = (leagueData ?? []) as LeagueRow[];
  const points = st ? Number(st.points) : picks.reduce((a, p) => a + (p.points ?? 0), 0);
  const settled = picks.filter((p) => p.event_status === "settled");
  const correct = settled.filter((p) => p.is_correct).length;

  return (
    <div className="space-y-10">
      <header className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <h1 className="min-w-0 break-words font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
            {profile?.display_name ?? "My picks"}
          </h1>
          <SignOutButton />
        </div>
        <EditName current={profile?.display_name ?? ""} />
        <div className="grid grid-cols-3 gap-2">
          {[
            { value: points, label: "points" },
            { value: `${correct}/${settled.length}`, label: "called right" },
            { value: `🔥 ${dayStreak}`, label: "day streak" },
          ].map((s) => (
            <div key={s.label} className="rounded-[18px] bg-violet-2 px-4 py-3">
              <p className="font-display text-2xl font-extrabold">{s.value}</p>
              <p className="text-xs font-semibold text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </header>

      <section className="space-y-3">
        <h2 className="font-display text-[1.6rem] font-bold tracking-[-0.02em]">Your armies</h2>
        <p className="text-sm text-muted">Your army is who you pick to win each show. Your right calls on that show also count for it.</p>
        <ul className="space-y-2">
          {armies.map(({ season: ss, row, place, of }) => (
            <li key={ss.id}>
              {row ? (
                <Link prefetch={false}
                  href={`/armies/${ss.slug}/${row.option_id}`}
                  className={`flex items-center justify-between gap-3 rounded-[18px] px-4 py-3.5 ${
                    row.evicted ? "bg-rani/20" : "bg-violet-2 hover:bg-violet-3"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block text-xs text-muted">{ss.name}</span>
                    <span className="block truncate font-display text-lg font-bold">{row.label} Army</span>
                  </span>
                  <span className="shrink-0 text-right">
                    {row.evicted ? (
                      <span className="text-sm font-bold text-[#ff7cc0]">Out. Pick a new army</span>
                    ) : (
                      <>
                        <span className="block font-display text-xl font-extrabold">#{place}</span>
                        <span className="block text-xs text-muted">
                          of {of} · {row.points} pts
                        </span>
                      </>
                    )}
                  </span>
                </Link>
              ) : (
                <Link prefetch={false}
                  href={`/play/${ss.slug}`}
                  className="flex items-center justify-between gap-3 rounded-[18px] border border-dashed border-white/20 px-4 py-3.5 hover:border-white/40"
                >
                  <span className="min-w-0">
                    <span className="block text-xs text-muted">{ss.name}</span>
                    <span className="block font-display text-lg font-bold">No army yet</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-marigold">Pick who wins ›</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-[1.6rem] font-bold tracking-[-0.02em]">Leagues</h2>
        {leagues.length > 0 && (
          <ul className="space-y-2">
            {leagues.map((l) => (
              <li key={l.league_id}>
                <Link prefetch={false}
                  href={`/l/${l.invite_code}`}
                  className="flex items-center justify-between rounded-[18px] bg-violet-2 px-4 py-3.5 hover:bg-violet-3"
                >
                  <span className="font-display text-lg font-bold">{l.name}</span>
                  <span className="text-sm text-muted">
                    {Number(l.members)} {Number(l.members) === 1 ? "player" : "players"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm leading-relaxed text-muted">
          {leagues.length === 0
            ? "Start a league for your friends or office. Your picks count in every league you join."
            : "Start another one for a different group."}
        </p>
        <CreateLeague />
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-[1.6rem] font-bold tracking-[-0.02em]">Your picks</h2>
        {picks.length === 0 ? (
          <p className="text-sm text-muted">
            No picks yet.{" "}
            <Link prefetch={false} href="/" className="font-semibold text-ink underline underline-offset-4">
              Make your first andaaza
            </Link>
            .
          </p>
        ) : (
          <ul className="space-y-2">
            {picks.map((p, i) => (
              <li key={p.pick_id}>
                {(i === 0 || picks[i - 1].season_name !== p.season_name) && picks.some((x) => x.season_name !== p.season_name) && (
                  <p className="px-1 pb-1.5 pt-2 text-xs font-extrabold tracking-wide text-marigold">{p.season_name.toUpperCase()}</p>
                )}
                <Link prefetch={false}
                  href={`/p/${p.pick_id}`}
                  className="flex items-center gap-4 rounded-[18px] bg-violet-2 px-4 py-3.5 hover:bg-violet-3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-muted">{p.event_title}</span>
                    <span className="block font-display text-lg font-bold">
                      {p.option_label}
                      {p.doubled && <span className="ml-2 text-sm text-marigold">x2</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm font-semibold">
                    {p.event_status === "settled" ? (
                      p.is_correct ? (
                        <span className="text-marigold">+{p.points ?? 0}</span>
                      ) : (
                        <span className="text-muted">{p.points && p.points < 0 ? p.points : `Missed${p.points ? ` (+${p.points})` : ""}`}</span>
                      )
                    ) : p.event_status === "void" ? (
                      <span className="text-muted">Cancelled</span>
                    ) : (
                      <span className="block leading-tight">
                        {tierOf.get(p.pick_id)?.tier_points != null && (
                          <span className="block text-marigold">
                            +{(tierOf.get(p.pick_id)!.tier_points ?? 75) * (p.doubled ? 2 : 1)} if right
                          </span>
                        )}
                        <span className="block text-xs text-muted">
                          {tierOf.get(p.pick_id)?.tier ? `${TIER_NAME[tierOf.get(p.pick_id)!.tier!] ?? ""} · ` : ""}locks {formatIST(p.lock_at)}
                        </span>
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
