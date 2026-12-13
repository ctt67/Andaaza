import { langFor } from "@/lib/copy";
import type React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import HomeShows, { type HomeShow } from "@/components/HomeShows";
import DleTeaser from "@/components/DleTeaser";
import ComingNext from "@/components/ComingNext";
import { BRAND } from "@/lib/brand";
import { getEvents, getLiveSeasons } from "@/lib/game";
import { getCrowd, publicClient } from "@/lib/seo";
import { isLocked, type GameEvent, type Season } from "@/lib/types";

// The front door: what Andaaza is, then one card per live show. Picks happen on /play/<show>.
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const seasons = await getLiveSeasons(publicClient());
  const name = seasons[0]?.name;
  if (!name) return {};
  const title = `${name} Predictions: Who Will Win, Who Gets Evicted | ${BRAND.name}`;
  const others = seasons.slice(1).map((s) => s.name);
  const description = `Free ${name} prediction game. Call the eviction and the winner before it airs and see who fans back.${
    others.length ? ` Also ${others.join(", ")}.` : ""
  } No money, no betting.`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/" },
    openGraph: { title, description },
    twitter: { title, description },
  };
}

type Card = {
  season: Season;
  open: GameEvent[];
  nextLock?: string;
  finale?: string;
  leader?: { label: string; n: number };
  fans: number;
};

function dayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
}

const JOURNEY: { when: string; text: string; chip: React.ReactNode; hot?: boolean }[] = [
  {
    when: "Before the episode",
    text: "Lagao apna andaaza on who goes, who wins",
    chip: <span className="shrink-0 rounded-[10px] bg-[#7b3ff2] px-2.5 py-1 text-xs font-extrabold text-white">Your pick ✓</span>,
  },
  {
    when: "Lock time",
    text: "Picks lock before the episode. No changing after leaks",
    chip: <span className="shrink-0 rounded-[10px] bg-ink px-2.5 py-1 font-display text-[13px] font-extrabold text-violet">Locked</span>,
  },
  {
    when: "Result night",
    text: "Andaaza sahi nikla? Points for you",
    hot: true,
    chip: (
      <span className="shrink-0 -rotate-6 rounded-[10px] border-[3px] border-marigold px-2.5 py-0.5 font-display text-lg font-extrabold text-marigold">
        +100
      </span>
    ),
  },
  {
    when: "Every week",
    text: "Climb the leaderboard and push your favourite's army up",
    chip: <span className="shrink-0 rounded-[10px] bg-marigold px-2.5 py-1 font-display text-[13px] font-extrabold text-violet">#6</span>,
  },
];

