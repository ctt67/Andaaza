import { cache } from "react";
import { getEvents, getSeasonBySlug } from "@/lib/game";
import { getCrowd, pct, publicClient, slugify, type Crowd } from "@/lib/seo";
import { isLocked, type GameEvent, type Season } from "@/lib/types";

export type Contestant = {
  name: string;
  slug: string;
  inHouse: boolean;
  backers: number; // signed-in fans picking them to win
  backersPct: number;
  rank: number | null; // fan army rank among those still in
  evictedIn?: GameEvent; // a settled eviction they went out in
};

export type SeasonData = {
  season: Season;
  events: GameEvent[];
  crowd: Crowd;
  winnerEvent?: GameEvent;
  evictionEvent?: GameEvent; // this week's: open first, else the latest
  contestants: Contestant[];
  armyTotal: number;
};

const isYesNo = (e: GameEvent) =>
  e.kind === "yesno" || e.options.every((o) => ["haan", "nahi", "yes", "no"].includes(o.label.toLowerCase()));

export function total(crowd: Crowd, eventId: string): number {
  return Object.values(crowd[eventId] ?? {}).reduce((t, n) => t + n, 0);
}

// Everything a season's public pages need, built once per request from the live data.
export const loadSeason = cache(async (slug: string): Promise<SeasonData | null> => {
  const supabase = publicClient();
  const season = await getSeasonBySlug(supabase, slug);
  if (!season) return null;
  const events = await getEvents(supabase, season.id);
  const crowd = await getCrowd(
    supabase,
    events.map((e) => e.id),
  );

  const byLock = [...events].sort((a, b) => a.lock_at.localeCompare(b.lock_at));
  const winnerEvent = [...byLock].reverse().find((e) => e.kind === "winner");
  const evictions = byLock.filter((e) => e.kind === "eviction" && e.status !== "void");
  const evictionEvent = evictions.find((e) => !isLocked(e)) ?? evictions[evictions.length - 1];

  // Housemates: anyone named in a non yes/no question. "In the house" = an option on the winner pick.
  const names = new Map<string, string>();
  // Only questions whose options are people in the house (not teams, gangs or Haan/Nahi).
  const PEOPLE = new Set(["winner", "runner_up", "eviction", "ticket_to_finale", "captain"]);
  for (const e of byLock) if (PEOPLE.has(e.kind) && !isYesNo(e)) for (const o of e.options) names.set(slugify(o.label), o.label);
  const inHouse = new Set((winnerEvent?.options ?? []).map((o) => slugify(o.label)));
  const counts = winnerEvent ? (crowd[winnerEvent.id] ?? {}) : {};
  const armyTotal = winnerEvent ? total(crowd, winnerEvent.id) : 0;

  // Roadies vote-outs name Roadies, but the contestant pages are written for Bigg Boss housemates, so skip them.
  if (/roadies/i.test(season.name)) names.clear();
  const contestants: Contestant[] = [...names.entries()].map(([s, name]) => {
    const opt = winnerEvent?.options.find((o) => slugify(o.label) === s);
    const backers = opt ? (counts[opt.id] ?? 0) : 0;
    const evictedIn = evictions.find(
      (e) => e.status === "settled" && e.options.some((o) => slugify(o.label) === s && e.winners.includes(o.id)),
    );
    return { name, slug: s, inHouse: inHouse.size ? inHouse.has(s) && !evictedIn : !evictedIn, backers, backersPct: pct(backers, armyTotal), rank: null, evictedIn };
  });
  const ranked = contestants.filter((c) => c.inHouse).sort((a, b) => b.backers - a.backers || a.name.localeCompare(b.name));
  ranked.forEach((c, i) => (c.rank = i + 1));
  contestants.sort((a, b) => Number(b.inHouse) - Number(a.inHouse) || (a.rank ?? 99) - (b.rank ?? 99) || a.name.localeCompare(b.name));

  return { season, events, crowd, winnerEvent, evictionEvent, contestants, armyTotal };
});

export function istDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long" });
}

export function updatedIST(): string {
  return new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
