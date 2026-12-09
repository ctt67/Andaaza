import type { Metadata } from "next";
import { getLiveSeason } from "@/lib/game";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leaderboard" };

type Row = { user_id: string; display_name: string; points: number; correct: number };

export default async function LeaderboardPage() {
  const supabase = await supabaseServer();
  const season = await getLiveSeason(supabase);
  if (!season) return <p className="text-white/70">No season is live right now.</p>;

  const [{ data }, { data: auth }] = await Promise.all([
    supabase.rpc("get_leaderboard", { p_season: season.id }),
    supabase.auth.getUser(),
  ]);
  const rows = (data ?? []) as Row[];
  const me = auth.user?.id;
  await ensureProfile(supabase, auth.user);

  return (
    <div className="space-y-4">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent-2)]">
          {season.name}
        </p>
        <h1 className="text-3xl font-black">Leaderboard</h1>
        <p className="text-sm text-white/70">
          50 points for every correct call, plus up to 50 more when few fans saw it coming.
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="rounded-2xl bg-white/5 p-6 text-center text-white/70">
          No results yet. Scores appear once the first result is in.
        </p>
      ) : (
        <ol className="divide-y divide-white/10 rounded-2xl bg-white/5">
          {rows.map((r, i) => (
            <li
              key={r.user_id}
              className={`flex items-center gap-3 px-4 py-3 ${r.user_id === me ? "bg-[var(--accent)]/20" : ""}`}
            >
              <span className="w-6 text-right font-bold text-white/60">{i + 1}</span>
              <span className="flex-1 font-semibold">{r.display_name}</span>
              <span className="text-xs text-white/60">{Number(r.correct)} correct</span>
              <span className="w-16 text-right font-black">{Number(r.points)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
