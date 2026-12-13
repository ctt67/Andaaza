"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";
import { copy, langFor } from "@/lib/copy";
import { MIN_SAMPLE, formatIST, initials, isLocked, type GameEvent, type Season } from "@/lib/types";
import ShareButtons from "@/components/ShareButtons";
import { IMPORT_KEY, inAppBrowser, reminderUrl, signInWithGoogle, track } from "@/lib/client-actions";
import UsernameAuth from "@/components/UsernameAuth";
import { BRAND } from "@/lib/brand";
import { canAskPush, turnOnPush } from "@/lib/push-client";

type Props = {
  events: GameEvent[];
  seasons: Season[];
  displayName?: string | null;
  challenger?: { id: string; name: string } | null;
  // "Aaj ka Andaaza": today's unscored poll per show, plus yesterday's for its result.
  polls?: GameEvent[];
  // Crowd counts fetched on the server, so the page never opens with empty fan counts.
  initialCrowd?: Record<string, Record<string, number>>;
};

type MyPick = { id: string; option_id: string; doubled: boolean };
type CrowdMap = Record<string, Record<string, number>>;
type Stats = { points: number; streak: number; best_streak: number };
type Settled = {
  pick_id: string;
  event_title: string;
  option_label: string;
  event_status: string;
  is_correct: boolean | null;
  points: number | null;
  doubled: boolean;
};

const SEEN_KEY = "andaaza_seen_results";
const RANK_KEY = "andaaza_last_rank"; // overall rank at the last visit, to show movement on the results popup

