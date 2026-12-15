import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import type { GameEvent } from "@/lib/types";

// A cookie-free client for public pages, so they can be cached and served fast to search engines.
export function publicClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

const KIND_SLUG: Record<string, string> = {
  eviction: "eviction-prediction",
  winner: "winner-prediction",
  runner_up: "runner-up-prediction",
  ticket_to_finale: "ticket-to-finale-prediction",
  captain: "captain-prediction",
};

// Readable URL for a question, ending in a short id so it stays unique: /bigg-boss-20/eviction-prediction-3f2a9c1d
export function eventSlug(e: Pick<GameEvent, "id" | "kind" | "title">): string {
  const base = KIND_SLUG[e.kind] ?? (slugify(e.title) || "prediction");
  return `${base}-${e.id.slice(0, 8)}`;
}

export function findEventBySlug<T extends Pick<GameEvent, "id">>(events: T[], slug: string): T | undefined {
  const short = slug.slice(-8);
  return events.find((e) => e.id.startsWith(short));
}

// The English phrasing people actually search for, keeping our Hinglish title on the page.
export function seoTitle(e: Pick<GameEvent, "kind" | "title" | "lock_at">, seasonName: string): string {
  const week = new Date(e.lock_at).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  });
  switch (e.kind) {
    case "winner":
      return `${seasonName} Winner Prediction: Who Will Win?`;
    case "runner_up":
      return `${seasonName} Runner-up Prediction`;
    case "eviction":
      if (/roadies/i.test(seasonName)) return `${seasonName} Vote Out Prediction: Who Goes Out? (${week})`;
      return `${seasonName} Eviction Prediction: Who Will Be Evicted? (${week})`;
    case "ticket_to_finale":
      return `${seasonName} Ticket to Finale Prediction`;
    case "gang_winner":
      return `${seasonName} Winner Prediction: Whose Gang Wins?`;
    case "vote_out":
      return `${seasonName} Vote Out Prediction (${week})`;
    case "task":
      return /roadies/i.test(seasonName)
        ? `${seasonName} Task Prediction (${week}): OGs or NewGs?`
        : `${seasonName} Task Prediction (${week})`;
    case "captain":
      return `${seasonName} Captain Prediction (${week})`;
    default:
      return `${seasonName}: ${e.title}`;
  }
}

export type Crowd = Record<string, Record<string, number>>;

export async function getCrowd(supabase: SupabaseClient, eventIds: string[]): Promise<Crowd> {
  if (!eventIds.length) return {};
  const { data } = await supabase.rpc("get_crowd", { p_event_ids: eventIds });
  const map: Crowd = {};
  for (const r of (data ?? []) as { event_id: string; option_id: string; picks: number }[]) {
    (map[r.event_id] ??= {})[r.option_id] = Number(r.picks);
  }
  return map;
}

// Adds whole-number shares that always sum to 100 (largest remainder), so 62.5/25/12.5 shows 62/25/13.
export function withShares<T extends { n: number }>(rows: T[]): (T & { share: number })[] {
  const total = rows.reduce((a, r) => a + r.n, 0);
  if (!total) return rows.map((r) => ({ ...r, share: 0 }));
  const raw = rows.map((r) => (100 * r.n) / total);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return rows.map((r, i) => ({ ...r, share: out[i] }));
}

export function pct(n: number, total: number): number {
  return total > 0 ? Math.round((100 * n) / total) : 0;
}
