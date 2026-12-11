import type { Metadata } from "next";
import Link from "next/link";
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

  const [lead, ...rest] = cards;

  return (
    <div className="space-y-10">
      <header className="space-y-4 pt-3">
        <h1 className="font-display text-[3.3rem] font-extrabold leading-[0.88] tracking-[-0.045em]">
          Call it before it airs.
        </h1>
        <p className="max-w-[36ch] text-[1.05rem] leading-snug text-muted">
          Predict evictions, tasks and winners on your favourite reality shows. Picks lock before the episode, so
          nobody changes their answer after the leaks.
        </p>
      </header>

      <section aria-label="Live shows" className="space-y-3">
        <ShowCard card={lead} lead />
        {rest.map((c) => (
          <ShowCard key={c.season.id} card={c} />
        ))}
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">How it works</h2>
        <ol className="space-y-3">
          {[
            ["Pick", "Choose who goes, who wins the task, who lifts the trophy."],
            ["It locks", "Picks close before the episode airs. Leaks can't help anyone."],
            ["Get the credit", "Right when most fans were wrong? Bigger points, a spot on the leaderboard and a proof card to share."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-4">
              <span className="font-display text-2xl font-extrabold leading-none text-marigold">{i + 1}</span>
              <span className="leading-snug">
                <strong className="block font-display text-lg">{t}</strong>
                <span className="text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted">
          Free to play. No money, no prizes, no betting. Not the official vote of any show.{" "}
          <Link href="/leaderboard" className="font-semibold text-ink underline underline-offset-4">
            See the leaderboard
          </Link>
        </p>
      </section>
    </div>
  );
}

function ShowCard({ card, lead = false }: { card: Card; lead?: boolean }) {
  const { season, open, nextLock, finale, leader, fans } = card;
  const facts = factsFor(season.slug);
  const badge = finale ? `Finale ${dayMonth(finale)}` : facts?.airs ? facts.airs.replace(/^every /, "").replace(/ on .*$/, "") : null;

  return (
    <Link
      href={`/play/${season.slug}`}
      className={`block space-y-3 rounded-[26px] p-5 transition-transform active:scale-[0.99] ${
        lead ? "bg-rani text-white" : "bg-violet-2 hover:bg-violet-3"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          className={`font-display font-extrabold leading-[0.92] tracking-[-0.035em] ${
            lead ? "text-[2.5rem]" : "text-[1.85rem]"
          }`}
        >
          {season.name}
        </h2>
        {badge && (
          <span
            className={`mt-1 shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
              lead ? "bg-marigold text-violet" : "bg-violet text-marigold"
            }`}
          >
            {badge}
          </span>
        )}
      </div>

      <p className={`text-sm leading-snug ${lead ? "text-white/85" : "text-muted"}`}>
        {open.length > 0
          ? `${open.length} ${open.length === 1 ? "pick" : "picks"} open. Next locks ${formatIST(nextLock!)}.`
          : "Next picks go up before the next episode."}
        {leader ? ` ${leader.label} leads the fan army.` : fans > 0 ? ` ${fans} fans in.` : ""}
      </p>

      <span
        className={`inline-flex rounded-full px-5 py-2.5 font-display text-base font-extrabold ${
          lead ? "bg-white text-rani" : "bg-ink text-violet"
        }`}
      >
        Make your picks
      </span>
    </Link>
  );
}