function readRank(): number | null {
  try {
    const n = Number(localStorage.getItem(RANK_KEY));
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeRank(n: number | null) {
  try {
    if (n) localStorage.setItem(RANK_KEY, String(n));
  } catch {
    // Storage blocked; movement just won't show.
  }
}

function timeLeft(iso: string, now: number): string {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "now";
  const mins = Math.floor(ms / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins % 60}m`;
  return `${Math.max(1, mins)}m`;
}

// Whole-number percentages that always add up to 100 (largest remainder), so 12.5/87.5 shows 13/87.
function wholeShares(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const raw = counts.map((n) => (100 * n) / total);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

// Tile colours for contestant options, and a header band per show.
const TILE_COLORS = ["#e5007d", "#7b3ff2", "#0d8a79", "#d9650a", "#2563eb", "#be185d", "#0e7490", "#9333ea"];
const BANDS = [
  "linear-gradient(135deg, #e5007d 0%, #7b3ff2 100%)",
  "linear-gradient(135deg, #d9650a 0%, #be185d 100%)",
  "linear-gradient(135deg, #0d8a79 0%, #2563eb 100%)",
  "linear-gradient(135deg, #9333ea 0%, #0e7490 100%)",
];
function showTag(s?: Season): string {
  if (!s) return "";
  const words = (s.name || s.show_name || "").split(/\s+/).filter(Boolean);
  const letters = words.filter((w) => !/^\d+$/.test(w)).map((w) => (/^(telugu|tamil)$/i.test(w) ? w.slice(0, 2) : w[0]!).toUpperCase()).join("");
  const num = words.find((w) => /^\d+$/.test(w)) ?? "";
  return (letters + num).slice(0, 6);
}
function bandFor(s: Season | undefined, seasons: Season[]): string {
  const i = s ? Math.max(0, seasons.findIndex((x) => x.id === s.id)) : 0;
  return BANDS[i % BANDS.length]!;
}

function isYesNo(e: GameEvent): boolean {
  if (e.kind === "yesno") return true;
  const labels = e.options.map((o) => o.label.trim().toLowerCase());
  return labels.length === 2 && labels.includes("haan") && labels.includes("nahi");
}

// Guest picks carried over from an app's built-in browser (see InAppSheet): ?import=event.option~event.option
function takeImport(): [string, string][] {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("import");
    if (raw) {
      localStorage.setItem(IMPORT_KEY, raw);
      params.delete("import");
      const q = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
    }
    const stored = localStorage.getItem(IMPORT_KEY) ?? "";
    return stored
      .split("~")
      .map((pair) => pair.split(".") as [string, string])
      .filter((pair) => pair.length === 2 && pair[0].length === 36 && pair[1].length === 36);
  } catch {
    return [];
  }
}

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function writeSeen(ids: string[]) {
  try {
    const all = Array.from(new Set([...readSeen(), ...ids])).slice(-500);
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch {
    // Storage blocked; the reveal may show again, which is harmless.
  }
}

function Flame({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <path d="M12 3c2 4 6 5 6 10a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 4 4 0-3-1-5 0-7z" />
    </svg>
  );
}

export default function Feed({ events, seasons, displayName, challenger, initialCrowd, polls = [] }: Props) {
  const supabase = supabaseBrowser();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [mine, setMine] = useState<Record<string, MyPick>>({});
  const [crowd, setCrowd] = useState<CrowdMap>(initialCrowd ?? {});
  const [theirs, setTheirs] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<Stats | null>(null);
  const [reveal, setReveal] = useState<Settled[]>([]);
  // Share of signed-in fans who made the same (correct) call, per revealed pick.
  const [revealShare, setRevealShare] = useState<Record<string, number>>({});
  const [rank, setRank] = useState<{ now: number | null; before: number | null }>({ now: null, before: null });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adult, setAdult] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [useUsername, setUseUsername] = useState(false);
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(!!inAppBrowser()), []);
  const [pushAsk, setPushAsk] = useState(false);
  const [pushState, setPushState] = useState<"idle" | "busy" | "on" | "denied" | "error">("idle");
  useEffect(() => setPushAsk(canAskPush()), []);
  async function askPush(eventId: string) {
    setPushState("busy");
    track("push_ask", { event: eventId });
    const r = await turnOnPush();
    setPushState(r);
    track(`push_${r}`, { event: eventId });
    if (r !== "error") setPushAsk(false);
  }
  const [origin, setOrigin] = useState("");
  const [changed, setChanged] = useState<string | null>(null);
  const [justPicked, setJustPicked] = useState<string | null>(null);
  const [tab, setTab] = useState<string>(seasons[0]?.id ?? "all"); // flagship season first
  const [allArmy, setAllArmy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const eventIds = useMemo(() => [...events, ...polls].map((e) => e.id), [events, polls]);
  const pollIds = useMemo(() => new Set(polls.map((p) => p.id)), [polls]);
  const seasonById = useMemo(() => Object.fromEntries(seasons.map((s) => [s.id, s])), [seasons]);
  const signedIn = !!user && !user.is_anonymous;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (challenger) track("challenge_open", { challenger: challenger.id });
  }, [challenger]);

  const loadCrowd = useCallback(async () => {
    if (!eventIds.length) return;
    const { data } = await supabase.rpc("get_crowd", { p_event_ids: eventIds });
    const map: CrowdMap = {};
    for (const row of (data ?? []) as { event_id: string; option_id: string; picks: number }[]) {
      (map[row.event_id] ??= {})[row.option_id] = Number(row.picks);
    }
    setCrowd(map);
  }, [supabase, eventIds]);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void loadCrowd();
    }, 60000);
    return () => clearInterval(t);
  }, [loadCrowd]);

  const loadChallenger = useCallback(async () => {
    if (!challenger || !eventIds.length) return;
    const { data } = await supabase.rpc("get_challenge_picks", { p_user: challenger.id, p_event_ids: eventIds });
    const map: Record<string, string> = {};
    for (const r of (data ?? []) as { event_id: string; option_label: string }[]) map[r.event_id] = r.option_label;
    setTheirs(map);
  }, [supabase, challenger, eventIds]);

  const loadStats = useCallback(async () => {
    const { data } = await supabase.rpc("get_my_stats");
    const row = (data as Stats[] | null)?.[0];
    if (row) setStats({ points: Number(row.points), streak: Number(row.streak), best_streak: Number(row.best_streak) });
  }, [supabase]);

  useEffect(() => {
    setOrigin(window.location.origin);
    (async () => {
      let {
        data: { user: current },
      } = await supabase.auth.getUser();

      const pending = takeImport();
      if (pending.length) {
        const open = new Map(events.filter((e) => !isLocked(e)).map((e) => [e.id, new Set(e.options.map((o) => o.id))]));
        const valid = pending.filter(([ev, opt]) => open.get(ev)?.has(opt));
        try {
          if (valid.length && !current) {
            const { data } = await supabase.auth.signInAnonymously();
            current = data.user;
          }
          if (valid.length && current) {
            const { data: have } = await supabase
              .from("picks")
              .select("event_id")
              .in("event_id", valid.map(([ev]) => ev));
            const taken = new Set(((have ?? []) as { event_id: string }[]).map((r) => r.event_id));
            const rows = valid
              .filter(([ev]) => !taken.has(ev))
              .map(([ev, opt]) => ({ user_id: current!.id, event_id: ev, option_id: opt }));
            if (rows.length) {
              await supabase.from("picks").upsert(rows, { onConflict: "user_id,event_id" });
              track("picks_imported", { n: rows.length });
            }
          }
        } catch (e) {
          console.warn("Couldn't carry picks over", e);
        }
        try {
          // Keep picks for other shows: their own pick page adds them when visited.
          const mineHere = new Set(events.map((e) => e.id));
          const left = pending.filter(([ev]) => !mineHere.has(ev)).map(([ev, opt]) => `${ev}.${opt}`);
          if (left.length) localStorage.setItem(IMPORT_KEY, left.join("~"));
          else localStorage.removeItem(IMPORT_KEY);
        } catch {
          // Storage blocked.
        }
      }
      setUser(current);
      if (current) {
        const [{ data: pickData }, { data: settledData }] = await Promise.all([
          eventIds.length
            ? supabase.from("picks").select("id,event_id,option_id,doubled").in("event_id", eventIds)
            : Promise.resolve({ data: [] }),
          supabase.rpc("get_my_picks"),
        ]);
        const map: Record<string, MyPick> = {};
        for (const p of (pickData ?? []) as { id: string; event_id: string; option_id: string; doubled: boolean }[]) {
          map[p.event_id] = { id: p.id, option_id: p.option_id, doubled: p.doubled };
        }
        setMine(map);

        // Results the player hasn't seen yet, newest first.
        const seen = readSeen();
        const fresh = ((settledData ?? []) as Settled[])
          .filter((r) => r.event_status === "settled" && !seen.has(r.pick_id))
          .slice(0, 5);
        if (fresh.length) {
          setReveal(fresh);
          track("reveal_view", { count: fresh.length });
          const right = fresh.filter((r) => r.is_correct);
          if (right.length) {
            const shares: Record<string, number> = {};
            await Promise.all(
              right.map(async (r) => {
                const { data: rc } = await supabase.rpc("get_receipt", { p_pick: r.pick_id });
                const row = (rc as { option_picks: number; total_picks: number }[] | null)?.[0];
                if (row && Number(row.total_picks) > 0) {
                  shares[r.pick_id] = Math.max(1, Math.round((100 * Number(row.option_picks)) / Number(row.total_picks)));
                }
              }),
            );
            setRevealShare(shares);
          }
        }
        if (!current.is_anonymous) {
          await loadStats();
          const { data: board } = await supabase.rpc("get_leaderboard", { p_season: null });
          const idx = ((board ?? []) as { user_id: string }[]).findIndex((b) => b.user_id === current!.id);
          const nowRank = idx >= 0 ? idx + 1 : null;
          setRank({ now: nowRank, before: readRank() });
          // Without new results to show, this visit becomes the baseline for next time.
          if (!fresh.length) writeRank(nowRank);
        }
      }
      await Promise.all([loadCrowd(), loadChallenger()]);
      setReady(true);
    })();
  }, [supabase, events, eventIds, loadCrowd, loadChallenger, loadStats]);

  async function pick(event: GameEvent, optionId: string) {
    if (isLocked(event) || busy) return;
    setBusy(event.id);
    setError(null);
    try {
      let current: User | null = user;
      if (!current) {
        const { data, error: anonError } = await supabase.auth.signInAnonymously();
        if (anonError || !data.user) throw anonError ?? new Error("No user");
        current = data.user;
        setUser(data.user);
      }
      if (!current) throw new Error("No user");
      const { data, error: pickError } = await supabase
        .from("picks")
        .upsert({ user_id: current.id, event_id: event.id, option_id: optionId }, { onConflict: "user_id,event_id" })
        .select("id,option_id,doubled")
        .single();
      if (pickError || !data) throw pickError ?? new Error("Pick not saved");
      const previous = mine[event.id]?.option_id;
      setMine((m) => ({ ...m, [event.id]: { id: data.id, option_id: data.option_id, doubled: data.doubled } }));
      track(pollIds.has(event.id) ? "poll_vote" : "pick", { event: event.id, guest: !!current.is_anonymous, change: !!previous });
      if (!pollIds.has(event.id)) setJustPicked(event.id);
      if (previous && previous !== optionId) {
        setChanged(event.id);
        setTimeout(() => setChanged((c) => (c === event.id ? null : c)), 2000);
      }
      await Promise.all([loadCrowd(), loadChallenger()]);
    } catch (e) {
      console.error(e);
      setError("That pick didn't save. Check your connection and tap it again.");
    } finally {
      setBusy(null);
    }
  }

  async function toggleDouble(event: GameEvent) {
    const p = mine[event.id];
    if (!p || !signedIn || isLocked(event)) return;
    const on = !p.doubled;
    setBusy(event.id);
    const { error: rpcError } = await supabase.rpc("set_double_down", { p_pick: p.id, p_on: on });
    setBusy(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    track("double_down", { event: event.id, on });
    // The server moves this week's Double Down; refresh which pick holds it.
    const { data } = await supabase.from("picks").select("id,event_id,option_id,doubled").in("event_id", eventIds);
    const map: Record<string, MyPick> = {};
    for (const r of (data ?? []) as { id: string; event_id: string; option_id: string; doubled: boolean }[]) {
      map[r.event_id] = { id: r.id, option_id: r.option_id, doubled: r.doubled };
    }
    setMine(map);
  }

  async function lockIn() {
    if (!adult) {
      setError("Tick the box to confirm you're 18 or older.");
      return;
    }
    setError(null);
    await signInWithGoogle(user, window.location.pathname);
  }

  function closeReveal() {
    writeSeen(reveal.map((r) => r.pick_id));
    writeRank(rank.now);
    setReveal([]);
  }

  const order = (e: GameEvent) =>
    e.status === "open" && !isLocked(e) ? 0 : e.status === "open" ? 1 : e.status === "settled" ? 2 : 3;
  const visible = events
    .filter((e) => tab === "all" || e.season_id === tab)
    .sort((a, b) => {
      const d = order(a) - order(b);
      if (d) return d;
      const ta = new Date(a.lock_at).getTime();
      const tb = new Date(b.lock_at).getTime();
      return order(a) === 0 ? ta - tb : tb - ta;
    });

  // Poll votes don't count as picks: they never score, so they shouldn't trigger "make it pakka".
  const pickedCount = Object.keys(mine).filter((id) => !pollIds.has(id)).length;
  // Points a guest's open picks would earn if right, as the crowd stands now (guest picks aren't in the crowd).
  const atStake = visible.reduce((sum, e) => {
    const p = mine[e.id];
    if (!p || isLocked(e) || e.status !== "open") return sum;
    const counts = crowd[e.id] ?? {};
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const share = total > 0 ? (counts[p.option_id] ?? 0) / total : 0;
    return sum + 50 + Math.round(50 * (1 - share));
  }, 0);
  const tabPolls = polls.filter((p) => tab === "all" || p.season_id === tab);
  const todayPolls = tabPolls.filter((p) => !isLocked(p));
  const pastPolls = tabPolls.filter((p) => isLocked(p));
  // Counts follow the selected show tab, so "6 left to pick" means picks in this show.
  const scoped = events.filter((e) => tab === "all" || e.season_id === tab);
  const openCount = scoped.filter((e) => !isLocked(e)).length;
  const unpicked = scoped.filter((e) => !isLocked(e) && !mine[e.id]).length;
  const nextLock = scoped.filter((e) => !isLocked(e)).map((e) => e.lock_at).sort()[0];
  const revealPoints = reveal.reduce((a, r) => a + (r.points ?? 0), 0);
  const revealAllRight = reveal.length > 0 && reveal.every((r) => r.is_correct);
  const revealAllWrong = reveal.length > 0 && reveal.every((r) => !r.is_correct);
  const bestReveal = reveal.find((r) => r.is_correct);

  // Hero: the show with the next lock (or the selected tab), its finale and who is still in.
  const openSorted = events.filter((e) => !isLocked(e)).sort((a, b) => a.lock_at.localeCompare(b.lock_at));
  const featured = (tab !== "all" && seasonById[tab]) || seasons[0];
  const featuredOpen = openSorted.filter((e) => e.season_id === featured?.id);
  const finale = featuredOpen.find((e) => e.kind === "winner");
  const finaleSoon = !!finale && new Date(finale.lock_at).getTime() - now < 8 * 24 * 3600 * 1000;
  // Only a winner or eviction question lists who is still in; gang or team questions don't.
  const houseEvent = finale ?? featuredOpen.find((e) => e.kind === "eviction");
  const house = houseEvent ? houseEvent.options.map((o) => o.label) : [];

  // Fan army: signed-in backers per housemate on the winner pick, biggest first.
  const armyCounts = finale ? (crowd[finale.id] ?? {}) : {};
  const army = finale
    ? finale.options
        .map((o) => ({ id: o.id, label: o.label, n: armyCounts[o.id] ?? 0 }))
        .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    : [];
  const armyTop = Math.max(0, ...army.map((a) => a.n));
  const armyTotal = army.reduce((t, a) => t + a.n, 0);
  const myWinner = finale ? mine[finale.id]?.option_id : undefined;
  const myWinnerLabel = army.find((a) => a.id === myWinner)?.label;
  const myWinnerCount = army.find((a) => a.id === myWinner)?.n ?? 0;
  // Hinglish for Hindi shows, English for Telugu, Tamil and the rest (follows the selected tab).
  const t = copy(langFor(featured));

  return (
    <div className="space-y-7">
      {challenger && (
        <p className="rounded-[22px] bg-rani px-5 py-4 font-display text-lg font-bold leading-snug text-white">
          {challenger.name} challenged you. Make your picks to see theirs.
        </p>
      )}

      {featured && (
        <section className="space-y-4 pt-1" aria-label={featured.name}>
          {finale && (
            <span className="inline-flex items-center gap-2 rounded-full bg-marigold px-3.5 py-1.5 text-sm font-extrabold text-violet">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rani motion-reduce:animate-none" aria-hidden />
              {/* Countdowns differ by a minute between the server render and the browser. */}
              <span suppressHydrationWarning>
                {finaleSoon ? `Finale week: ${timeLeft(finale.lock_at, now)} to go` : `Finale in ${timeLeft(finale.lock_at, now)}`}
              </span>
            </span>
          )}
          <h1 className="font-display text-[3.7rem] font-extrabold leading-[0.86] tracking-[-0.045em] sm:text-[4.6rem]">
            {featured.name}
          </h1>
          <p className="max-w-[22ch] font-display text-[1.45rem] font-bold leading-[1.1] tracking-[-0.015em] text-muted">
            {t.tagline}
          </p>
          <p className="text-xs font-semibold text-muted/80">
            Fan predictions. Not the official show, channel or vote.
          </p>
          {finale && (
            <div className="space-y-3 rounded-[26px] bg-violet-2 p-4 pb-5">
              <div className="space-y-1 px-1">
                <h2 className="font-display text-[1.4rem] font-extrabold leading-tight tracking-[-0.02em]">
                  {t.armyTitle}
                </h2>
                <p className="text-sm leading-snug text-muted">
                  {t.armyNote}
                </p>
              </div>
              <ol className="space-y-1.5">
                {(allArmy ? army : army.slice(0, 4)).map((a, i) => {
                  const yours = myWinner === a.id;
                  const counted = yours && signedIn;
                  return (
                    <li key={a.id}>
                      <a
                        href={`#e-${finale.id}`}
                        onClick={() => track("army_tap", { name: a.label })}
                        className={`relative flex items-center gap-3 overflow-hidden rounded-[16px] px-3.5 py-2.5 ${
                          counted
                            ? "bg-rani text-white"
                            : yours
                              ? "bg-violet-3 outline-2 outline-dashed outline-rani -outline-offset-2"
                              : "bg-violet-3/70 hover:bg-violet-3"
                        }`}
                      >
                        <span
                          aria-hidden
                          className={`absolute inset-y-0 left-0 transition-[width] duration-700 ease-out ${
                            counted ? "bg-black/15" : "bg-white/[0.08]"
                          }`}
                          style={{ width: `${armyTop ? (100 * a.n) / armyTop : 0}%` }}
                        />
                        <span className="relative w-5 text-sm font-bold tabular-nums opacity-70">{i + 1}</span>
                        <span className="relative flex-1 truncate font-display text-[1.05rem] font-bold">
                          {a.label}
                          {yours && (
                            <span className="ml-2 text-xs font-extrabold opacity-90">
                              {counted ? t.armyYours : t.armyGuest}
                            </span>
                          )}
                        </span>
                        <span className="relative font-display text-[1.05rem] font-extrabold tabular-nums">{a.n}</span>
                      </a>
                    </li>
                  );
                })}
              </ol>
              {army.length > 4 && (
                <button
                  onClick={() => setAllArmy((v) => !v)}
                  className="px-1 text-sm font-bold text-muted underline underline-offset-4 hover:text-ink"
                >
                  {allArmy ? "Show top 4" : `Show all ${army.length}`}
                </button>
              )}
              <Link
                href={`/${featured.slug}`}
                className="block px-1 text-sm font-bold text-muted underline underline-offset-4 hover:text-ink"
              >
                Full {featured.name} prediction page
              </Link>
              {armyTotal === 0 && (
                <p className="px-1 text-sm text-muted">{t.armyEmpty}</p>
              )}
              {myWinnerLabel && signedIn && origin && (
                <div className="space-y-2 px-1 pt-1">
                  <p className="text-sm font-semibold">Rally the {myWinnerLabel} army</p>
                  <ShareButtons
                    url={`${origin}/play/${featured.slug}`}
                    text={t.armyShare(myWinnerLabel ?? "", myWinnerCount, featured.name)}
                    kind="army"
                  />
                </div>
              )}
              {myWinnerLabel && !signedIn && (
                <p className="px-1 text-sm font-semibold text-marigold">
                  {t.armyKaccha(myWinnerLabel ?? "")}
                </p>
              )}
            </div>
          )}
          {!finale && house.length > 0 && houseEvent && (
            <div className="space-y-2.5">
              <p className="text-sm font-bold text-muted">{house.length} still in the house</p>
              <ul className="flex flex-wrap gap-1.5">
                {house.map((name) => (
                  <li key={name}>
                    <a
                      href={`#e-${houseEvent.id}`}
                      onClick={() => track("hero_tap", { name })}
                      className="inline-flex rounded-full bg-violet-2 px-3 py-1.5 font-display text-sm font-bold hover:bg-violet-3"
                    >
                      {name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <header className="space-y-3">
        {signedIn && displayName && (
          <p className="font-display text-xl font-bold">{t.greet(displayName)}</p>
        )}
        {!featured && (
          <h1 className="font-display text-[2.35rem] font-extrabold leading-[0.95] tracking-[-0.035em]">
            {t.taglineShort}
          </h1>
        )}
        <div className="flex flex-wrap gap-2 text-sm font-bold">
          {signedIn && stats && (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-2 px-3.5 py-2 text-marigold">
                <Flame />
                <span className="text-ink">
                  {stats.streak} {stats.streak === 1 ? "call" : "calls"} in a row
                </span>
              </span>
              <span className="inline-flex items-center rounded-full bg-violet-2 px-3.5 py-2">
                {stats.points} points
              </span>
            </>
          )}
          {nextLock && (
            <span className="inline-flex items-center gap-2 rounded-full bg-violet-2 px-3.5 py-2">
              <span className="h-2 w-2 rounded-full bg-marigold" aria-hidden />
              <span suppressHydrationWarning>
                {unpicked > 0
                  ? `${unpicked} left to pick, next lock in ${timeLeft(nextLock, now)}`
                  : `All ${openCount} picked, next lock in ${timeLeft(nextLock, now)}`}
              </span>
            </span>
          )}
        </div>
        {!signedIn && ready && (
          <p className="text-sm leading-relaxed text-muted">
            {t.intro}
          </p>
        )}
      </header>

      {seasons.length > 1 && (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" role="tablist">
          {[{ id: "all", label: "Sab shows" }, ...seasons.map((s) => ({ id: s.id, label: s.name }))].map(
            (t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
                  tab === t.id ? "bg-ink text-violet" : "bg-violet-2 text-ink hover:bg-violet-3"
                }`}
              >
                {t.label}
              </button>
            ),
          )}
        </div>
      )}

      {(todayPolls.length > 0 || pastPolls.length > 0) && (
        <section className="space-y-3" aria-label="Daily poll">
          {todayPolls.map((poll) => {
            const ps = seasonById[poll.season_id];
            const pt = copy(langFor(ps));
            const counts = crowd[poll.id] ?? {};
            const total = Object.values(counts).reduce((a, b) => a + b, 0);
            const voted = mine[poll.id]?.option_id;
            const shares = wholeShares(poll.options.map((o) => counts[o.id] ?? 0));
            return (
              <article key={poll.id} className="space-y-3.5 rounded-[26px] border-2 border-marigold/70 bg-violet-2 p-4 pb-5">
                <div className="flex items-center justify-between gap-3 px-1 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-marigold">
                    <span className="h-2 w-2 rounded-full bg-marigold" aria-hidden />
                    {pt.pollTitle}
                    {seasons.length > 1 && tab === "all" && <span className="text-muted"> · {ps?.name}</span>}
                  </span>
                  <span suppressHydrationWarning className="text-muted">Ends in {timeLeft(poll.lock_at, now)}</span>
                </div>
                <h2 className="px-1 font-display text-[1.35rem] font-bold leading-[1.1] tracking-[-0.02em]">{poll.title}</h2>
                <div className="grid grid-cols-2 gap-2">
                  {poll.options.map((opt, i) => {
                    const mineHere = voted === opt.id;
                    return (
                      <button
                        key={opt.id}
                        disabled={busy === poll.id}
                        onClick={() => pick(poll, opt.id)}
                        aria-pressed={mineHere}
                        className={`relative overflow-hidden rounded-[16px] px-3 py-2.5 text-left text-[0.95rem] font-bold leading-tight transition-colors ${
                          mineHere ? "bg-marigold text-violet" : "bg-violet-3/70 hover:bg-violet-3"
                        }`}
                      >
                        {voted && (
                          <span
                            aria-hidden
                            className={`absolute inset-y-0 left-0 transition-[width] duration-700 ease-out ${mineHere ? "bg-black/10" : "bg-white/[0.07]"}`}
                            style={{ width: `${shares[i]}%` }}
                          />
                        )}
                        <span className="relative flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate">{opt.label}</span>
                          {voted && <span className="shrink-0 font-display font-extrabold">{shares[i]}%</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted">
                  <span>{voted ? pt.pollVoted(total) : pt.pollNote}</span>
                  {voted && origin && ps && (
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`${pt.pollShare(poll.title)} ${origin}/play/${ps.slug}?s=wa`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => track("share", { kind: "poll", channel: "whatsapp" })}
                      className="rounded-full bg-[#25D366] px-3.5 py-1.5 text-xs font-bold text-[#0a2e17]"
                    >
                      Ask friends on WhatsApp
                    </a>
                  )}
                </div>
              </article>
            );
          })}
          {pastPolls.map((poll) => {
            const counts = crowd[poll.id] ?? {};
            const rows = poll.options.map((o) => ({ label: o.label, n: counts[o.id] ?? 0 }));
            const shares = wholeShares(rows.map((r) => r.n));
            const top = rows.map((r, i) => ({ ...r, pct: shares[i] })).sort((a, b) => b.n - a.n)[0];
            if (!top || top.n === 0) return null;
            const pt = copy(langFor(seasonById[poll.season_id]));
            return (
              <p key={poll.id} className="px-1 text-sm text-muted">
                {pt.pollYesterday(top.label, top.pct, poll.title)}
              </p>
            );
          })}
        </section>
      )}

      {visible.length === 0 && (
        <p className="rounded-[26px] bg-violet-2 p-8 text-center text-muted">
          No picks are open right now. The next one goes up before the next eviction.
        </p>
      )}

      <div className="space-y-4">
        {visible.map((event) => {
          const locked = isLocked(event);
          const myPick = mine[event.id];
          const counts = crowd[event.id] ?? {};
          const total = Object.values(counts).reduce((a, b) => a + b, 0);
          const mineCounted = signedIn && !!myPick;
          const othersTotal = Math.max(0, total - (mineCounted ? 1 : 0));
          const othersFor = (optId: string) =>
            Math.max(0, (counts[optId] ?? 0) - (mineCounted && myPick?.option_id === optId ? 1 : 0));
          const enough = othersTotal >= MIN_SAMPLE;
          const showSplit = (!!myPick || locked) && othersTotal > 0;
          const yesNo = isYesNo(event);
          const season = seasonById[event.season_id];
          const tc = copy(langFor(season));
          const msLeft = new Date(event.lock_at).getTime() - now;
          const urgent = !locked && msLeft < 24 * 3600 * 1000;

          const timer =
            event.status === "settled"
              ? "Result is in"
              : event.status === "void"
                ? "Cancelled, no points"
                : locked
                  ? "Locked, result soon"
                  : `Ends in ${timeLeft(event.lock_at, now)}`;

          return (
            <article key={event.id} id={`e-${event.id}`} className="scroll-mt-6 space-y-4 overflow-hidden rounded-[26px] bg-violet-2 p-4 pb-5">
              <div
                className="relative -mx-4 -mt-4 flex min-h-[132px] flex-col justify-end overflow-hidden px-5 pb-4 pt-5 text-white"
                style={{ background: bandFor(season, seasons) }}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-2 -top-6 select-none font-display text-[8.5rem] font-extrabold leading-none tracking-[-0.06em] text-white/15"
                >
                  {showTag(season)}
                </span>
                <span className="relative flex items-center justify-between gap-3 text-xs font-bold">
                  <span className="opacity-90">{season?.name ?? season?.show_name}</span>
                  <span suppressHydrationWarning className={urgent ? "rounded-full bg-black/25 px-2 py-0.5" : "opacity-90"}>{timer}</span>
                </span>
                <h2 className="relative mt-1.5 font-display text-[1.6rem] font-extrabold leading-[1.04] tracking-[-0.03em]">
                  {event.title}
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {(() => {
                  const split = wholeShares(event.options.map((o) => othersFor(o.id)));
                  return event.options.map((opt, idx) => {
                  const selected = myPick?.option_id === opt.id;
                  const winner = event.winners.includes(opt.id);
                  const n = othersFor(opt.id);
                  const pct = split[idx];
                  const pakka = selected && signedIn;
                  const kaccha = selected && !signedIn;
                  const tone = pakka
                    ? "bg-rani text-white"
                    : kaccha
                      ? "bg-violet-3 outline-2 outline-dashed outline-rani -outline-offset-2"
                      : "bg-violet-3/70 hover:bg-violet-3 disabled:hover:bg-violet-3/70";
                  const ring = winner ? "ring-[3px] ring-marigold ring-offset-2 ring-offset-violet-2" : "";
                  const stamp = (pakka || kaccha) && (
                    <span
                      key={`${opt.id}-${signedIn}`}
                      className={`stamp whitespace-nowrap rounded-md border-2 px-1.5 py-px font-display text-xs font-extrabold ${
                        pakka ? "border-marigold text-marigold" : "border-rani text-rani"
                      }`}
                    >
                      {pakka ? (myPick?.doubled ? tc.stampSavedX2 : tc.stampSaved) : tc.stampGuest}
                    </span>
                  );
                  const fill = showSplit && (
                    <span
                      aria-hidden
                      className={`absolute inset-y-0 left-0 transition-[width] duration-700 ease-out ${
                        pakka ? "bg-black/15" : "bg-white/[0.07]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  );

                  if (yesNo) {
                    return (
                      <button
                        key={opt.id}
                        disabled={locked || busy === event.id}
                        onClick={() => pick(event, opt.id)}
                        aria-pressed={selected}
                        className={`relative flex min-h-[122px] flex-col justify-between gap-3 overflow-hidden rounded-[20px] p-4 text-left transition-colors ${tone} ${ring}`}
                      >
                        {fill}
                        <span className="relative flex flex-col items-start gap-2">
                          <span className="font-display text-[1.7rem] font-extrabold leading-none tracking-[-0.02em]">
                            {opt.label}
                          </span>
                          {stamp}
                        </span>
                        <span className="relative text-sm font-bold opacity-85">
                          {winner
                            ? selected
                              ? "You called it"
                              : "Result"
                            : selected && event.status === "settled"
                              ? "Missed"
                              : showSplit
                              ? `${pct}% / ${n} ${n === 1 ? "fan" : "fans"}`
                              : locked
                                ? " "
                                : "Tap to pick"}
                        </span>
                      </button>
                    );
                  }

                  // Contestant tile: bold colour block, oversized initials, points it pays shown up front.
                  const share = othersTotal > 0 ? othersFor(opt.id) / othersTotal : 0;
                  const pays = 50 + Math.round(50 * (1 - share));
                  const settled = event.status === "settled";
                  const dim = settled && !winner ? "opacity-45" : locked && !selected && !winner ? "opacity-70" : "";
                  const mark = pakka
                    ? "ring-[3px] ring-white ring-offset-2 ring-offset-violet-2"
                    : kaccha
                      ? "outline-[3px] outline-dashed outline-white -outline-offset-[6px]"
                      : "";
                  return (
                    <button
                      key={opt.id}
                      disabled={locked || busy === event.id}
                      onClick={() => pick(event, opt.id)}
                      aria-pressed={selected}
                      style={{ background: TILE_COLORS[idx % TILE_COLORS.length] }}
                      className={`relative flex min-h-[128px] flex-col justify-between gap-2 overflow-hidden rounded-[22px] p-3 text-left text-white transition-[transform,opacity] active:scale-[0.97] ${mark} ${ring} ${dim}`}
                    >
                      <span
                        aria-hidden
                        className="pointer-events-none absolute -bottom-2 -left-2 select-none font-display text-[6.5rem] font-extrabold leading-[0.8] tracking-[-0.07em] text-white/20"
                      >
                        {initials(opt.label)}
                      </span>
                      {showSplit && (
                        <span
                          aria-hidden
                          className="absolute inset-x-0 bottom-0 bg-black/20 transition-[height] duration-700 ease-out"
                          style={{ height: `${pct}%` }}
                        />
                      )}
                      <span className="relative flex items-start justify-between gap-1.5">
                        <span>{stamp}</span>
                        {winner ? (
                          <span className="rounded-full bg-marigold px-2 py-0.5 font-display text-xs font-extrabold text-ink">
                            {selected ? "Called it" : "Result"}
                          </span>
                        ) : selected && settled ? (
                          <span className="rounded-full bg-black/30 px-2 py-0.5 text-xs font-bold">Missed</span>
                        ) : (
                          !locked && (
                            <span className="rounded-full bg-black/25 px-2 py-0.5 font-display text-sm font-extrabold">+{pays}</span>
                          )
                        )}
                      </span>
                      <span className="relative flex flex-col gap-0.5">
                        <span className="font-display text-[1.15rem] font-extrabold leading-[1.05] tracking-[-0.02em]">{opt.label}</span>
                        <span className="text-xs font-semibold opacity-85">
                          {showSplit ? `${pct}% of fans` : locked ? "\u00a0" : "Tap to pick"}
                        </span>
                      </span>
                    </button>
                  );
                  });
                })()}
              </div>

              <div className="space-y-2.5 px-1 text-sm leading-relaxed text-muted">
                {changed === event.id && <p className="font-semibold text-marigold">Pick changed</p>}

                {myPick && !locked && event.status === "open" &&
                  (() => {
                    // What's at stake: points shrink the more fans share the call (50 + 50 x share not with you).
                    const label = event.options.find((o) => o.id === myPick.option_id)?.label ?? "";
                    const share = othersTotal > 0 ? othersFor(myPick.option_id) / othersTotal : 0;
                    const pts = 50 + Math.round(50 * (1 - share));
                    const pctShown = othersTotal > 0 ? Math.round(share * 100) : null;
                    const page = season ? `${origin}/play/${season.slug}` : origin;
                    return (
                      <div className="space-y-1.5">
                        <p className="font-semibold text-ink">
                          {tc.stakes(pctShown, label, pts)}
                          {!signedIn && (
                            <>
                              {" "}
                              <button
                                onClick={() => {
                                  setSheetOpen(true);
                                  track("stakes_signin", { event: event.id });
                                }}
                                className="font-bold text-marigold underline underline-offset-4"
                              >
                                {tc.stakesGuest}
                              </button>
                            </>
                          )}
                        </p>
                        {origin && (
                          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold">
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(tc.waText(event.title, label, `${page}?s=wa`))}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => track("pick_wa", { event: event.id })}
                              className="text-marigold underline-offset-4 hover:underline"
                            >
                              {tc.saveWa}
                            </a>
                            {pushAsk ? (
                              <button
                                onClick={() => askPush(event.id)}
                                disabled={pushState === "busy"}
                                className="font-bold text-marigold underline-offset-4 hover:underline"
                              >
                                Notify me when the result is in
                              </button>
                            ) : pushState === "on" ? (
                              <span className="text-ink">Notifications on. We&apos;ll ping you with the result.</span>
                            ) : (
                              <a
                                href={BRAND.whatsappChannel}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => track("wa_channel", { from: "pick" })}
                                className="text-marigold underline-offset-4 hover:underline"
                              >
                                Get the result on WhatsApp
                              </a>
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                {justPicked === event.id &&
                  (() => {
                    const open = visible.filter((e) => e.id !== event.id && !isLocked(e) && !mine[e.id]);
                    const next = open[0];
                    return next ? (
                      <a
                        href={`#e-${next.id}`}
                        onClick={(ev) => {
                          ev.preventDefault();
                          document.getElementById(`e-${next.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                          setJustPicked(null);
                          track("next_pick", { from: event.id });
                        }}
                        className="flex items-center justify-between gap-3 rounded-[16px] bg-ink px-4 py-3 font-display font-bold text-violet"
                      >
                        <span className="min-w-0 truncate">
                          {tc.nextPick(open.length)}: {next.title}
                        </span>
                        <span aria-hidden>↓</span>
                      </a>
                    ) : (
                      <p className="font-semibold text-ink">
                        All picked. Results show up here{signedIn ? " and in your email" : ""}.
                      </p>
                    );
                  })()}

                {myPick && !signedIn && <p>{tc.guestPickNote}</p>}

                {myPick && event.status === "settled" &&
                  (() => {
                    // Finished pick: say how it went, not how many fans picked it.
                    const called = event.winners.includes(myPick.option_id);
                    const winnerLabels = event.options.filter((o) => event.winners.includes(o.id)).map((o) => o.label).join(" and ");
                    const right = event.winners.reduce((sum, id) => sum + othersFor(id), 0);
                    return (
                      <p>
                        {called ? (
                          <strong className="text-marigold">You called it.</strong>
                        ) : (
                          <>
                            <strong className="text-ink">Missed.</strong> It was {winnerLabels}.
                          </>
                        )}{" "}
                        {othersTotal > 0 &&
                          `${right} of ${othersTotal} other ${othersTotal === 1 ? "fan" : "fans"} got it right.`}
                      </p>
                    );
                  })()}

                {myPick && signedIn && locked && event.status !== "settled" && (
                  <p>
                    {enough ? (
                      <>
                        <strong className="text-ink">
                          {Math.round((othersFor(myPick.option_id) / othersTotal) * 100)}% of other fans
                        </strong>{" "}
                        made the same call.
                      </>
                    ) : (
                      <>
                        You&apos;re one of the first <strong className="text-ink">{total}</strong>{" "}
                        {total === 1 ? "fan" : "fans"} to call this
                        {othersTotal > 0 &&
                          `, and ${othersFor(myPick.option_id)} of the other ${othersTotal} picked the same`}
                        .
                      </>
                    )}
                  </p>
                )}

                {challenger && (
                  <p>
                    {theirs[event.id]
                      ? `${challenger.name} picked ${theirs[event.id]}.`
                      : myPick
                        ? `${challenger.name} hasn't picked this one yet.`
                        : `Pick to see ${challenger.name}'s call.`}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {signedIn && myPick && !locked && (
                    <button
                      onClick={() => toggleDouble(event)}
                      disabled={busy === event.id}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold ${
                        myPick.doubled ? "bg-marigold text-violet" : "border border-marigold/70 text-marigold"
                      }`}
                    >
                      <Flame size={14} />
                      {myPick.doubled ? "Doubled down" : "Double down"}
                    </button>
                  )}
                  {signedIn && myPick && (
                    <Link
                      href={`/p/${myPick.id}`}
                      className="rounded-full border border-white/20 px-3.5 py-2 text-sm font-semibold text-ink hover:border-white/50"
                    >
                      {tc.proof}
                    </Link>
                  )}
                </div>

                {signedIn && myPick?.doubled && !locked && (
                  <p className="text-xs">Right: double points. Wrong: minus 25. One Double Down per week.</p>
                )}
              </div>

              {!locked && event.status === "open" && (
                <p className="flex items-center justify-between gap-3 px-1 text-xs text-muted">
                  <span>Locks {formatIST(event.lock_at)}</span>
                  {origin && !myPick && (
                    <a
                      href={reminderUrl(event.title, event.lock_at, season ? `${origin}/play/${season.slug}` : origin)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => track("remind", { event: event.id })}
                      className="font-bold text-marigold underline-offset-4 hover:underline"
                    >
                      Remind me
                    </a>
                  )}
                </p>
              )}
            </article>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="rounded-2xl bg-rani/20 p-4 text-sm font-semibold text-ink">
          {error}
        </p>
      )}

      {ready && signedIn && pickedCount > 0 && origin && (
        <section className="space-y-3 rounded-[26px] bg-violet-2 p-6">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em]">Bring your people</h2>
          <p className="text-sm leading-relaxed text-muted">
            Challenge one friend, or{" "}
            <Link href="/me" className="font-semibold text-ink underline underline-offset-4">
              start a league
            </Link>{" "}
            for the whole group.
          </p>
          <ShareButtons
            url={`${origin}/vs/${user!.id}`}
            text={t.challenge}
            kind="challenge"
          />
        </section>
      )}

      {ready && pickedCount > 0 && !signedIn && reveal.length === 0 && !sheetOpen && (
        <>
          {/* Collapsed: one line, so the next pick stays visible. Tap to open the full sign-in panel. */}
          <div className="h-20" aria-hidden />
          <button
            onClick={() => {
              setSheetOpen(true);
              track("kaccha_bar_open", { picks: pickedCount });
            }}
            className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-[34rem] items-center justify-between gap-3 rounded-t-[22px] bg-marigold px-5 py-3.5 text-left text-violet shadow-[0_-8px_28px_rgba(20,8,50,0.4)]"
          >
            <span className="font-display text-base font-extrabold leading-tight">
              {atStake > 0 ? t.barStakes(atStake) : t.sheetTitle(pickedCount !== 1)}
            </span>
            <span className="shrink-0 rounded-full bg-violet px-3 py-1.5 text-sm font-bold text-ink">{t.sheetButton.split(" ").slice(0, 3).join(" ")}</span>
          </button>
        </>
      )}

      {ready && pickedCount > 0 && !signedIn && reveal.length === 0 && sheetOpen && (
        <>
          <div className="h-60" aria-hidden />
          <section className="fixed inset-x-0 bottom-0 z-20 mx-auto max-h-[88dvh] max-w-[34rem] space-y-3 overflow-y-auto rounded-t-[28px] bg-marigold px-6 pb-6 pt-5 text-violet shadow-[0_-12px_40px_rgba(20,8,50,0.45)]">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-[1.45rem] font-extrabold leading-tight tracking-[-0.02em]">
                {atStake > 0 ? t.sheetStakes(atStake) : t.sheetTitle(pickedCount !== 1)}
              </h2>
              <button onClick={() => setSheetOpen(false)} aria-label="Close" className="-mr-2 shrink-0 px-2 text-2xl font-bold leading-none">
                ×
              </button>
            </div>
            <p className="text-sm font-medium leading-snug">
              {t.sheetBody(pickedCount !== 1, myWinnerLabel)}
            </p>
            <label className="flex items-center gap-3 text-sm font-semibold">
              <input
                type="checkbox"
                checked={adult}
                onChange={(e) => setAdult(e.target.checked)}
                className="h-5 w-5 accent-violet"
              />
              <span>
                I&apos;m 18 or older and agree to the{" "}
                <Link href="/terms" className="underline">
                  terms
                </Link>
              </span>
            </label>
            {error && <p className="text-sm font-bold text-rani">{error}</p>}
            {inApp || useUsername ? (
              <>
                {/* Inside Instagram and other app browsers Google sign-in is blocked, so a username comes first. */}
                <UsernameAuth adult={adult} />
                <button onClick={inApp ? lockIn : () => setUseUsername(false)} className="w-full text-sm font-semibold opacity-80 underline underline-offset-4">
                  {inApp ? "Use Google instead (opens Chrome)" : "Use Google instead"}
                </button>
              </>
            ) : (
              <>
                <button onClick={lockIn} className="w-full rounded-full bg-violet px-5 py-3.5 font-display text-lg font-bold text-ink">
                  {t.sheetButton}
                </button>
                <button
                  onClick={() => {
                    setUseUsername(true);
                    track("username_choose", {});
                  }}
                  className="w-full text-sm font-bold underline underline-offset-4"
                >
                  Or pick a username
                </button>
              </>
            )}
          </section>
        </>
      )}

      {reveal.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Your results"
          className="fixed inset-0 z-40 flex items-end justify-center bg-[#140a33]/80 p-4 sm:items-center"
        >
          <div
            className={`w-full max-w-[30rem] space-y-5 rounded-[30px] p-6 ${
              revealAllWrong ? "bg-violet-3 text-ink" : "bg-rani text-white"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-display text-[2.8rem] font-extrabold leading-[0.92] tracking-[-0.04em]">
                {revealAllRight ? "Sahi nikla." : revealAllWrong ? "Galat nikla." : "Results aa gaye."}
              </p>
              <span
                className={`stamp mt-1 shrink-0 rounded-lg border-[3px] px-2.5 py-0.5 font-display text-xl font-extrabold ${
                  revealPoints >= 0 ? "border-marigold text-marigold" : "border-white/60 text-white/80"
                }`}
              >
                {revealPoints >= 0 ? `+${revealPoints}` : revealPoints}
              </span>
            </div>

            <ul className="space-y-2">
              {reveal.map((r) => (
                <li key={r.pick_id} className="flex items-center gap-3 rounded-[16px] bg-black/15 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug opacity-85">{r.event_title}</span>
                    <span className="block font-display text-lg font-bold">
                      {r.option_label}
                      {r.doubled && <span className="ml-2 text-sm text-marigold">x2</span>}
                    </span>
                    {r.is_correct && revealShare[r.pick_id] !== undefined && (
                      <span className="block text-xs font-semibold opacity-85">
                        {revealShare[r.pick_id] <= 30
                          ? `Sirf ${revealShare[r.pick_id]}% fans ne ye bola tha`
                          : `${revealShare[r.pick_id]}% fans ne bhi ye bola tha`}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right font-display text-lg font-extrabold">
                    {r.is_correct ? `+${r.points ?? 0}` : r.points ? r.points : "Galat"}
                  </span>
                </li>
              ))}
            </ul>

            {signedIn && rank.now && (
              <p className="flex items-baseline gap-2 font-semibold">
                <span className="font-display text-2xl font-extrabold">#{rank.now}</span>
                <span>
                  overall
                  {rank.before && rank.before > rank.now
                    ? `, up ${rank.before - rank.now} since last time`
                    : rank.before && rank.before < rank.now
                      ? `, down ${rank.now - rank.before}. Agla pick sambhal ke.`
                      : ""}
                </span>
                <Link href="/leaderboard" onClick={closeReveal} className="ml-auto text-sm underline underline-offset-4 opacity-85">
                  Leaderboard
                </Link>
              </p>
            )}

            {signedIn && stats && stats.streak > 0 && (
              <p className="flex items-center gap-2 font-semibold">
                <span className="text-marigold">
                  <Flame />
                </span>
                {stats.streak} correct {stats.streak === 1 ? "call" : "calls"} in a row
                {stats.streak >= stats.best_streak && stats.streak > 1 ? ". Your best yet." : "."}
              </p>
            )}

            <a
              href={BRAND.whatsappChannel}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("wa_channel", { from: "reveal" })}
              className="block rounded-full bg-[#25D366] px-4 py-2.5 text-center text-sm font-bold text-[#0b2e17]"
            >
              Get every result on WhatsApp
            </a>

            {!signedIn ? (
              <div className="space-y-3 rounded-[20px] bg-marigold p-4 text-violet">
                <p className="text-sm font-semibold leading-snug">
                  {t.revealGuest}
                </p>
                <label className="flex items-center gap-3 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={adult}
                    onChange={(e) => setAdult(e.target.checked)}
                    className="h-5 w-5 accent-violet"
                  />
                  <span>I&apos;m 18 or older and agree to the terms</span>
                </label>
                {error && <p className="text-sm font-bold text-rani">{error}</p>}
                <button
                  onClick={() => {
                    if (adult) writeSeen(reveal.map((r) => r.pick_id));
                    void lockIn();
                  }}
                  className="w-full rounded-full bg-violet px-5 py-3 font-display text-lg font-bold text-ink"
                >
                  Bank my points with Google
                </button>
              </div>
            ) : (
              bestReveal && (
                <Link
                  href={`/p/${bestReveal.pick_id}`}
                  onClick={closeReveal}
                  className="block rounded-full bg-white px-5 py-3.5 text-center font-display text-lg font-bold text-rani"
                >
                  {t.revealProof}
                </Link>
              )
            )}

            <button onClick={closeReveal} className="w-full rounded-full py-2 text-sm font-bold opacity-85">
              {unpicked > 0 ? `Next: ${unpicked} left to pick` : "Continue"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
