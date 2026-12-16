"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";
import { copy, langFor } from "@/lib/copy";
import {
  MIN_SAMPLE,
  formatIST,
  initials,
  isLocked,
  type GameEvent,
  type Season,
} from "@/lib/types";
import ShareButtons from "@/components/ShareButtons";
import {
  claimReferral,
  IMPORT_KEY,
  inAppBrowser,
  refCode,
  reminderUrl,
  signInWithGoogle,
  track,
} from "@/lib/client-actions";
import UsernameAuth from "@/components/UsernameAuth";
import { BRAND } from "@/lib/brand";
import DleTeaser from "@/components/DleTeaser";
import SaveNudge, { canNudge } from "@/components/SaveNudge";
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

type MyPick = {
  id: string;
  option_id: string;
  doubled: boolean;
  tier?: string | null;
  tier_points?: number | null;
};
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

// "9 PM tonight", "8 PM tomorrow", "8 PM Sun" in IST.
function lockWhen(iso: string, now: number): string {
  const d = new Date(iso);
  const time = d
    .toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .replace(":00", "")
    .replace(/\s?(am|pm)/i, (m) => ` ${m.trim().toUpperCase()}`);
  const day = (ms: number) =>
    new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (day(d.getTime()) === day(now))
    return `${time} tonight`.replace("AM tonight", "AM today");
  if (day(d.getTime()) === day(now + 86_400_000)) return `${time} tomorrow`;
  return `${time} ${d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" })}`;
}

// Whole-number percentages that always add up to 100 (largest remainder), so 12.5/87.5 shows 13/87.
function wholeShares(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const raw = counts.map((n) => (100 * n) / total);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => [r - Math.floor(r), i] as const)
    .sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

// Tile colours for contestant options, and a header band per show.
const TILE_COLORS = [
  "#e5007d",
  "#7b3ff2",
  "#0d8a79",
  "#d9650a",
  "#2563eb",
  "#be185d",
  "#0e7490",
  "#9333ea",
];
const BANDS = [
  "linear-gradient(135deg, #e5007d 0%, #7b3ff2 100%)",
  "linear-gradient(135deg, #d9650a 0%, #be185d 100%)",
  "linear-gradient(135deg, #0d8a79 0%, #2563eb 100%)",
  "linear-gradient(135deg, #9333ea 0%, #0e7490 100%)",
];
function showTag(s?: Season): string {
  if (!s) return "";
  const words = (s.name || s.show_name || "").split(/\s+/).filter(Boolean);
  const letters = words
    .filter((w) => !/^\d+$/.test(w))
    .map((w) =>
      (/^(telugu|tamil)$/i.test(w) ? w.slice(0, 2) : w[0]!).toUpperCase(),
    )
    .join("");
  const num = words.find((w) => /^\d+$/.test(w)) ?? "";
  return (letters + num).slice(0, 6);
}
function bandFor(s: Season | undefined, seasons: Season[]): string {
  const i = s
    ? Math.max(
        0,
        seasons.findIndex((x) => x.id === s.id),
      )
    : 0;
  return BANDS[i % BANDS.length]!;
}

const EXIT_KINDS = new Set(["eviction", "finale_first_out"]);
const ARMY_KINDS = new Set(["winner", "gang_winner"]);
const TIER_LABEL: Record<
  string,
  { support: string; exit: string; other: string }
> = {
  leader: { support: "Leader", exit: "Safe call", other: "Safe call" },
  race: { support: "In the race", exit: "Split call", other: "In the race" },
  dark: { support: "Dark horse", exit: "Hatke pick", other: "Hatke pick" },
};

