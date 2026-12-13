import type React from "react";
import type { Metadata } from "next";
import HomeShows, { type HomeShow } from "@/components/HomeShows";
import { BRAND } from "@/lib/brand";
import { getEvents, getLiveSeasons } from "@/lib/game";
import { getCrowd, publicClient } from "@/lib/seo";
import { factsFor } from "@/lib/show-facts";
import { formatIST, isLocked, type GameEvent, type Season } from "@/lib/types";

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
    when: "Saturday, 6 pm",
    text: "You pick who goes home",
    chip: (
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="rounded-[10px] bg-[#7b3ff2] px-2.5 py-1 text-xs font-extrabold text-white">Gullu ✓</span>
        <span className="text-[10.5px] text-muted">18% agree</span>
      </span>
    ),
  },
  {
    when: "Saturday, 9 pm",
    text: "Picks lock before the episode. No changing after leaks",
    chip: <span className="shrink-0 rounded-[10px] bg-ink px-2.5 py-1 font-display text-[13px] font-extrabold text-violet">Locked</span>,
  },
  {
    when: "Sunday night",
    text: "Gullu is out. Sahi nikla.",
    hot: true,
    chip: (
      <span className="shrink-0 -rotate-6 rounded-[10px] border-[3px] border-marigold px-2.5 py-0.5 font-display text-lg font-extrabold text-marigold">
        +91
      </span>
    ),
  },
  {
    when: "Monday",
    text: "You jump up the leaderboard and share your proof card",
    chip: (
      <span className="shrink-0 font-display text-[15px] font-extrabold">
        <span className="text-[13px] text-muted line-through">#14</span> #6
      </span>
    ),
  },
];

const PERKS = [
  { emoji: "🏆", title: "Leaderboard", sub: "Weekly and all season" },
  { emoji: "🔥", title: "Streaks", sub: "Keep calling it right" },
  { emoji: "🎖️", title: "Badges", sub: "Underdog calls, finale wins" },
  { emoji: "🚩", title: "Fan armies", sub: "Back your favourite" },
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

  const shows: HomeShow[] = cards.map(({ season, open, finale, leader, fans }) => {
    const facts = factsFor(season.slug);
    const badge = finale
      ? `Finale ${dayMonth(finale)}`
      : facts?.airs
        ? facts.airs.replace(/^every /, "").replace(/ on .*$/, "")
        : null;
    const summary =
      (open.length > 0 ? `Next pick locks ${formatIST(open[0]!.lock_at)}.` : "Next picks go up before the next episode.") +
      (leader ? ` ${leader.label} leads the fan army.` : fans > 0 ? ` ${fans} fans in.` : "");
    return {
      slug: season.slug,
      name: season.name,
      badge,
      summary,
      picks: open.map((e) => ({ title: e.title, locks: formatIST(e.lock_at) })),
    };
  });

  const { data: weekly } = await supabase.rpc("weekly_players");
  const playing = typeof weekly === "number" ? weekly : 0;

  return (
    <div className="space-y-5">
      <header className="space-y-2.5 pt-1">
        {playing >= 50 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-marigold/15 px-2.5 py-1 text-xs font-extrabold text-marigold">
            <span className="h-[7px] w-[7px] rounded-full bg-marigold" />
            {playing} fans playing this week
          </span>
        )}
        <h1 className="font-display text-[2.55rem] font-extrabold leading-[0.92] tracking-[-0.05em]">
          Think you know the show better than everyone? Prove it.
        </h1>
        <p className="max-w-[36ch] leading-snug text-muted">Episode se pehle bata kya hoga. Get it right and climb past other fans.</p>
      </header>

      <section aria-label="How a week goes" className="rounded-[24px] bg-violet-2 px-4 pb-1 pt-4">
        <h2 className="mb-3 font-display text-[1.05rem] font-bold">How a week goes</h2>
        <ol>
          {JOURNEY.map((j, i) => (
            <li key={j.when} className="relative flex gap-3 pb-3.5">
              {i < JOURNEY.length - 1 && <span aria-hidden className="absolute bottom-0 left-[13px] top-[30px] w-0.5 bg-violet-3" />}
              <span
                className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-[13px] font-extrabold ${
                  j.hot ? "bg-rani text-white" : "bg-ink text-violet"
                }`}
              >
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
                <span className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-extrabold text-marigold">{j.when}</span>
                  <span className="text-[0.92rem] font-bold leading-snug">{j.text}</span>
                </span>
                {j.chip}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="What you get" className="grid grid-cols-2 gap-2.5">
        {PERKS.map((p) => (
          <div key={p.title} className="rounded-[18px] bg-violet-2 p-3.5">
            <span aria-hidden className="block text-xl leading-none">
              {p.emoji}
            </span>
            <strong className="mt-2 block font-display text-[1.05rem] leading-tight">{p.title}</strong>
            <span className="text-[13px] leading-snug text-muted">{p.sub}</span>
          </div>
        ))}
      </section>

      <HomeShows shows={shows} />
    </div>
  );
}
