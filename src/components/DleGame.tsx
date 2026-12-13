"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { track } from "@/lib/client-actions";

type Person = { id: number; name: string; season: number };
type Hit = "g" | "y" | "x";
type Row = {
  id: number;
  name: string;
  season: number;
  season_hit: Hit;
  season_dir: "up" | "down" | "";
  result: string;
  result_hit: Hit;
  work: string;
  work_hit: Hit;
  gender: string;
  gender_hit: Hit;
  correct: boolean;
};
type State = {
  number: number;
  guesses: Row[];
  solved: boolean;
  done: boolean;
  hint: boolean;
  hint_season: number | null;
  points: number | null;
  answer: { name: string; season: number; result: string; work: string } | null;
  played: number;
  solved_pct: number | null;
  rank: number | null;
  guest: boolean;
  next_at: string;
  error?: string;
};
type Streak = { streak: number; active_today: boolean; saver_left: boolean };

const LADDER = [30, 25, 20, 15, 10, 5];
const SHOW_CROWD_FROM = 100; // hide crowd numbers until they're worth showing

function cellClass(hit: Hit) {
  return hit === "g" ? "bg-[#16a34a] text-white" : hit === "y" ? "bg-[#d39a00] text-white" : "bg-[#3d2a74] text-muted";
}
function emoji(hit: Hit) {
  return hit === "g" ? "🟩" : hit === "y" ? "🟨" : "⬛";
}
function countdown(to: string, now: number) {
  const s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}
function bonusFor(streak: number) {
  return streak > 1 ? Math.min(3 * (streak - 1), 21) : 0;
}