export default async function Home() {
  const supabase = publicClient();
  const seasons = await getLiveSeasons(supabase);

  if (!seasons.length) {
    return (
      <div className="space-y-4 pt-6">
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">Agla game jaldi.</h1>
        <p className="max-w-[34ch] leading-snug text-muted">No show is live right now. Picks open as soon as the next one starts.</p>
      </div>
    );
  }

  const events = await getEvents(supabase, seasons.map((s) => s.id));
  const crowd = await getCrowd(
    supabase,
    events.map((e) => e.id),
  );

  const cards: Card[] = seasons.map((season) => {
    const mine = events.filter((e) => e.season_id === season.id);
    const open = mine.filter((e) => !isLocked(e)).sort((a, b) => a.lock_at.localeCompare(b.lock_at));
    const winner = mine.find((e) => e.kind === "winner" && !isLocked(e));
    const counts = winner ? (crowd[winner.id] ?? {}) : {};
    const top = winner?.options
      .map((o) => ({ label: o.label, n: counts[o.id] ?? 0 }))
      .sort((a, b) => b.n - a.n)[0];
    const fans = Math.max(0, ...mine.map((e) => Object.values(crowd[e.id] ?? {}).reduce((t, n) => t + n, 0)));
    return {
      season,
      open,
      nextLock: open[0]?.lock_at,
      finale: winner?.lock_at,
      leader: top && top.n > 0 ? top : undefined,
      fans,
    };
  });

  const { data: sp } = await supabase.rpc("season_players_week");
  const playersBySeason = new Map(((sp ?? []) as { season_id: string; players: number }[]).map((r) => [r.season_id, Number(r.players)]));
  const now = Date.now();
  const DAY = 86_400_000;
  const weekday = (iso: string) =>
    new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" });
  const maxFans = Math.max(0, ...cards.map((c) => playersBySeason.get(c.season.id) ?? 0));
  // Busiest shows first; among small ones, Hindi shows (most of the traffic) before Telugu and Tamil.
  const busy = (id: string) => playersBySeason.get(id) ?? 0;
  cards.sort(
    (a, b) =>
      (busy(b.season.id) >= 20 ? busy(b.season.id) : 0) - (busy(a.season.id) >= 20 ? busy(a.season.id) : 0) ||
      Number(langFor(b.season) === "hi") - Number(langFor(a.season) === "hi") ||
      busy(b.season.id) - busy(a.season.id),
  );
  const shows: HomeShow[] = cards.map(({ season, open, nextLock, finale }) => {
    const fans = playersBySeason.get(season.id) ?? 0;
    const finaleSoon = !!finale && new Date(finale).getTime() - now < 8 * DAY;
    const ribbon = finaleSoon ? "FINALE WEEK" : nextLock ? `NEW EP ${weekday(nextLock).toUpperCase()}` : "LIVE";
    const meta: HomeShow["meta"] =
      fans >= 20
        ? { kind: "playing", n: fans }
        : finale
          ? { kind: "text", icon: "⏳", text: finaleSoon ? `Finale this ${weekday(finale)}` : `Finale ${dayMonth(finale)}` }
          : nextLock
            ? { kind: "text", icon: "🎬", text: `Next ep ${weekday(nextLock)}` }
            : { kind: "text", icon: "🎬", text: "New picks soon" };
    return {
      slug: season.slug,
      name: season.name,
      ribbon,
      hot: fans >= 20 && fans === maxFans,
      meta,
      eventIds: open.filter((e) => e.kind !== "poll").map((e) => e.id),
    };
  });

  const { data: weekly } = await supabase.rpc("weekly_players");
  const playing = typeof weekly === "number" ? weekly : 0;

  return (
    <div className="space-y-4">
      <header className="space-y-2 pt-0">
        {playing >= 50 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-marigold/15 px-2.5 py-1 text-xs font-extrabold text-marigold">
            <span className="h-[7px] w-[7px] rounded-full bg-marigold" />
            {playing} fans playing this week
          </span>
        )}
        <h1 className="font-display text-[2.05rem] font-extrabold leading-[0.95] tracking-[-0.045em]">
          Think you know the show better than everyone? Prove it.
        </h1>
        <p className="max-w-[40ch] text-sm leading-snug text-muted">Episode se pehle bata kya hoga. Get it right and climb past other fans. Free, no money, no betting.</p>
      </header>


      <HomeShows shows={shows} />

      <DleTeaser from="home" />

      <ComingNext />

      <section aria-label="How it works" className="rounded-[24px] bg-violet-2 px-3 pt-3">
        <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
          <h2 className="font-display text-[1.05rem] font-bold">How it works</h2>
          <Link href="/how-to-play" className="text-xs font-bold text-marigold underline-offset-4 hover:underline">
            How to play ›
          </Link>
        </div>
        <ol className="grid grid-cols-2 gap-2 pb-3">
          {JOURNEY.map((j, i) => (
            <li key={j.when} className="flex flex-col gap-1.5 rounded-[16px] bg-violet-3/60 p-2.5">
              <span className="flex items-center justify-between gap-2">
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full font-display text-xs font-extrabold ${
                    j.hot ? "bg-rani text-white" : "bg-ink text-violet"
                  }`}
                >
                  {i + 1}
                </span>
                <span className="origin-right scale-[0.85]">{j.chip}</span>
              </span>
              <span className="text-[10.5px] font-extrabold text-marigold">{j.when}</span>
              <span className="text-[12.5px] font-bold leading-snug">{j.text}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