function isYesNo(e: GameEvent): boolean {
  if (e.kind === "yesno") return true;
  const labels = e.options.map((o) => o.label.trim().toLowerCase());
  return (
    labels.length === 2 && labels.includes("haan") && labels.includes("nahi")
  );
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
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`,
      );
    }
    const stored = localStorage.getItem(IMPORT_KEY) ?? "";
    return stored
      .split("~")
      .map((pair) => pair.split(".") as [string, string])
      .filter(
        (pair) =>
          pair.length === 2 && pair[0].length === 36 && pair[1].length === 36,
      );
  } catch {
    return [];
  }
}

function readSeen(): Set<string> {
  try {
    return new Set(
      JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[],
    );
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
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      aria-hidden
    >
      <path d="M12 3c2 4 6 5 6 10a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 4 4 0-3-1-5 0-7z" />
    </svg>
  );
}

export default function Feed({
  events,
  seasons,
  displayName,
  challenger,
  initialCrowd,
  polls = [],
}: Props) {
  const supabase = supabaseBrowser();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  // Never leave the questions hidden if loading picks stalls.
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 4000);
    return () => clearTimeout(t);
  }, []);
  const [mine, setMine] = useState<Record<string, MyPick>>({});
  const [crowd, setCrowd] = useState<CrowdMap>(initialCrowd ?? {});
  const [theirs, setTheirs] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<Stats | null>(null);
  const [reveal, setReveal] = useState<Settled[]>([]);
  // Share of signed-in fans who made the same (correct) call, per revealed pick.
  const [revealShare, setRevealShare] = useState<Record<string, number>>({});
  const [rank, setRank] = useState<{
    now: number | null;
    before: number | null;
  }>({ now: null, before: null });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adult, setAdult] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [useUsername, setUseUsername] = useState(false);
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(!!inAppBrowser()), []);
  const [pushAsk, setPushAsk] = useState(false);
  const [pushState, setPushState] = useState<
    "idle" | "busy" | "on" | "denied" | "error"
  >("idle");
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
  const [topView, setTopView] = useState<"players" | "armies">("armies");
  const [boardSave, setBoardSave] = useState(false);
  const [deckIdx, setDeckIdx] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [fromAd, setFromAd] = useState(false);
  const [optQuery, setOptQuery] = useState("");
  const [bonus, setBonus] = useState<string[]>([]);
  const [joinAsk, setJoinAsk] = useState<string | null>(null);
  const [linkQ, setLinkQ] = useState<string | null>(null);
  const [linkJoin, setLinkJoin] = useState<string | null>(null);
  const touchX = useRef<number | null>(null);
  const [pickSheet, setPickSheet] = useState<string | null>(null);
  // Arrived from an ad or a shared link (?s=...): always show the short how-it-works.
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      setFromAd(sp.has("s"));
      setLinkQ(sp.get("q"));
      setLinkJoin(sp.get("join"));
    } catch {
      // No URL access; fine.
    }
  }, []);
  const [refBonus, setRefBonus] = useState(false);
  const [switchedFrom, setSwitchedFrom] = useState<Record<string, string>>({});
  const [board, setBoard] = useState<
    {
      user_id: string;
      display_name: string;
      points: number;
      is_guest?: boolean;
    }[]
  >([]);
  const [startedAt, setStartedAt] = useState(false);
  const [boardLoaded, setBoardLoaded] = useState(false);
  const [armyPts, setArmyPts] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());

  const eventIds = useMemo(
    () => [...events, ...polls].map((e) => e.id),
    [events, polls],
  );
  const pollIds = useMemo(() => new Set(polls.map((p) => p.id)), [polls]);
  const seasonById = useMemo(
    () => Object.fromEntries(seasons.map((s) => [s.id, s])),
    [seasons],
  );
  const signedIn = !!user && !user.is_anonymous;
  // The save card at the 3rd pick follows the once-per-visit, 3-days-after-dismiss rule.
  const [nudgeThird, setNudgeThird] = useState(false);
  useEffect(() => {
    setNudgeThird(canNudge("third_pick"));
  }, []);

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
    for (const row of (data ?? []) as {
      event_id: string;
      option_id: string;
      picks: number;
    }[]) {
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
    const { data } = await supabase.rpc("get_challenge_picks", {
      p_user: challenger.id,
      p_event_ids: eventIds,
    });
    const map: Record<string, string> = {};
    for (const r of (data ?? []) as {
      event_id: string;
      option_label: string;
    }[])
      map[r.event_id] = r.option_label;
    setTheirs(map);
  }, [supabase, challenger, eventIds]);

  const loadStats = useCallback(async () => {
    const { data } = await supabase.rpc("get_my_stats");
    const row = (data as Stats[] | null)?.[0];
    if (row)
      setStats({
        points: Number(row.points),
        streak: Number(row.streak),
        best_streak: Number(row.best_streak),
      });
  }, [supabase]);

  const boardSeason = (tab !== "all" && tab) || seasons[0]?.id;
  useEffect(() => {
    if (!boardSeason) return;
    void (async () => {
      const { data } = await supabase.rpc("get_leaderboard", {
        p_season: null,
      });
      setBoard(
        (
          (data ?? []) as {
            user_id: string;
            display_name: string;
            points: number;
            is_guest?: boolean;
          }[]
        ).map((r) => ({ ...r, points: Number(r.points) })),
      );
      setBoardLoaded(true);
      const { data: ar } = await supabase.rpc("army_standings", {
        p_season: boardSeason,
      });
      const m: Record<string, number> = {};
      for (const r of (ar ?? []) as { option_id: string; points: number }[])
        m[r.option_id] = Number(r.points);
      setArmyPts(m);
    })();
  }, [supabase, boardSeason, reveal.length]);

  useEffect(() => {
    setOrigin(window.location.origin);
    (async () => {
      let {
        data: { user: current },
      } = await supabase.auth.getUser();

      const pending = takeImport();
      if (pending.length) {
        const open = new Map(
          events
            .filter((e) => !isLocked(e))
            .map((e) => [e.id, new Set(e.options.map((o) => o.id))]),
        );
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
              .in(
                "event_id",
                valid.map(([ev]) => ev),
              );
            const taken = new Set(
              ((have ?? []) as { event_id: string }[]).map((r) => r.event_id),
            );
            const rows = valid
              .filter(([ev]) => !taken.has(ev))
              .map(([ev, opt]) => ({
                user_id: current!.id,
                event_id: ev,
                option_id: opt,
              }));
            if (rows.length) {
              await supabase
                .from("picks")
                .upsert(rows, { onConflict: "user_id,event_id" });
              track("picks_imported", { n: rows.length });
            }
          }
        } catch (e) {
          console.warn("Couldn't carry picks over", e);
        }
        try {
          // Keep picks for other shows: their own pick page adds them when visited.
          const mineHere = new Set(events.map((e) => e.id));
          const left = pending
            .filter(([ev]) => !mineHere.has(ev))
            .map(([ev, opt]) => `${ev}.${opt}`);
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
            ? supabase
                .from("picks")
                .select("id,event_id,option_id,doubled,tier,tier_points")
                .in("event_id", eventIds)
            : Promise.resolve({ data: [] }),
          supabase.rpc("get_my_picks"),
        ]);
        const map: Record<string, MyPick> = {};
        for (const p of (pickData ?? []) as (MyPick & { event_id: string })[]) {
          map[p.event_id] = {
            id: p.id,
            option_id: p.option_id,
            doubled: p.doubled,
            tier: p.tier,
            tier_points: p.tier_points,
          };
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
                const { data: rc } = await supabase.rpc("get_receipt", {
                  p_pick: r.pick_id,
                });
                const row = (
                  rc as { option_picks: number; total_picks: number }[] | null
                )?.[0];
                if (row && Number(row.total_picks) > 0) {
                  shares[r.pick_id] = Math.max(
                    1,
                    Math.round(
                      (100 * Number(row.option_picks)) /
                        Number(row.total_picks),
                    ),
                  );
                }
              }),
            );
            setRevealShare(shares);
          }
        }
        {
          await loadStats();
          const { data: board } = await supabase.rpc("get_leaderboard", {
            p_season: null,
          });
          const idx = ((board ?? []) as { user_id: string }[]).findIndex(
            (b) => b.user_id === current!.id,
          );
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

  async function pick(event: GameEvent, optionId: string): Promise<boolean> {
    if (isLocked(event) || busy) return false;
    setBusy(event.id);
    setError(null);
    try {
      let current: User | null = user;
      if (!current) {
        const { data, error: anonError } =
          await supabase.auth.signInAnonymously();
        if (anonError || !data.user) throw anonError ?? new Error("No user");
        current = data.user;
        setUser(data.user);
      }
      if (!current) throw new Error("No user");
      const { data, error: pickError } = await supabase
        .from("picks")
        .upsert(
          { user_id: current.id, event_id: event.id, option_id: optionId },
          { onConflict: "user_id,event_id" },
        )
        .select("id,option_id,doubled,tier,tier_points")
        .single();
      if (pickError || !data) throw pickError ?? new Error("Pick not saved");
      const previous = mine[event.id]?.option_id;
      setMine((m) => ({
        ...m,
        [event.id]: {
          id: data.id,
          option_id: data.option_id,
          doubled: data.doubled,
          tier: data.tier,
          tier_points: data.tier_points,
        },
      }));
      track(pollIds.has(event.id) ? "poll_vote" : "pick", {
        event: event.id,
        guest: !!current.is_anonymous,
        change: !!previous,
      });
      if (!pollIds.has(event.id)) {
        setSwitchedFrom((m) => {
          const n = { ...m };
          if (previous && previous !== optionId) n[event.id] = previous;
          else delete n[event.id];
          return n;
        });
        setJustPicked(event.id);
        setPickSheet(event.id);
        track("pick_sheet", { event: event.id, tier: data.tier ?? "" });
      }
      if (previous && previous !== optionId) {
        setChanged(event.id);
        setTimeout(() => setChanged((c) => (c === event.id ? null : c)), 2000);
      }
      if (!pollIds.has(event.id)) {
        setBonus([]);
        void claimBonuses(event, optionId, !current.is_anonymous);
      }
      await Promise.all([loadCrowd(), loadChallenger()]);
      if (!pollIds.has(event.id) && (await claimReferral(current.id)))
        setRefBonus(true);
      return true;
    } catch (e) {
      console.error(e);
      const msg = (e as { message?: string })?.message ?? "";
      setError(
        msg.includes("evicted")
          ? "That contestant is already out. Pick someone still in the game."
          : "That pick didn't save. Check your connection and tap it again.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  // Instant points: picking, joining an army, and picking everything open on a show.
  async function claimBonuses(
    event: GameEvent,
    optionId: string,
    full: boolean,
  ) {
    const shown = (n: number) => (full ? n : Math.round(n / 2));
    const got: string[] = [];
    const claim = async (kind: string, ref: string) => {
      const { data } = await supabase.rpc("claim_bonus", {
        p_kind: kind,
        p_ref: ref,
      });
      const r = data as { status?: string; points?: number } | null;
      return r?.status === "awarded" ? Number(r.points ?? 0) : 0;
    };
    try {
      const p = await claim("pick", event.id);
      if (p) got.push(`+${shown(p)} for picking`);
      if (ARMY_KINDS.has(event.kind)) {
        const a = await claim("army", event.season_id);
        const who = event.options.find((o) => o.id === optionId)?.label;
        if (a) got.push(`+${shown(a)} for joining ${who ?? "your"} Army`);
      }
      const left = events.filter(
        (e) =>
          e.season_id === event.season_id &&
          e.id !== event.id &&
          !isLocked(e) &&
          !mine[e.id],
      ).length;
      if (left === 0) {
        const w = await claim("sweep", event.season_id);
        if (w) got.push(`+${shown(w)} for picking every question`);
      }
    } catch {
      // Bonuses are extras; a failure here never blocks the pick.
    }
    if (got.length) {
      setBonus(got);
      track("bonus", { n: got.length });
    }
  }

  async function toggleDouble(event: GameEvent) {
    const p = mine[event.id];
    if (!p || !signedIn || isLocked(event)) return;
    const on = !p.doubled;
    setBusy(event.id);
    const { error: rpcError } = await supabase.rpc("set_double_down", {
      p_pick: p.id,
      p_on: on,
    });
    setBusy(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    track("double_down", { event: event.id, on });
    // The server moves this week's Double Down; refresh which pick holds it.
    const { data } = await supabase
      .from("picks")
      .select("id,event_id,option_id,doubled,tier,tier_points")
      .in("event_id", eventIds);
    const map: Record<string, MyPick> = {};
    for (const r of (data ?? []) as (MyPick & { event_id: string })[]) {
      map[r.event_id] = {
        id: r.id,
        option_id: r.option_id,
        doubled: r.doubled,
        tier: r.tier,
        tier_points: r.tier_points,
      };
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
    e.status === "open" && !isLocked(e)
      ? 0
      : e.status === "open"
        ? 1
        : e.status === "settled"
          ? 2
          : 3;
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
    return sum + (p.tier_points ?? 75);
  }, 0);
  const tabPolls = polls.filter((p) => tab === "all" || p.season_id === tab);
  const todayPolls = tabPolls.filter((p) => !isLocked(p));
  const pastPolls = tabPolls.filter((p) => isLocked(p));
  // Counts follow the selected show tab, so "6 left to pick" means picks in this show.
  const scoped = events.filter((e) => tab === "all" || e.season_id === tab);
  const openCount = scoped.filter((e) => !isLocked(e)).length;
  const unpicked = scoped.filter((e) => !isLocked(e) && !mine[e.id]).length;
  const nextLock = scoped
    .filter((e) => !isLocked(e))
    .map((e) => e.lock_at)
    .sort()[0];
  const revealPoints = reveal.reduce((a, r) => a + (r.points ?? 0), 0);
  const revealAllRight = reveal.length > 0 && reveal.every((r) => r.is_correct);
  const revealAllWrong =
    reveal.length > 0 && reveal.every((r) => !r.is_correct);
  const bestReveal = reveal.find((r) => r.is_correct);

  // Hero: the show with the next lock (or the selected tab), its finale and who is still in.
  const openSorted = events
    .filter((e) => !isLocked(e))
    .sort((a, b) => a.lock_at.localeCompare(b.lock_at));
  const featured = (tab !== "all" && seasonById[tab]) || seasons[0];
  const featuredOpen = openSorted.filter((e) => e.season_id === featured?.id);
  const finale = featuredOpen.find((e) => e.kind === "winner");
  const finaleSoon =
    !!finale && new Date(finale.lock_at).getTime() - now < 8 * 24 * 3600 * 1000;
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

  // ---------- Show page: question tabs, top card, pick sheet ----------
  const hi = langFor(featured) === "hi";
  // Roadies: vote-outs, not evictions from a house.
  const roadies = /roadies/i.test(featured?.name ?? "");
  const showEvents = events.filter(
    (e) => !featured || e.season_id === featured.id,
  );
  const showPolls = polls.filter(
    (p) => !featured || p.season_id === featured.id,
  );
  const finaleLock = showEvents.find((e) => e.kind === "winner")?.lock_at;
  const norm = (x: string) => x.trim().toLowerCase();
  const evicted = new Set(
    showEvents
      .filter((e) => e.kind === "eviction" && e.status === "settled")
      .flatMap((e) =>
        e.options
          .filter((o) => e.winners.includes(o.id))
          .map((o) => norm(o.label)),
      ),
  );
  const isOut = (e: GameEvent, optId: string) =>
    e.status !== "settled" &&
    evicted.has(norm(e.options.find((o) => o.id === optId)?.label ?? ""));
  // A negative sort (-1 to -99) pins an open question into the soonest-locking group, placed by |sort|.
  const sortQ = (list: GameEvent[]) => {
    const earliest = Math.min(
      ...list
        .filter((e) => order(e) === 0)
        .map((e) => new Date(e.lock_at).getTime()),
    );
    const pinned = (e: GameEvent) =>
      order(e) === 0 && e.sort < 0 && e.sort > -100;
    const tOf = (e: GameEvent) =>
      pinned(e) ? earliest : new Date(e.lock_at).getTime();
    const sOf = (e: GameEvent) => (pinned(e) ? -e.sort : e.sort);
    return [...list].sort((a, b) => {
      const d = order(a) - order(b);
      if (d) return d;
      const ta = tOf(a);
      const tb = tOf(b);
      return order(a) === 0 ? ta - tb || sOf(a) - sOf(b) : tb - ta;
    });
  };
  const needsPick = (e: GameEvent) =>
    !isLocked(e) && (!mine[e.id] || isOut(e, mine[e.id].option_id));
  // One queue: every open question (polls included) in lock order. With nothing open, the latest results.
  const allQs = [...showEvents, ...showPolls];
  const openDeck = sortQ(allQs.filter((e) => !isLocked(e)));
  const pastDeck = sortQ(allQs.filter((e) => isLocked(e)));
  // New players start with what locks in the next 30 hours; the rest opens once they pick or reach the end.
  const newHere = !showEvents.some((e) => mine[e.id]);
  const soonDeck = openDeck.filter(
    (e) => new Date(e.lock_at).getTime() - now < 30 * 3600 * 1000,
  );
  const shortDeck =
    newHere &&
    !showAll &&
    soonDeck.length > 0 &&
    soonDeck.length < openDeck.length;
  const deck = openDeck.length ? (shortDeck ? soonDeck : openDeck) : pastDeck;
  const qIdx = Math.min(deckIdx, Math.max(0, deck.length - 1));
  const q = deck[qIdx];
  const results = pastDeck
    .filter((e) => e.status === "settled" && !pollIds.has(e.id))
    .slice(0, 4);

  // Fan armies: signed-in fans' current "who wins" pick.
  const armyEvent =
    showEvents.find((e) => ARMY_KINDS.has(e.kind) && e.status === "open") ??
    showEvents.find((e) => ARMY_KINDS.has(e.kind));
  const armyRows = armyEvent
    ? armyEvent.options
        .map((o) => ({
          id: o.id,
          label: o.label,
          n: (crowd[armyEvent.id] ?? {})[o.id] ?? 0,
          pts: armyPts[o.id] ?? 0,
        }))
        .filter((a) => !evicted.has(norm(a.label)))
        .sort(
          (a, b) =>
            b.pts - a.pts || b.n - a.n || a.label.localeCompare(b.label),
        )
    : [];
  const armyByPts = armyRows.some((a) => a.pts > 0);
  const armyVal = (a: { n: number; pts: number }) => (armyByPts ? a.pts : a.n);
  const armyMax = Math.max(0, ...armyRows.map(armyVal));
  const myArmyPick = armyEvent ? mine[armyEvent.id]?.option_id : undefined;
  const myArmyOut = !!armyEvent && !!myArmyPick && isOut(armyEvent, myArmyPick);
  const myArmyOutLabel =
    myArmyOut && armyEvent
      ? armyEvent.options.find((o) => o.id === myArmyPick)?.label
      : undefined;
  const myArmyId = myArmyOut ? undefined : myArmyPick;

  const meId = user?.id;
  const top3 = board.slice(0, 3);
  const myIdx = meId ? board.findIndex((b) => b.user_id === meId) : -1;
  const myBoardPts = myIdx >= 0 ? board[myIdx].points : 0;
  const leaderLine = !boardLoaded
    ? "Who calls it best?"
    : !top3.length
      ? hi
        ? "Abhi #1 spot khaali hai. Le le."
        : "The #1 spot is empty. Take it."
      : myIdx === 0
        ? "You're #1. Everyone is coming for you."
        : myIdx > 0
          ? `${myIdx} ${myIdx === 1 ? "fan is" : "fans are"} ahead of you. Catch them.`
          : "These fans call it better than you. Prove them wrong.";

  function goTo(i: number) {
    setOptQuery("");
    if (shortDeck && i > deck.length - 1) {
      setShowAll(true);
      setDeckIdx(i);
      return;
    }
    setDeckIdx(Math.max(0, Math.min(deck.length - 1, i)));
  }
  function goNext() {
    setPickSheet(null);
    const after = deck.findIndex((e, i) => i > qIdx && needsPick(e));
    if (after >= 0) return goTo(after);
    const any = deck.findIndex(needsPick);
    if (any >= 0) return goTo(any);
    if (qIdx < deck.length - 1) goTo(qIdx + 1);
  }

  const sheetEvent = pickSheet
    ? events.find((e) => e.id === pickSheet)
    : undefined;
  // Guests on their first picks, or anyone inside Instagram's browser (Google sign-in is blocked there):
  // the WhatsApp channel is the one way we can reach them again, so it leads the sheet.
  const waFirst = !signedIn && (inApp || pickedCount <= 2);
  const sheetPick = sheetEvent ? mine[sheetEvent.id] : undefined;
  const sheet = (() => {
    if (!sheetEvent || !sheetPick) return null;
    const label =
      sheetEvent.options.find((o) => o.id === sheetPick.option_id)?.label ?? "";
    const tier = sheetPick.tier ?? "race";
    const pts = sheetPick.tier_points ?? 75;
    const kind: "army" | "exit" | "other" = ARMY_KINDS.has(sheetEvent.kind)
      ? "army"
      : EXIT_KINDS.has(sheetEvent.kind)
        ? "exit"
        : "other";
    const tag = (TIER_LABEL[tier] ?? TIER_LABEL.race)[
      kind === "army" ? "support" : kind
    ];
    const rivals = armyRows
      .filter((a) => a.id !== sheetPick.option_id && a.n > 0)
      .map((a) => a.label);
    const page = featured ? `${origin}/play/${featured.slug}` : origin;
    const r = user ? `&r=${refCode(user.id)}` : "";
    let kicker = "Locked in";
    let big = label;
    let body = "";
    let shareLabel = "Send to a friend";
    let shareText = `${sheetEvent.title} Mera andaaza: ${label}. Tera? Mere link se khel, dono ko +25: ${page}?s=wa${r}`;
    const fromId = switchedFrom[sheetEvent.id];
    const fromLabel = fromId
      ? sheetEvent.options.find((o) => o.id === fromId)?.label
      : undefined;
    if (kind === "army" && fromLabel) {
      kicker = `You left ${fromLabel} Army for`;
      big = `${label} Army`;
      body = `Your points came with you. ${fromLabel} Army just dropped your points, and ${label} Army gained them. Everything you score from now on counts for ${label}.`;
      shareLabel = "Bring a friend";
      shareText = `Main ab ${label} Army mein hoon. Tu kiske saath hai? Mere link se khel, dono ko +25: ${page}?s=wa${r}`;
    } else if (kind === "army") {
      kicker = "You joined";
      big = `${label} Army`;
      body =
        tier === "leader"
          ? rivals.length >= 2
            ? `You backed the favourite. But ${rivals[0]} Army and ${rivals[1]} Army are catching up. Bring friends and keep ${label} on top.`
            : `You backed the favourite. Bring friends and keep ${label} on top.`
          : tier === "dark"
            ? `Dark horse. Hardly anyone is backing ${label}. Every friend you bring moves them up fast. If ${label} wins, you saw what the whole fandom missed.`
            : rivals.length
              ? `${label} Army is in the race, right behind ${rivals[0]} Army. Bring friends and take the top spot.`
              : `${label} Army is in the race. Bring friends and push them to the top.`;
      shareLabel = "Bring a friend";
      shareText = `Main ${label} Army mein hoon. Tu kiske saath hai? Mere link se khel, dono ko +25: ${page}?s=wa${r}`;
    } else if (kind === "exit" && roadies) {
      big = `${label} voted out`;
      body =
        tier === "leader"
          ? `${label} is the vote-out most fans are calling. ${hi ? "Sahi nikla toh" : "Get it right for"} bragging rights over every ${label} fan you know.`
          : tier === "dark"
            ? `Nobody is talking about ${label} going out. If it happens, you called what everyone missed.`
            : `Fans are split on this one. If ${label} goes, you read the game better than most.`;
      shareLabel = `Dare a ${label} fan`;
      shareText = `${label} ka vote out pakka. Bet? Mere link se khel, dono ko +25: ${page}?s=wa${r}`;
    } else if (kind === "exit") {
      big = `${label} goes home`;
      body =
        tier === "leader"
          ? `${label} is the exit most fans are calling. ${hi ? "Sahi nikla toh" : "Get it right for"} bragging rights over every ${label} fan you know.`
          : tier === "dark"
            ? `Nobody is talking about ${label} leaving. ${label} Army thinks they're safe. If it happens, you called what everyone missed.`
            : `Fans are split on this one. If ${label} goes, you read the house better than most.`;
      shareLabel = `Dare a ${label} fan`;
      shareText = `${label} ghar ja raha hai. Bet? Mere link se khel, dono ko +25: ${page}?s=wa${r}`;
    } else {
      body =
        tier === "leader"
          ? `Most fans agree with you. ${hi ? "Sahi nikla toh points." : "Get it right for the points."}`
          : tier === "dark"
            ? "Hardly anyone picked this. Get it right and you beat almost every fan."
            : `Fans are split on this one. ${hi ? "Sahi nikla toh points." : "Get it right for the points."}`;
    }
    return { label, tier, pts, tag, kicker, big, body, shareLabel, shareText };
  })();

  useEffect(() => {
    if (!ready || startedAt) return;
    setStartedAt(true);
    // Deep links: ?join=<option> opens the army question with that contestant ready to confirm,
    // ?q=<question> opens that question. Both use the full queue.
    const armyQ = linkJoin
      ? openDeck.find(
          (e) =>
            ARMY_KINDS.has(e.kind) &&
            e.options.some((o) => o.id === linkJoin) &&
            !isOut(e, linkJoin),
        )
      : undefined;
    const target =
      armyQ ?? (linkQ ? openDeck.find((e) => e.id === linkQ) : undefined);
    if (target) {
      setShowAll(true);
      setDeckIdx(openDeck.indexOf(target));
      if (armyQ && linkJoin) setJoinAsk(linkJoin);
      setTimeout(
        () =>
          document
            .getElementById("deck")
            ?.scrollIntoView({ behavior: "smooth", block: "start" }),
        150,
      );
      track(armyQ ? "join_link" : "q_link", { event: target.id });
      return;
    }
    setDeckIdx(Math.max(0, deck.findIndex(needsPick)));
    // Only once, when the player's picks have loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return (
    <div className="space-y-5">
      {challenger && (
        <p className="rounded-[22px] bg-rani px-5 py-4 font-display text-lg font-bold leading-snug text-white">
          {challenger.name} challenged you. Make your picks to see theirs.
        </p>
      )}

      {seasons.length > 1 && (
        <div
          className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]"
          role="tablist"
        >
          {seasons.map((ss) => (
            <button
              key={ss.id}
              role="tab"
              aria-selected={featured?.id === ss.id}
              onClick={() => {
                setTab(ss.id);
                setDeckIdx(0);
              }}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
                featured?.id === ss.id
                  ? "bg-ink text-violet"
                  : "bg-violet-2 text-ink hover:bg-violet-3"
              }`}
            >
              {ss.name}
            </button>
          ))}
        </div>
      )}

      {featured && (
        <div className="flex items-baseline justify-between gap-3 pt-1">
          <h1 className="font-display text-[1.75rem] font-extrabold leading-none tracking-[-0.035em]">
            {featured.name}
          </h1>
          {finaleLock && (
            <span
              suppressHydrationWarning
              className="shrink-0 text-xs font-bold text-marigold"
            >
              Finale in {timeLeft(finaleLock, now)}
            </span>
          )}
        </div>
      )}
      {featured && (
        <section
          aria-label="Leaderboard and fan armies"
          className="rounded-[20px] bg-violet-2 px-3.5 pb-2.5 pt-3"
        >
          <div className="flex items-center gap-2">
            <div className="flex shrink-0 rounded-full bg-violet-3/70 p-0.5 text-[11px] font-extrabold">
              {(
                [
                  ["players", "Players"],
                  ["armies", "Armies"],
                ] as const
              ).map(([k, name]) => (
                <button
                  key={k}
                  onClick={() => setTopView(k)}
                  className={`rounded-full px-2.5 py-1 ${topView === k ? "bg-ink text-violet" : "text-muted"}`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2 space-y-0.5">
            {topView === "players" ? (
              <>
                {top3.map((r, i) => (
                  <div
                    key={r.user_id}
                    className="flex items-center gap-2 py-0.5 text-[13px]"
                  >
                    <span
                      className={`w-5 font-display font-extrabold ${["text-marigold", "text-[#cfc2e8]", "text-[#d9906a]"][i]}`}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {r.display_name}
                      {r.is_guest && (
                        <span className="ml-1 text-[10px] font-bold text-muted">
                          guest
                        </span>
                      )}
                    </span>
                    <span className="font-display font-extrabold">
                      {r.points}
                    </span>
                  </div>
                ))}
                {myIdx !== 0 && (
                  <div className="flex items-center gap-2 rounded-lg bg-rani/15 px-1 py-0.5 text-[13px]">
                    <span className="w-5 font-display font-extrabold text-[#ff7cc0]">
                      {myIdx > 0 ? myIdx + 1 : "?"}
                    </span>
                    <span className="flex-1 font-semibold">You</span>
                    <span className="font-display font-extrabold">
                      {myBoardPts}
                    </span>
                  </div>
                )}
              </>
            ) : armyRows.length ? (
              armyRows
                .map((a, i) => ({ a, i }))
                .filter(
                  ({ a, i }) =>
                    i < 3 || a.id === myArmyId || (!signedIn && i < 6),
                )
                .map(({ a, i }) =>
                  !signedIn && i >= 3 && a.id !== myArmyId ? (
                    <div
                      key={a.id}
                      aria-hidden
                      className="flex items-center gap-2 py-1 text-[13px]"
                    >
                      <span className="w-5 font-display font-extrabold text-muted">
                        ?
                      </span>
                      <span className="flex-1">
                        <span className="block h-3 w-28 rounded-full bg-white/20 blur-[3px]" />
                      </span>
                      <span className="h-3 w-8 rounded-full bg-white/20 blur-[3px]" />
                    </div>
                  ) : (
                    <div
                      key={a.id}
                      className={`flex items-center gap-2 py-0.5 text-[13px] ${myArmyId === a.id ? "text-[#ff7cc0]" : ""}`}
                    >
                      <span className="w-5 font-display font-extrabold text-muted">
                        {!signedIn && i >= 3 ? "?" : i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold">
                        {a.label} Army
                        {myArmyId === a.id && (
                          <span
                            aria-label="Your army"
                            title="Your army"
                            className="ml-1.5"
                          >
                            ★
                          </span>
                        )}
                      </span>
                      <span className="font-display font-extrabold">
                        {!signedIn && i >= 3 ? (
                          <span className="text-[11px] font-bold text-marigold">
                            Save to see
                          </span>
                        ) : armyByPts ? (
                          `${a.pts}`
                        ) : (
                          ""
                        )}
                      </span>
                    </div>
                  ),
                )
            ) : (
              <p className="py-1 text-xs text-muted">
                Armies form when the winner pick opens.
              </p>
            )}
          </div>
          {topView === "armies" && !signedIn && armyRows.length > 3 ? (
            boardSave ? (
              <div className="mt-2">
                <SaveNudge
                  from="board_gate"
                  gate
                  title="Where's your favourite?"
                  body="Save your spot to see every army, its points and where yours ranks. Takes 10 seconds, your picks stay."
                  onDismiss={() => setBoardSave(false)}
                />
              </div>
            ) : (
              <button
                onClick={() => {
                  track("army_board_more", {
                    guest: true,
                    view: "armies",
                    inline: true,
                  });
                  setBoardSave(true);
                }}
                className="mt-2 block w-full rounded-xl bg-marigold px-3 py-2 text-center text-[13px] font-extrabold text-violet"
              >
                Where&apos;s your favourite? Save your spot to see ›
              </button>
            )
          ) : (
            <Link prefetch={false}
              href={
                topView === "players"
                  ? "/leaderboard"
                  : `/armies/${featured.slug}`
              }
              onClick={() =>
                track("army_board_more", { guest: !signedIn, view: topView })
              }
              className="mt-1.5 inline-block text-[11px] font-extrabold text-marigold underline-offset-2 hover:underline"
            >
              {topView === "players" ? "Full leaderboard ›" : "All armies ›"}
            </Link>
          )}
        </section>
      )}
      {featured && (fromAd || (ready && newHere)) && (
        <section
          aria-label="How it works"
          className="-mt-1 rounded-[20px] bg-violet-2 p-3"
        >
          <p className="font-display text-[1.2rem] font-extrabold leading-[1.08] tracking-[-0.02em]">
            Guess what happens on{" "}
            {/bigg boss/i.test(featured.name) ? "Bigg Boss" : featured.name}.{" "}
            <span className="text-marigold">Right guess = points.</span>
          </p>
          <ol className="mt-2.5 grid grid-cols-3 gap-1.5">
            {[
              ["Pick", "before the episode"],
              ["Episode airs", "picks lock"],
              ["Right?", "you get points"],
            ].map(([a, b], i) => (
              <li
                key={a}
                className="flex items-center gap-1.5 rounded-xl bg-[#1a0f3d] px-2 py-2"
              >
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-marigold font-display text-[11px] font-extrabold text-violet">
                  {i + 1}
                </span>
                <span className="text-[11px] font-extrabold leading-[1.15]">
                  {a}
                  <span className="block font-semibold text-muted">{b}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2.5 text-[12.5px] font-semibold leading-snug text-muted">
            🛡️ Your winner pick = your{" "}
            <strong className="text-ink">fan army</strong>, and your points push
            it up.{" "}
            <strong className="text-ink">
              Fewer fans pick it, more points.
            </strong>{" "}
            Free, no sign-up.
          </p>
        </section>
      )}

      {myArmyOutLabel && armyEvent && (
        <button
          onClick={() => {
            const i = deck.findIndex((e) => e.id === armyEvent.id);
            if (i >= 0) goTo(i);
            track("army_out_banner", { name: myArmyOutLabel });
          }}
          className="block w-full rounded-[18px] bg-rani px-4 py-3 text-left text-white"
        >
          <span className="block font-display text-lg font-extrabold leading-tight">
            {myArmyOutLabel} is out.
          </span>
          <span className="text-sm font-semibold opacity-90">
            Pick a new army to keep scoring for someone. Your points come with
            you.
          </span>
        </button>
      )}

      {!ready ? (
        <div
          aria-hidden
          className="h-[430px] animate-pulse rounded-[22px] bg-violet-2/50"
        />
      ) : deck.length > 0 && q ? (
        (() => {
          const locked = isLocked(q);
          const myPick = mine[q.id];
          const settled = q.status === "settled";
          const isPoll = pollIds.has(q.id);
          const yesNo = isYesNo(q);
          const counts = crowd[q.id] ?? {};
          const split = wholeShares(q.options.map((o) => counts[o.id] ?? 0));
          const showPct = (isPoll && !!myPick) || settled;
          const picks = Object.values(counts).reduce((a, n) => a + n, 0);
          const cut = q.title.indexOf(": ");
          const head =
            cut > 0
              ? q.title.slice(0, cut)
              : isPoll
                ? "Poll, no points"
                : ARMY_KINDS.has(q.kind)
                  ? "Your fan army pick"
                  : "";
          const ask =
            cut > 0
              ? q.title.slice(cut + 2).replace(/^./, (c) => c.toUpperCase())
              : q.title;
          const cols =
            yesNo ||
            q.options.length === 2 ||
            q.options.length === 4 ||
            q.options.some((o) => o.label.length > 13)
              ? "grid-cols-2"
              : "grid-cols-3";
          const status = settled
            ? "Result is in"
            : q.status === "void"
              ? "Cancelled, no points"
              : locked
                ? "Locked, result soon"
                : `Locks ${lockWhen(q.lock_at, now)} · ${timeLeft(q.lock_at, now)}`;
          return (
            <section
              aria-label="Questions"
              id="deck"
              data-q={q.id}
              className="scroll-mt-6 space-y-2.5"
            >
              {deck.length > 1 && (
                <div className="flex items-center gap-2.5">
                  <div className="flex flex-1 gap-1">
                    {deck.slice(0, 12).map((e, i) => (
                      <button
                        key={e.id}
                        aria-label={`Question ${i + 1}`}
                        onClick={() => goTo(i)}
                        className={`h-[5px] flex-1 rounded-full ${i === qIdx ? "bg-ink" : mine[e.id] ? "bg-marigold" : "bg-violet-3"}`}
                      />
                    ))}
                  </div>
                  <span className="shrink-0 text-xs font-extrabold text-muted">
                    {qIdx + 1} of {deck.length}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-[12.5px] font-extrabold">
                <span
                  suppressHydrationWarning
                  className={locked ? "text-muted" : "text-[#ff7cc0]"}
                >
                  {status}
                </span>
                {deck.length > 1 && (
                  <span className="text-muted">Swipe for next ›</span>
                )}
              </div>

              <div className="relative">
                {qIdx < deck.length - 1 && (
                  <>
                    <span
                      aria-hidden
                      className="absolute -right-1 bottom-6 top-6 w-6 rounded-r-[18px] bg-[#22134d]"
                    />
                    <span
                      aria-hidden
                      className="absolute bottom-3 right-2 top-3 w-6 rounded-r-[20px] bg-[#2b1a60]"
                    />
                  </>
                )}
                <div
                  className="relative mr-4 rounded-[22px] bg-violet-2 p-3.5 shadow-[0_10px_30px_rgba(0,0,0,0.3)]"
                  onTouchStart={(ev) => {
                    touchX.current = ev.touches[0]?.clientX ?? null;
                  }}
                  onTouchEnd={(ev) => {
                    const x0 = touchX.current;
                    touchX.current = null;
                    const x1 = ev.changedTouches[0]?.clientX;
                    if (x0 == null || x1 == null || Math.abs(x1 - x0) < 60)
                      return;
                    goTo(x1 < x0 ? qIdx + 1 : qIdx - 1);
                    track("deck_swipe", { dir: x1 < x0 ? "next" : "prev" });
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    {head ? (
                      <span className="truncate rounded-lg bg-violet-3 px-2.5 py-1 text-[11.5px] font-extrabold text-[#e7defa]">
                        {head}
                      </span>
                    ) : (
                      <span />
                    )}
                    {picks >= 20 && (
                      <span className="shrink-0 text-[11.5px] font-extrabold text-muted">
                        {picks} picks
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2.5 font-display text-[1.45rem] font-extrabold leading-[1.08] tracking-[-0.02em]">
                    {ask}
                  </h2>
                  {q.options.length > 12 && !locked && (
                    <input
                      value={optQuery}
                      onChange={(ev) => setOptQuery(ev.target.value)}
                      placeholder={`Search ${q.options.length} names`}
                      aria-label="Search names"
                      className="mt-3 w-full rounded-xl bg-[#1a0f3d] px-3.5 py-2.5 text-[14px] font-semibold text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-marigold"
                    />
                  )}
                  <div
                    className={`mt-3 grid gap-2 ${cols} ${cols === "grid-cols-2" ? "[&>*:last-child:nth-child(odd)]:col-span-2" : ""}`}
                  >
                    {[...q.options]
                      .filter(
                        (o) =>
                          !optQuery.trim() ||
                          o.label
                            .toLowerCase()
                            .includes(optQuery.trim().toLowerCase()) ||
                          mine[q.id]?.option_id === o.id,
                      )
                      .map((opt) => ({
                        opt,
                        i: q.options.indexOf(opt),
                        out: isOut(q, opt.id),
                      }))
                      .sort((a, b) => Number(a.out) - Number(b.out))
                      .map(({ opt, i, out }) => {
                        const selected = myPick?.option_id === opt.id;
                        const winner = q.winners.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            disabled={locked || out || busy === q.id}
                            onClick={() => pick(q, opt.id)}
                            aria-pressed={selected}
                            className={`relative overflow-hidden rounded-[14px] px-2 text-center font-extrabold leading-tight transition-colors ${
                              out ? "opacity-40 line-through decoration-2" : ""
                            } ${
                              yesNo
                                ? "min-h-[64px] font-display text-xl"
                                : "min-h-[56px] py-2.5 text-[14.5px]"
                            } ${
                              selected
                                ? "bg-marigold text-violet"
                                : "bg-[#1a0f3d] hover:bg-[#241449] disabled:hover:bg-[#1a0f3d]"
                            } ${winner ? "ring-[3px] ring-marigold ring-offset-2 ring-offset-violet-2" : ""} ${
                              settled && !winner && !selected
                                ? "opacity-50"
                                : ""
                            }`}
                          >
                            {showPct && (
                              <span
                                aria-hidden
                                className="absolute inset-y-0 left-0 bg-white/[0.08] transition-[width] duration-700"
                                style={{ width: `${split[i]}%` }}
                              />
                            )}
                            {selected && !showPct && (
                              <span
                                aria-hidden
                                className="absolute right-2 top-1.5 text-[11px]"
                              >
                                ✓
                              </span>
                            )}
                            <span className="relative block">{opt.label}</span>
                            {showPct && (
                              <span className="relative mt-0.5 block font-display text-[13px] font-extrabold opacity-80">
                                {split[i]}%
                              </span>
                            )}
                            {winner && (
                              <span className="relative mt-1 block text-[11px] font-extrabold text-marigold">
                                {selected ? "You called it" : "Result"}
                              </span>
                            )}
                            {out && (
                              <span className="relative mt-0.5 block text-[11px] font-extrabold no-underline">
                                Evicted
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                  <div className="space-y-2 px-1 pt-2.5 text-[13px] text-muted empty:hidden">
                    {changed === q.id && (
                      <p className="font-semibold text-marigold">
                        Pick changed
                      </p>
                    )}
                    {myPick && !locked && isOut(q, myPick.option_id) && (
                      <p className="font-semibold text-[#ff7cc0]">
                        {
                          q.options.find((o) => o.id === myPick.option_id)
                            ?.label
                        }{" "}
                        {roadies ? "is out of the game" : "is out of the house"}
                        . Pick again before it locks.
                      </p>
                    )}
                    {myPick &&
                      !isPoll &&
                      !settled &&
                      q.status !== "void" &&
                      !isOut(q, myPick.option_id) && (
                        <p className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Your pick:{" "}
                            <strong className="text-ink">
                              {
                                q.options.find((o) => o.id === myPick.option_id)
                                  ?.label
                              }
                            </strong>
                            {" · "}
                            <strong className="text-marigold">
                              +
                              {(myPick.tier_points ?? 75) *
                                (myPick.doubled ? 2 : 1)}{" "}
                              if right
                            </strong>
                          </span>
                          {signedIn && !locked && (
                            <button
                              onClick={() => toggleDouble(q)}
                              disabled={busy === q.id}
                              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ${
                                myPick.doubled
                                  ? "bg-marigold text-violet"
                                  : "border border-marigold/70 text-marigold"
                              }`}
                            >
                              <Flame size={12} />
                              {myPick.doubled ? "Doubled" : "Double down"}
                            </button>
                          )}
                        </p>
                      )}
                    {myPick && settled && !isPoll && (
                      <p>
                        {q.winners.includes(myPick.option_id) ? (
                          <strong className="text-marigold">
                            You called it.
                          </strong>
                        ) : (
                          <>
                            <strong className="text-ink">Missed.</strong> It was{" "}
                            {q.options
                              .filter((o) => q.winners.includes(o.id))
                              .map((o) => o.label)
                              .join(" and ")}
                            . +5 for playing.
                          </>
                        )}
                      </p>
                    )}
                    {challenger && (
                      <p>
                        {theirs[q.id]
                          ? `${challenger.name} picked ${theirs[q.id]}.`
                          : myPick
                            ? `${challenger.name} hasn't picked this one yet.`
                            : `Pick to see ${challenger.name}'s call.`}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  onClick={() => goTo(qIdx - 1)}
                  disabled={qIdx === 0}
                  aria-label="Previous question"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-violet-2 font-display text-2xl font-extrabold text-muted disabled:opacity-40"
                >
                  ‹
                </button>
                <p className="text-center text-[13px] font-semibold leading-snug text-muted">
                  {myPick
                    ? "Picked. Tap › for the next one"
                    : locked
                      ? "Tap › to see the next one"
                      : "Pick one, or tap › to skip"}
                </p>
                <button
                  onClick={() => {
                    goTo(qIdx + 1);
                    track("next_pick", { from: q.id });
                  }}
                  disabled={qIdx >= deck.length - 1 && !shortDeck}
                  aria-label="Next question"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink font-display text-2xl font-extrabold text-violet disabled:opacity-40"
                >
                  ›
                </button>
              </div>
            </section>
          );
        })()
      ) : (
        <p className="rounded-[26px] bg-violet-2 p-8 text-center text-muted">
          No picks are open right now. The next one goes up before the next
          eviction.
        </p>
      )}

      {ready && openDeck.length > 0 && results.length > 0 && (
        <section
          aria-label="Results"
          className="rounded-[20px] bg-violet-2 px-3.5 py-2.5"
        >
          <h2 className="text-[12px] font-extrabold text-muted">
            Latest results
          </h2>
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {results.slice(0, 3).map((e) => {
              const p = mine[e.id];
              const right = !!p && e.winners.includes(p.option_id);
              const answer = e.options
                .filter((o) => e.winners.includes(o.id))
                .map((o) => o.label)
                .join(" and ");
              return (
                <li
                  key={e.id}
                  className="flex items-center gap-2 py-1.5 text-[12.5px]"
                >
                  <span
                    aria-hidden
                    className={`w-4 shrink-0 text-center font-extrabold ${!p ? "text-muted" : right ? "text-[#4ade80]" : "text-muted"}`}
                  >
                    {!p ? "·" : right ? "✓" : "✗"}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {e.title}
                  </span>
                  <span className="shrink-0 font-extrabold">{answer}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <DleTeaser from="show" />

      <p className="text-center text-[11px] text-muted/80">
        <Link prefetch={false}
          href="/how-to-play"
          className="font-bold text-ink underline underline-offset-4"
        >
          How to play
        </Link>{" "}
        · Fan predictions. Not the official show, channel or vote.
      </p>

      {joinAsk &&
        q &&
        ARMY_KINDS.has(q.kind) &&
        (() => {
          const opt = q.options.find((o) => o.id === joinAsk);
          if (!opt || !featured) return null;
          const current = mine[q.id]?.option_id;
          const currentLabel =
            current && current !== joinAsk
              ? q.options.find((o) => o.id === current)?.label
              : undefined;
          return (
            <div
              className="fixed inset-0 z-40 flex items-end justify-center"
              role="dialog"
              aria-modal="true"
              aria-label="Join this army"
            >
              <button
                aria-label="Close"
                onClick={() => setJoinAsk(null)}
                className="absolute inset-0 bg-black/60"
              />
              <div className="relative w-full max-w-[34rem] space-y-3 rounded-t-[28px] bg-[#fbf4ff] px-5 pb-6 pt-2.5 text-[#1c1042] motion-safe:animate-[sheetup_.25s_ease-out]">
                <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-black/15" />
                <p className="text-[13px] font-bold text-[#6b5a99]">
                  {currentLabel
                    ? `Switching from ${currentLabel} Army`
                    : "Join the fan army"}
                </p>
                <p className="font-display text-[1.75rem] font-extrabold leading-none tracking-[-0.03em]">
                  {opt.label} Army
                </p>
                <p className="text-[15px] leading-snug">
                  You&apos;re backing <strong>{opt.label}</strong> to win{" "}
                  {featured.name}. From now on, every point you score on{" "}
                  {featured.name} also goes to {opt.label} Army and pushes them
                  up the army leaderboard.
                  {currentLabel
                    ? ` Your points move with you from ${currentLabel} Army.`
                    : ""}
                </p>
                {!currentLabel && (
                  <p className="rounded-2xl bg-marigold px-3.5 py-2.5 font-display text-[15px] font-extrabold">
                    +25 points just for joining
                  </p>
                )}
                <div className="flex gap-2.5">
                  <button
                    onClick={() => {
                      setJoinAsk(null);
                      track("join_cancel", { army: opt.label });
                    }}
                    className="min-h-[54px] flex-1 rounded-2xl border-2 border-[#1c1042] font-display text-[15px] font-extrabold"
                  >
                    Pick someone else
                  </button>
                  <button
                    disabled={busy === q.id}
                    onClick={async () => {
                      track("join_confirm", { army: opt.label });
                      const ok = await pick(q, opt.id);
                      if (ok) {
                        // Make sure the joining bonus lands before we leave the page.
                        await supabase
                          .rpc("claim_bonus", {
                            p_kind: "army",
                            p_ref: q.season_id,
                          })
                          .then(
                            () => undefined,
                            () => undefined,
                          );
                        setPickSheet(null);
                        setJoinAsk(null);
                        window.location.href = `/armies/${featured.slug}/${opt.id}?joined=1`;
                      }
                    }}
                    className="min-h-[54px] flex-1 rounded-2xl bg-rani font-display text-[16px] font-extrabold text-white disabled:opacity-60"
                  >
                    Join {opt.label} Army
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {sheet && sheetEvent && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Pick locked in"
        >
          <button
            aria-label="Close"
            onClick={() => setPickSheet(null)}
            className="absolute inset-0 bg-black/60"
          />
          <div className="relative w-full max-w-[34rem] space-y-3 rounded-t-[28px] bg-[#fbf4ff] px-5 pb-6 pt-2.5 text-[#1c1042] motion-safe:animate-[sheetup_.25s_ease-out]">
            <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-black/15" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-bold text-[#6b5a99]">
                  {sheet.kicker}
                </p>
                <p className="font-display text-[1.75rem] font-extrabold leading-none tracking-[-0.03em]">
                  {sheet.big}
                </p>
              </div>
              <span
                className={`mt-1 shrink-0 -rotate-3 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                  sheet.tier === "dark"
                    ? "bg-rani text-white"
                    : sheet.tier === "leader"
                      ? "bg-[#3d2a74] text-[#fbf4ff]"
                      : "bg-[#1c1042] text-marigold"
                }`}
              >
                {sheet.tag}
              </span>
            </div>
            <p className="text-[15px] leading-snug">{sheet.body}</p>
            {bonus.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {bonus.map((b) => (
                  <span
                    key={b}
                    className="rounded-full bg-marigold px-3 py-1 font-display text-[13px] font-extrabold text-[#1c1042]"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}
            {ARMY_KINDS.has(sheetEvent.kind) && featured && (
              <Link prefetch={false}
                href={`/armies/${featured.slug}/${sheetPick?.option_id}`}
                className="-mt-1 block text-[13px] font-bold text-[#1c1042] underline underline-offset-4"
              >
                See {sheet.label} Army
              </Link>
            )}
            <div className="flex items-baseline justify-between rounded-2xl bg-[#efe6fb] px-3.5 py-3">
              <span className="text-[13px] font-extrabold">
                If you&apos;re right{" "}
                <span className="font-semibold text-[#6b5a99]">
                  (+5 either way)
                </span>
              </span>
              <span className="font-display text-[1.4rem] font-extrabold text-rani">
                +
                {signedIn
                  ? sheet.pts * (sheetPick?.doubled ? 2 : 1)
                  : Math.round(sheet.pts / 2)}
              </span>
            </div>
            {!signedIn && (
              <p className="-mt-1 text-center text-[13px] font-semibold text-[#6b5a99]">
                Guest = half points. Signed in, this pick is worth +{sheet.pts}.
              </p>
            )}
            {refBonus && (
              <p className="rounded-2xl bg-[#ffd166] px-3 py-2.5 text-center font-display text-[15px] font-extrabold text-[#3b0a45]">
                Dost ke link se aaya: tujhe aur tere dost ko +25
              </p>
            )}
            {waFirst && (
              <FollowRow
                from="sheet_first"
                big
                guest={!signedIn}
                inApp={inApp}
              />
            )}
            <div className="flex gap-2.5">
              {origin && (
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(sheet.shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    track("pick_wa", { event: sheetEvent.id, from: "sheet" })
                  }
                  className="flex min-h-[54px] flex-1 flex-col items-center justify-center rounded-2xl border-2 border-[#1c1042] px-2 text-center leading-tight text-[#1c1042]"
                >
                  <span className="font-display text-[15px] font-extrabold">
                    {sheet.shareLabel}
                  </span>
                  <span className="text-[11.5px] font-bold text-[#6b5a99]">
                    you both get +25
                  </span>
                </a>
              )}
              <button
                onClick={() => {
                  goNext();
                  track("sheet_next", { event: sheetEvent.id });
                }}
                className="min-h-[54px] flex-1 rounded-2xl bg-rani font-display text-[16px] font-extrabold text-white"
              >
                Next ›
              </button>
            </div>
            {pushAsk ? (
              <button
                onClick={() => askPush(sheetEvent.id)}
                disabled={pushState === "busy"}
                className="w-full text-center text-[13px] font-bold text-[#1c1042] underline underline-offset-4"
              >
                Notify me when the result is in
              </button>
            ) : pushState === "on" ? (
              <p className="text-center text-[13px] text-[#6b5a99]">
                Notifications on. We&apos;ll ping you with the result.
              </p>
            ) : null}
            {!waFirst && (
              <FollowRow from="sheet" guest={!signedIn} inApp={inApp} />
            )}
            {pickedCount === 3 && (
              <Link prefetch={false}
                href="/quiz?s=sheet"
                onClick={() => track("quiz_teaser", { from: "sheet" })}
                className="block text-center text-[13px] font-bold text-[#1c1042] underline underline-offset-4"
              >
                Bonus: aaj ka quiz khel, 5 sawaal, extra points ›
              </Link>
            )}
            {!signedIn && pickedCount === 3 && nudgeThird ? (
              <SaveNudge
                from="third_pick"
                tone="light"
                title="3 picks done. Save your spot."
                body={(() => {
                  const army = armyRows.find((a) => a.id === myArmyId)?.label;
                  return army
                    ? `You're in ${army} Army. Guests get half points and can't see their army rank. Save your spot so you can come back tomorrow.`
                    : "Guests get half points and lose their picks if the browser clears. Save your spot so you can come back tomorrow.";
                })()}
                onDismiss={() => setNudgeThird(false)}
              />
            ) : (
              !signedIn && (
                <p className="text-center text-[13px] text-[#6b5a99]">
                  <button
                    onClick={() => {
                      setPickSheet(null);
                      setSheetOpen(true);
                      track("stakes_signin", {
                        event: sheetEvent.id,
                        from: "sheet",
                      });
                    }}
                    className="font-bold text-[#1c1042] underline underline-offset-4"
                  >
                    Sign in for full points
                  </button>{" "}
                  and keep your picks safe.
                </p>
              )
            )}
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-2xl bg-rani/20 p-4 text-sm font-semibold text-ink"
        >
          {error}
        </p>
      )}

      {ready &&
        pickedCount > 0 &&
        !signedIn &&
        reveal.length === 0 &&
        !sheetOpen &&
        !pickSheet && (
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
                {atStake > 0
                  ? t.barStakes(atStake)
                  : t.sheetTitle(pickedCount !== 1)}
              </span>
              <span className="shrink-0 rounded-full bg-violet px-3 py-1.5 text-sm font-bold text-ink">
                {t.sheetButton.split(" ").slice(0, 3).join(" ")}
              </span>
            </button>
          </>
        )}

      {ready &&
        pickedCount > 0 &&
        !signedIn &&
        reveal.length === 0 &&
        sheetOpen && (
          <>
            <div className="h-60" aria-hidden />
            <section className="fixed inset-x-0 bottom-0 z-20 mx-auto max-h-[88dvh] max-w-[34rem] space-y-3 overflow-y-auto rounded-t-[28px] bg-marigold px-6 pb-6 pt-5 text-violet shadow-[0_-12px_40px_rgba(20,8,50,0.45)]">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-[1.45rem] font-extrabold leading-tight tracking-[-0.02em]">
                  {atStake > 0
                    ? t.sheetStakes(atStake)
                    : t.sheetTitle(pickedCount !== 1)}
                </h2>
                <button
                  onClick={() => setSheetOpen(false)}
                  aria-label="Close"
                  className="-mr-2 shrink-0 px-2 text-2xl font-bold leading-none"
                >
                  ×
                </button>
              </div>
              <p className="text-sm font-medium leading-snug">
                {t.sheetBody(pickedCount !== 1, myWinnerLabel)}
              </p>
              <ul className="space-y-1 rounded-2xl bg-violet/10 px-3.5 py-2.5 text-[13px] font-semibold leading-snug">
                <li>✕ Half points on every pick</li>
                <li>
                  ✕ Picks live only in this browser. Clear it or open Andaaza
                  from another app and they&apos;re gone
                </li>
                <li>✕ No result emails, and no playing from another phone</li>
                <li>✓ Sign in and your past guest points double</li>
              </ul>
              <a
                href={BRAND.whatsappChannel}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("wa_channel", { from: "kaccha_sheet" })}
                className="block rounded-full bg-[#25D366] px-4 py-2.5 text-center text-sm font-bold text-[#0b2e17]"
              >
                Get results on the WhatsApp channel
              </a>
              <label className="flex items-center gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={adult}
                  onChange={(e) => setAdult(e.target.checked)}
                  className="h-5 w-5 accent-violet"
                />
                <span>
                  I&apos;m 18 or older and agree to the{" "}
                  <Link prefetch={false} href="/terms" className="underline">
                    terms
                  </Link>
                </span>
              </label>
              {error && <p className="text-sm font-bold text-rani">{error}</p>}
              {inApp || useUsername ? (
                <>
                  {/* Inside Instagram and other app browsers Google sign-in is blocked, so a username comes first. */}
                  <UsernameAuth adult={adult} />
                  <button
                    onClick={inApp ? lockIn : () => setUseUsername(false)}
                    className="w-full text-sm font-semibold opacity-80 underline underline-offset-4"
                  >
                    {inApp
                      ? "Use Google instead (opens Chrome)"
                      : "Use Google instead"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={lockIn}
                    className="w-full rounded-full bg-violet px-5 py-3.5 font-display text-lg font-bold text-ink"
                  >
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
            className={`w-full max-w-[30rem] space-y-3 rounded-[26px] p-5 ${
              revealAllWrong ? "bg-violet-3 text-ink" : "bg-rani text-white"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-display text-[2rem] font-extrabold leading-[0.95] tracking-[-0.03em]">
                {revealAllRight
                  ? "You called it."
                  : revealAllWrong
                    ? "Missed this time."
                    : "Results are in."}
              </p>
              <span
                className={`stamp mt-1 shrink-0 rounded-lg border-[3px] px-2.5 py-0.5 font-display text-xl font-extrabold ${
                  revealPoints >= 0
                    ? "border-marigold text-marigold"
                    : "border-white/60 text-white/80"
                }`}
              >
                {revealPoints >= 0 ? `+${revealPoints}` : revealPoints}
              </span>
            </div>

            <ul className="space-y-1.5">
              {reveal.map((r) => (
                <li
                  key={r.pick_id}
                  className="flex items-center gap-3 rounded-[14px] bg-black/15 px-3 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-semibold leading-snug opacity-85">
                      {r.event_title}
                    </span>
                    <span className="block font-display text-base font-bold">
                      {r.option_label}
                      {r.doubled && (
                        <span className="ml-2 text-sm text-marigold">x2</span>
                      )}
                    </span>
                    {r.is_correct && revealShare[r.pick_id] !== undefined && (
                      <span className="block text-xs font-semibold opacity-85">
                        {revealShare[r.pick_id] <= 30
                          ? `Only ${revealShare[r.pick_id]}% of fans said this`
                          : `${revealShare[r.pick_id]}% of fans said this too`}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right font-display text-lg font-extrabold">
                    {r.is_correct
                      ? `+${r.points ?? 0}`
                      : r.points && r.points < 0
                        ? r.points
                        : "+5"}
                  </span>
                </li>
              ))}
            </ul>

            {rank.now && (
              <p className="flex items-baseline gap-2 text-sm font-semibold">
                <span className="font-display text-xl font-extrabold">
                  #{rank.now}
                </span>
                <span>
                  overall
                  {rank.before && rank.before > rank.now
                    ? `, up ${rank.before - rank.now} since last time`
                    : rank.before && rank.before < rank.now
                      ? `, down ${rank.now - rank.before}`
                      : ""}
                </span>
                <Link prefetch={false}
                  href="/leaderboard"
                  onClick={closeReveal}
                  className="ml-auto text-sm underline underline-offset-4 opacity-85"
                >
                  Leaderboard
                </Link>
              </p>
            )}

            {stats && stats.streak > 0 && (
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="text-marigold">
                  <Flame />
                </span>
                {stats.streak} correct {stats.streak === 1 ? "call" : "calls"}{" "}
                in a row
                {stats.streak >= stats.best_streak && stats.streak > 1
                  ? ". Your best yet."
                  : "."}
              </p>
            )}

            {featured &&
              myArmyId &&
              revealPoints > 0 &&
              (() => {
                const i = armyRows.findIndex((a) => a.id === myArmyId);
                const mineA = armyRows[i];
                if (!mineA) return null;
                const ahead = i > 0 ? armyRows[i - 1] : null;
                return (
                  <Link prefetch={false}
                    href={`/armies/${featured.slug}/${mineA.id}`}
                    onClick={closeReveal}
                    className="block rounded-[14px] bg-black/15 px-3 py-2 text-[13px] font-semibold leading-snug"
                  >
                    Your {revealPoints} points also went to{" "}
                    <strong>{mineA.label} Army</strong>
                    {!signedIn && i >= 3
                      ? ". Save your spot to see where it ranks."
                      : `, now #${i + 1}.${ahead ? ` ${Math.max(0, ahead.pts - mineA.pts) + 1} more to catch ${ahead.label} Army.` : " Top of the table."}`}
                  </Link>
                );
              })()}

            {!signedIn ? (
              <SaveNudge
                from="reveal"
                dismissable={false}
                title={
                  revealPoints > 0
                    ? `+${revealPoints} at half points`
                    : "Save your points"
                }
                body="You played as a guest, so you got half. Save your spot to get full points and see your army rank."
              />
            ) : (
              bestReveal && (
                <Link prefetch={false}
                  href={`/p/${bestReveal.pick_id}`}
                  onClick={closeReveal}
                  className="block rounded-full bg-white px-5 py-3 text-center font-display text-base font-bold text-rani"
                >
                  {t.revealProof}
                </Link>
              )
            )}

            <button
              onClick={closeReveal}
              className="w-full rounded-full py-2 text-sm font-bold opacity-85"
            >
              {unpicked > 0 ? `Next: ${unpicked} left to pick` : "Continue"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Result reminder: Instagram (same app for most players) and the WhatsApp channel, side by side.
function FollowRow({
  from,
  big,
  guest,
  inApp,
}: {
  from: string;
  big?: boolean;
  guest: boolean;
  inApp: boolean;
}) {
  const pill = `flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#efe6fb] px-2 text-center font-display font-extrabold text-[#1c1042] ${big ? "py-3 text-[15px]" : "py-2.5 text-[14px]"}`;
  return (
    <div className="space-y-1.5">
      <p className="text-center text-[13px] font-bold text-[#6b5a99]">
        Get the result first. Follow us on
      </p>
      <div className="flex gap-2.5">
        <a
          href={`https://instagram.com/${BRAND.instagram}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("ig_follow", { from, guest, inapp: inApp })}
          className={pill}
        >
          <span
            aria-hidden
            className="h-2.5 w-2.5 rounded-full bg-[linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)]"
          />
          Instagram
        </a>
        <a
          href={BRAND.whatsappChannel}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("wa_channel", { from, guest, inapp: inApp })}
          className={pill}
        >
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-[#25d366]" />
          WhatsApp
        </a>
      </div>
    </div>
  );
}
