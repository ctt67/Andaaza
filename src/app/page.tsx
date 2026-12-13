import type { Metadata } from "next";
import HomeShows, { type HomeQuestion, type HomeShow } from "@/components/HomeShows";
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

  // The one question a first-time visitor answers right here: the lead show's next scored pick.
  const lead = cards[0];
  const pool = (lead?.open ?? []).filter((e) => e.kind !== "poll" && e.options.length >= 2 && e.options.length <= 8);
  const q = pool.find((e) => e.options.length >= 4) ?? pool[0];
  const question: HomeQuestion | null =
    lead && q
      ? (() => {
          const counts = crowd[q.id] ?? {};
          const total = Object.values(counts).reduce((t, n) => t + n, 0);
          return {
            slug: lead.season.slug,
            show: lead.season.name,
            eventId: q.id,
            title: q.title,
            locks: formatIST(q.lock_at),
            options: q.options.map((o) => ({
              id: o.id,
              label: o.label,
              pays: 50 + Math.round(50 * (1 - (total > 0 ? (counts[o.id] ?? 0) / total : 0))),
            })),
          };
        })()
      : null;

  return (
    <div className="space-y-5">
      <header className="space-y-2 pt-2">
        <h1 className="font-display text-[2.3rem] font-extrabold leading-[0.9] tracking-[-0.045em]">Call it before it airs.</h1>
        <p className="max-w-[36ch] text-[0.95rem] leading-snug text-muted">Guess what happens on your show. Get points when you&apos;re right. Free, no betting.</p>
      </header>

      <HomeShows shows={shows} question={question} />
    </div>
  );
}
