import type { Metadata } from "next";
import Link from "next/link";
import { getLiveSeasons } from "@/lib/game";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leaderboard", alternates: { canonical: "/leaderboard" } };

type Row = { user_id: string; display_name: string; points: number; correct: number };

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; period?: string }>;
}) {
  const supabase = await supabaseServer();
  const { season: wanted, period } = await searchParams;
  // "This week" counts points earned since Monday (IST), so newcomers can top a board right away.
  const week = period === "week";
  const seasons = await getLiveSeasons(supabase);
  if (!seasons.length) return <p className="text-muted">No season is live right now.</p>;
  // Default is everything added up; ?season=<slug> narrows it to one show.
  const season = seasons.find((s) => s.slug === wanted) ?? null;

  const [{ data }, { data: auth }] = await Promise.all([
    supabase.rpc(week ? "get_leaderboard_week" : "get_leaderboard", { p_season: season?.id ?? null }),
    supabase.auth.getUser(),
  ]);
  const rows = (data ?? []) as Row[];
  const me = auth.user?.id;
  await ensureProfile(supabase, auth.user);

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-semibold text-muted">
          {season ? season.name : "All shows"} · {week ? "this week" : "all season"}
        </p>
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          Sabse sahi andaaza
        </h1>
        <p className="max-w-[36ch] leading-snug text-muted">
          50 points for every correct call, plus up to 50 more when few fans saw it coming.
          {season ? "" : " Every show adds up here."}
        </p>
        {auth.user && !auth.user.is_anonymous && (
          <Link href="/me" className="inline-block text-sm font-semibold text-muted underline underline-offset-4 hover:text-ink">
            Change the name you show up as
          </Link>
        )}
      </header>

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
            <Link
              key={p.key}
              href={href}
              aria-current={p.on ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-bold ${
                p.on ? "bg-marigold text-violet" : "border border-white/20 text-ink hover:border-white/50"
              }`}
            >
              {p.name}
            </Link>
          );
        })}
      </nav>

      {seasons.length > 1 && (
        <nav className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" aria-label="Shows">
          {[{ key: "all", name: "Overall", href: week ? "/leaderboard?period=week" : "/leaderboard", on: !season },
            ...seasons.map((s) => ({
              key: s.id,
              name: s.name,
              href: `/leaderboard?season=${s.slug}${week ? "&period=week" : ""}`,
              on: s.id === season?.id,
            }))].map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={t.on ? "page" : undefined}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
                t.on ? "bg-ink text-violet" : "bg-violet-2 text-ink hover:bg-violet-3"
              }`}
            >
              {t.name}
            </Link>
          ))}
        </nav>
      )}

      {rows.length === 0 ? (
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
                  isMe ? "bg-rani text-white" : top ? "bg-marigold text-violet" : "bg-violet-2"
                }`}
              >
                <span className="w-7 text-right font-display text-xl font-extrabold opacity-80">
                  {i + 1}
                </span>
                <span className="flex-1 truncate font-display text-lg font-bold">
                  {r.display_name}
                  {isMe && <span className="ml-2 text-sm font-semibold opacity-80">you</span>}
                </span>
                <span className="text-right leading-tight">
                  <span className="block font-display text-xl font-extrabold">{Number(r.points)}</span>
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
