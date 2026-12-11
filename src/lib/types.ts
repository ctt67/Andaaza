// Below this many signed-in picks, show "one of the first N" instead of percentages.
export const MIN_SAMPLE = 20;

export type GameOption = { id: string; label: string; sort: number };

export type GameEvent = {
  id: string;
  season_id: string;
  title: string;
  kind: string;
  lock_at: string;
  status: "open" | "settled" | "void";
  sort: number;
  options: GameOption[];
  winners: string[];
};

export type Season = { id: string; name: string; slug: string; status: string; show_name?: string; language?: string };

export function isLocked(e: Pick<GameEvent, "lock_at" | "status">): boolean {
  return e.status !== "open" || new Date(e.lock_at).getTime() <= Date.now();
}

export function formatIST(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function initials(label: string): string {
  return label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
