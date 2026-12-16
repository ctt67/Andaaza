import type { Metadata } from "next";
import Link from "next/link";
import { getLiveSeasons } from "@/lib/game";
import {
  getArmies,
  getArmyFans,
  type ArmyFan,
  type ArmyRow,
} from "@/lib/armies";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Leaderboard",
  alternates: { canonical: "/leaderboard" },
};

type Row = {
  user_id: string;
  display_name: string;
  points: number;
  correct: number;
  is_guest?: boolean;
};

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; period?: string; view?: string }>;
}) {
  const supabase = await supabaseServer();
  const { season: wanted, period, view } = await searchParams;
  const armiesView = view === "armies";
  // "This week" counts points earned since Monday (IST), so newcomers can top a board right away.
  const week = period === "week";
  const seasons = await getLiveSeasons(supabase);
  if (!seasons.length)
    return <p className="text-muted">No season is live right now.</p>;
  // Default is everything added up; ?season=<slug> narrows it to one show.
  const season = seasons.find((s) => s.slug === wanted) ?? null;

  const [{ data }, { data: auth }] = await Promise.all([
    supabase.rpc(week ? "get_leaderboard_week" : "get_leaderboard", {
      p_season: season?.id ?? null,
    }),
    supabase.auth.getUser(),
  ]);
  const rows = (data ?? []) as Row[];

  // Armies view: every live show (or the chosen one), each army with its top fans.
  const armyShows: {
    season: (typeof seasons)[number];
    armies: (ArmyRow & { fansList: ArmyFan[] })[];
  }[] = armiesView
    ? await Promise.all(
        (season ? [season] : seasons).map(async (ss) => {
          const armies = await getArmies(supabase, ss.id);
          const withFans = await Promise.all(
            armies.map(async (a) => ({
              ...a,
              fansList:
                a.fans > 0
                  ? await getArmyFans(supabase, ss.id, a.option_id)
                  : [],
            })),
          );
          return { season: ss, armies: withFans };
        }),
      )
    : [];
  const me = auth.user?.id;
  // Guests see the top 3 armies per show; the rest unlock with a saved account.
  const guest = !auth.user || !!auth.user.is_anonymous;
  await ensureProfile(supabase, auth.user);

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-semibold text-muted">
          {season ? season.name : "All shows"} ·{" "}
          {week ? "this week" : "all season"}
        </p>
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          Top fans
        </h1>
        <p className="max-w-[36ch] leading-snug text-muted">
          Right calls score 50, 75 or 100: the fewer fans who picked it, the
          more you get. Plus 5 for every pick, right or wrong. Guests get half.
          {season ? "" : " Every show adds up here."}
        </p>
        {auth.user && (
          <Link prefetch={false}
            href="/me"
            className="inline-block text-sm font-semibold text-muted underline underline-offset-4 hover:text-ink"
          >
            Change the name you show up as
          </Link>
        )}
      </header>

      <nav
        className="flex gap-1 rounded-2xl bg-violet-2 p-1"
        aria-label="Leaderboard type"
      >
        {[
          { key: "players", name: "Players", on: !armiesView },
          { key: "armies", name: "Fan armies", on: armiesView },
        ].map((t) => {
          const q = new URLSearchParams();
          if (season) q.set("season", season.slug);
          if (week && t.key === "players") q.set("period", "week");
          if (t.key === "armies") q.set("view", "armies");
          return (
            <Link prefetch={false}
              key={t.key}
              href={`/leaderboard${q.toString() ? `?${q}` : ""}`}
              aria-current={t.on ? "page" : undefined}
              className={`flex-1 rounded-xl py-2.5 text-center text-sm font-extrabold ${t.on ? "bg-ink text-violet" : "text-muted"}`}
            >
              {t.name}
            </Link>
          );
        })}
      </nav>

      {!armiesView && (
        <nav className="flex gap-2" aria-label="Period">
          {[
            { key: "all", name: "All season", on: !week },
            { key: "week", name: "This week", on: week },
          ].map((p) => {
            const q = new URLSearchParams();
            if (season) q.set("season", season.slug);
            if (p.key === "week") q.set("period", "week");
            const href = `/leaderboard${q.toString() ? `?${q}` : ""}`;
            return (
              <Link prefetch={false}
                key={p.key}
                href={href}
                aria-current={p.on ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-sm font-bold ${
                  p.on
                    ? "bg-marigold text-violet"
                    : "border border-white/20 text-ink hover:border-white/50"
                }`}
              >
                {p.name}
              </Link>
            );
          })}
        </nav>
      )}

      {seasons.length > 1 && (
        <nav
          className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]"
          aria-label="Shows"
        >
          {[
            {
              key: "all",
              name: armiesView ? "All shows" : "Overall",
              href: armiesView
                ? "/leaderboard?view=armies"
                : week
                  ? "/leaderboard?period=week"
                  : "/leaderboard",
              on: !season,
            },
            ...seasons.map((s) => ({
              key: s.id,
              name: s.name,
              href: `/leaderboard?season=${s.slug}${armiesView ? "&view=armies" : week ? "&period=week" : ""}`,
              on: s.id === season?.id,
            })),
          ].map((t) => (
            <Link prefetch={false}
              key={t.key}
              href={t.href}
              aria-current={t.on ? "page" : undefined}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
                t.on
                  ? "bg-ink text-violet"
                  : "bg-violet-2 text-ink hover:bg-violet-3"
              }`}
            >
              {t.name}
            </Link>
          ))}
        </nav>
      )}

      {armiesView ? (
        <div className="space-y-3">
          <p className="text-sm leading-snug text-muted">
            Your army is who you pick to win the show. When you call any
            question right, your points also go to your army.
          </p>
          {armyShows.map(({ season: ss, armies }, si) => {
            const live = armies.filter((a) => !a.evicted);
            const leader = live[0];
            return (
              <details
                key={ss.id}
                open={si === 0 || armyShows.length === 1}
                className="group rounded-[20px] bg-violet-2"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">
                    <span className="block font-display text-lg font-extrabold leading-tight">
                      {ss.name}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {leader && leader.points > 0
                        ? `${leader.label} Army leads with ${leader.points} pts`
                        : "No army has scored yet"}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="text-lg text-muted transition-transform group-open:rotate-90"
                  >
                    ›
                  </span>
                </summary>
                <ol className="space-y-1.5 px-2 pb-2">
                  {(guest ? live.slice(0, 3) : live).map((a, i) => (
                    <li key={a.option_id}>
                      <details className="group/army rounded-2xl bg-violet-3/60">
                        <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
                          <span className="w-5 font-display font-extrabold text-muted">
                            {i + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-display font-extrabold">
                            {a.label} Army
                          </span>
                          <span className="font-display font-extrabold">
                            {a.points} pts
                          </span>
                          <span
                            aria-hidden
                            className="text-muted transition-transform group-open/army:rotate-90"
                          >
                            ›
                          </span>
                        </summary>
                        <div className="space-y-1 px-3 pb-3">
                          <p className="text-xs text-muted">
                            {a.week_points} pts this week
                          </p>
                          {a.fansList.length === 0 ? (
                            <p className="text-sm text-muted">No fans yet.</p>
                          ) : (
                            a.fansList.map((f) => (
                              <div
                                key={f.user_id}
                                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${f.user_id === me ? "bg-rani/20" : ""}`}
                              >
                                <span className="w-5 text-muted">{f.rnk}</span>
                                <span className="min-w-0 flex-1 truncate font-semibold">
                                  {f.user_id === me ? "You" : f.display_name}
                                  {f.is_guest && (
                                    <span className="ml-1.5 text-[11px] font-semibold opacity-70">
                                      guest
                                    </span>
                                  )}
                                </span>
                                <span className="font-display font-extrabold">
                                  {f.points}
                                </span>
                              </div>
                            ))
                          )}
                          <Link prefetch={false}
                            href={`/armies/${ss.slug}/${a.option_id}`}
                            className="inline-block pt-1 text-xs font-bold text-marigold underline underline-offset-4"
                          >
                            Open {a.label} Army
                          </Link>
                        </div>
                      </details>
                    </li>
                  ))}
                  {guest && live.length > 3 && (
                    <li>
                      <Link prefetch={false}
                        href={`/armies/${ss.slug}`}
                        className="block rounded-2xl bg-marigold px-3 py-2.5 text-sm font-extrabold text-violet"
                      >
                        {live.length - 3} more armies. Save your spot to see
                        them ›
                      </Link>
                    </li>
                  )}
                  {armies
                    .filter((a) => a.evicted)
                    .map((a) => (
                      <li
                        key={a.option_id}
                        className="flex items-center justify-between px-3 py-2 text-sm text-muted"
                      >
                        <span className="line-through decoration-2">
                          {a.label} Army
                        </span>
                        <span>Out, frozen</span>
                      </li>
                    ))}
                </ol>
              </details>
            );
          })}
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-3xl bg-violet-2 p-8 text-center text-muted">
          {week
            ? "No points scored this week yet. The next result puts someone on top."
            : "No results yet. Scores show up here once the first result is in."}
        </p>
      ) : (
        <ol className="space-y-2">
          {rows.map((r, i) => {
            const isMe = r.user_id === me;
            const top = i === 0;
            return (
              <li
                key={r.user_id}
                className={`flex items-center gap-4 rounded-[18px] px-4 py-3.5 ${
                  isMe
                    ? "bg-rani text-white"
                    : top
                      ? "bg-marigold text-violet"
                      : "bg-violet-2"
                }`}
              >
                <span className="w-7 text-right font-display text-xl font-extrabold opacity-80">
                  {i + 1}
                </span>
                <span className="flex-1 truncate font-display text-lg font-bold">
                  {r.display_name}
                  {isMe && (
                    <span className="ml-2 text-sm font-semibold opacity-80">
                      you
                    </span>
                  )}
                  {!isMe && r.is_guest && (
                    <span className="ml-1.5 text-[11px] font-semibold opacity-70">
                      guest
                    </span>
                  )}
                </span>
                <span className="text-right leading-tight">
                  <span className="block font-display text-xl font-extrabold">
                    {Number(r.points)}
                  </span>
                  <span className="block text-[11px] font-semibold opacity-75">
                    {Number(r.correct)} correct
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