export default function DleGame() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [people, setPeople] = useState<Person[]>([]);
  const [state, setState] = useState<State | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const refreshMe = useCallback(async () => {
    const [{ data: st }, { data: stats }] = await Promise.all([supabase.rpc("my_streak"), supabase.rpc("get_my_stats")]);
    const s = (st as Streak[] | null)?.[0];
    if (s) setStreak(s);
    const p = (stats as { points: number }[] | null)?.[0];
    if (p) setTotal(Number(p.points));
  }, [supabase]);

  useEffect(() => {
    void (async () => {
      const [{ data: list }, { data: st }] = await Promise.all([supabase.rpc("dle_people_list"), supabase.rpc("dle_state")]);
      setPeople((list ?? []) as Person[]);
      setState(st as State);
      const { data: sess } = await supabase.auth.getSession();
      if (sess.session) await refreshMe();
      track("dle_open", {});
    })();
  }, [supabase, refreshMe]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function ensureSession() {
    const { data: sess } = await supabase.auth.getSession();
    if (sess.session) return true;
    const { error: e } = await supabase.auth.signInAnonymously();
    return !e;
  }

  async function guess(p: Person) {
    if (busy || !state || state.done) return;
    setBusy(true);
    setError(null);
    try {
      if (!(await ensureSession())) throw new Error("Couldn't start. Try again.");
      const { data, error: e } = await supabase.rpc("dle_guess", { p_person: p.id });
      if (e) throw new Error(e.message);
      const next = data as State;
      setState(next);
      setQ("");
      track("dle_guess", { n: next.guesses.length });
      if (next.done) track(next.solved ? "dle_solved" : "dle_failed", { n: next.guesses.length });
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function takeHint() {
    if (busy || !state || state.done || state.hint) return;
    setBusy(true);
    try {
      if (!(await ensureSession())) throw new Error("Couldn't start. Try again.");
      const { data, error: e } = await supabase.rpc("dle_use_hint");
      if (e) throw new Error(e.message);
      setState(data as State);
      track("dle_hint", {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (!state) return <p className="pt-10 text-center text-muted">Loading…</p>;
  if (state.error) return <p className="pt-10 text-center text-muted">Aaj ka puzzle abhi ready nahi hai. Thodi der mein aao.</p>;

  const tries = state.guesses.length;
  const guessed = new Set(state.guesses.map((g) => g.id));
  const prize = Math.max(0, (LADDER[Math.min(tries, 5)] ?? 0) - (state.hint ? 5 : 0));
  const matches = q.trim().length
    ? people.filter((p) => !guessed.has(p.id) && p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6)
    : [];
  const s = streak?.streak ?? 0;
  const todayStreak = streak?.active_today ? s : s + 1;
  const bonusToday = bonusFor(todayStreak);
  const crowd = state.played >= SHOW_CROWD_FROM;

  const shareText = [
    `Bigg Boss-dle #${state.number} · ${state.solved ? `${tries}/6` : "X/6"}${s > 1 ? ` 🔥${s}` : ""}`,
    ...state.guesses.map((g) => [g.season_hit, g.result_hit, g.work_hit, g.gender_hit].map(emoji).join("")),
    "Tu kitne mein pakdega?",
    "andaaza.in/dle?s=dle_share",
  ].join("\n");

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between">
        <span className="rounded-full border-[1.5px] border-[#ff8a3d] bg-[#ff7828]/15 px-3 py-1 text-[13px] font-black text-[#ffb37a]">
          🔥 {s > 0 ? `Day ${s}` : "Streak shuru karo"}
        </span>
        {total !== null && (
          <span className="rounded-full bg-violet-2 px-3 py-1 text-[13px] font-black">
            Aaj tak <span className="text-marigold">{total}</span> pts
          </span>
        )}
      </div>

      {!state.done && tries === 0 && (
        <section className="relative overflow-hidden rounded-[24px] bg-[linear-gradient(180deg,#ff2d95,#241552)] px-4 pb-4 pt-5 text-center">
          <svg viewBox="0 0 200 150" className="mx-auto h-[150px]" aria-hidden>
            <defs>
              <radialGradient id="dlesp" cx=".5" cy="0" r="1">
                <stop offset="0" stopColor="#fff" stopOpacity=".8" />
                <stop offset=".6" stopColor="#fff" stopOpacity="0" />
              </radialGradient>
            </defs>
            <polygon points="75,0 125,0 165,150 35,150" fill="url(#dlesp)" />
            <rect x="62" y="10" width="76" height="130" rx="6" fill="#14062a" stroke="#ffd166" strokeWidth="4" />
            <g transform="translate(100,80) scale(.7)" fill="#2a0f4a">
              <path d="M-42,100 C-42,52 -28,38 0,37 C28,38 42,52 42,100 Z" />
              <rect x="-8" y="14" width="16" height="26" rx="5" />
              <ellipse cx="0" cy="0" rx="16" ry="19" />
            </g>
            <text x="100" y="66" textAnchor="middle" fontWeight="800" fontSize="40" fill="#ffd166" stroke="#2a0a3d" strokeWidth="3">
              ?
            </text>
          </svg>
          <p className="mt-2 text-[11px] font-black tracking-[0.14em] text-marigold">BIGG BOSS-DLE #{state.number}</p>
          <h1 className="font-display text-[1.9rem] font-extrabold leading-none tracking-[-0.03em]">Aaj ka mystery housemate kaun?</h1>
          <p className="mt-2 text-[13px] font-semibold text-muted">Har season ke winners aur runners-up mein se ek. 6 tries.</p>
        </section>
      )}

      {!state.done && (
        <>
          <div className="flex gap-1.5">
            {LADDER.map((pts, i) => (
              <span
                key={pts}
                className={`flex-1 rounded-[10px] py-1.5 text-center font-display text-base font-extrabold ${
                  i < tries ? "bg-violet-2 opacity-30 line-through" : i === tries ? "bg-[linear-gradient(180deg,#ffe08a,#ffb627)] text-[#3b0a45]" : "bg-violet-2"
                }`}
              >
                {pts}
                <span className="block text-[9px] font-extrabold opacity-75">{i === 0 ? "1st try" : `${i + 1}${i === 1 ? "nd" : i === 2 ? "rd" : "th"}`}</span>
              </span>
            ))}
          </div>
          <p className="text-center text-[13px] font-bold text-muted">
            {tries === 0 ? (
              <>Jitni jaldi pakdo, utne zyada points. {bonusToday > 0 && <span className="text-[#ffb37a]">+{bonusToday} streak bonus aaj.</span>}</>
            ) : (
              <>
                Abhi pakdo toh <span className="text-marigold">+{prize}</span>. Galat guess pe {Math.max(0, (LADDER[tries + 1] ?? 0) - (state.hint ? 5 : 0))} reh jayenge.
              </>
            )}
          </p>

          <div className="relative">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Housemate ka naam likho…"
              disabled={busy}
              className="h-12 w-full rounded-[14px] border-2 border-marigold bg-violet-2 px-4 text-[15px] text-ink placeholder:text-muted focus:outline-none"
              aria-label="Guess a housemate"
            />
            {matches.length > 0 && (
              <ul className="absolute inset-x-0 top-[52px] z-10 overflow-hidden rounded-[14px] bg-ink text-violet shadow-xl">
                {matches.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => guess(p)} disabled={busy} className="flex w-full items-baseline gap-2 border-b border-[#e6dcf6] px-4 py-2.5 text-left text-sm font-bold">
                      {p.name}
                      <span className="text-xs font-semibold text-[#6b5a99]">BB{p.season}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {error && <p className="text-center text-sm font-bold text-rani">{error}</p>}
        </>
      )}

      {tries > 0 && (
        <div>
          <div className="grid grid-cols-[1.5fr_repeat(4,1fr)] gap-1 text-center text-[9px] font-black tracking-[0.04em] text-muted">
            <span className="pl-2 text-left">HOUSEMATE</span>
            <span>SEASON</span>
            <span>RESULT</span>
            <span>WORK</span>
            <span>M/F</span>
          </div>
          {state.guesses.map((g) => (
            <div key={g.id} className="mt-1.5 grid grid-cols-[1.5fr_repeat(4,1fr)] gap-1">
              <span className="flex h-12 items-center rounded-[10px] bg-violet-2 px-2 font-display text-[12.5px] font-extrabold leading-tight">{g.name}</span>
              <span className={`flex h-12 flex-col items-center justify-center rounded-[10px] text-[12px] font-extrabold ${cellClass(g.season_hit)}`}>
                {g.season}
                {g.season_dir && <span className="text-[13px] leading-none">{g.season_dir === "up" ? "↑" : "↓"}</span>}
              </span>
              <span className={`flex h-12 items-center justify-center rounded-[10px] text-[11px] font-extrabold ${cellClass(g.result_hit)}`}>{g.result}</span>
              <span className={`flex h-12 items-center justify-center rounded-[10px] text-center text-[11px] font-extrabold leading-tight ${cellClass(g.work_hit)}`}>{g.work}</span>
              <span className={`flex h-12 items-center justify-center rounded-[10px] text-[12px] font-extrabold ${cellClass(g.gender_hit)}`}>{g.gender}</span>
            </div>
          ))}
          {!state.done &&
            Array.from({ length: 6 - tries }, (_, i) => <div key={i} className="mt-1.5 h-12 rounded-[10px] border-2 border-dashed border-violet-3" />)}
        </div>
      )}

      {!state.done && (
        <div className="space-y-2">
          {state.hint ? (
            <p className="rounded-[14px] border-2 border-violet-3 px-3 py-2.5 text-center text-[13px] font-bold">
              💡 Mystery housemate is from <span className="text-marigold">Season {state.hint_season}</span>
            </p>
          ) : (
            <button onClick={takeHint} disabled={busy} className="w-full rounded-[14px] border-2 border-violet-3 px-3 py-2.5 text-[13px] font-bold">
              💡 Season dikhao <span className="text-muted">(costs 5 pts)</span>
            </button>
          )}
          <p className="text-center text-xs text-muted">🟩 match · 🟨 season within 2 · ↑↓ which way the season is</p>
        </div>
      )}

      {state.done && (
        <section className="space-y-3">
          <div className="text-center">
            <p className="text-[12px] font-black tracking-[0.14em] text-marigold">
              {state.solved ? `SAHI PAKDA 🎯 ${tries === 1 ? "1ST TRY" : `${tries} TRIES`}` : "AAJ NAHI HUA 😬"}
            </p>
            <p className="mt-1 font-display text-[2rem] font-extrabold leading-none tracking-[-0.03em]">{state.answer?.name}</p>
            <p className="mt-1 text-sm text-muted">
              BB{state.answer?.season} {state.answer?.result} · {state.answer?.work}
            </p>
          </div>
          <div className="rounded-[20px] bg-ink p-4 text-violet">
            <div className="flex justify-between py-0.5 text-sm font-bold">
              <span>{state.solved ? `Pakda in ${tries} ${tries === 1 ? "try" : "tries"}` : "Not solved"}</span>
              <span>+{state.points ?? 0}</span>
            </div>
            {streak && streak.active_today && bonusFor(streak.streak) > 0 && (
              <div className="flex justify-between py-0.5 text-sm font-bold">
                <span>🔥 Day {streak.streak} streak bonus</span>
                <span>+{state.guest ? Math.round(bonusFor(streak.streak) / 2) : bonusFor(streak.streak)}</span>
              </div>
            )}
            {state.guest && <p className="pt-1 text-xs font-semibold text-[#6b5a99]">Guest = half points. Sign in for full.</p>}
            {state.solved && state.rank && crowd && (
              <p className="mt-2 text-center text-xs font-bold text-[#6b5a99]">
                #{state.rank} of {state.played} aaj{state.solved_pct !== null ? ` · ${state.solved_pct}% ne pakda` : ""}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 rounded-[16px] border-[1.5px] border-[#ff8a3d] bg-[#ff7828]/15 px-4 py-3">
            <span className="text-3xl">🔥</span>
            <p className="text-[13px] font-semibold text-[#ffd2b0]">
              <span className="block font-display text-base font-extrabold text-white">
                Kal aana, Day {s + 1} = +{bonusFor(s + 1)} bonus
              </span>
              Miss kiya toh streak zero.{streak?.saver_left ? " Is hafte ek free streak-saver bacha hai." : ""}
            </p>
          </div>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("dle_share", { solved: state.solved, n: tries })}
            className="block rounded-[16px] bg-[#25d366] py-3 text-center font-display text-base font-extrabold text-[#0b2b17]"
          >
            Dosto ko challenge karo
          </a>
          <Link
            href="/play/bigg-boss-20?s=dle"
            onClick={() => track("dle_to_picks", {})}
            className="block rounded-[16px] bg-[linear-gradient(180deg,#ffe08a,#ffb627)] py-3 text-center font-display text-base font-extrabold text-[#3b0a45] shadow-[0_4px_0_#b8730a]"
          >
            Ab aaj ka andaaza lagao ›
          </Link>
          <p className="text-center text-xs font-bold text-muted">Naya housemate in {countdown(state.next_at, now)}</p>
        </section>
      )}
    </div>
  );
}
