"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";
import { MIN_SAMPLE, formatIST, initials, isLocked, type GameEvent } from "@/lib/types";
import ShareButtons from "@/components/ShareButtons";
import { reminderUrl, signInWithGoogle, track } from "@/lib/client-actions";

type Props = {
  events: GameEvent[];
  seasonName: string;
  challenger?: { id: string; name: string } | null;
};

type MyPick = { id: string; option_id: string };
type CrowdMap = Record<string, Record<string, number>>;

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

export default function PicksBoard({ events, seasonName, challenger }: Props) {
  const supabase = supabaseBrowser();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [mine, setMine] = useState<Record<string, MyPick>>({});
  const [crowd, setCrowd] = useState<CrowdMap>({});
  const [theirs, setTheirs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adult, setAdult] = useState(false);
  const [origin, setOrigin] = useState("");
  const [changed, setChanged] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const eventIds = useMemo(() => events.map((e) => e.id), [events]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const loadCrowd = useCallback(async () => {
    if (!eventIds.length) return;
    const { data } = await supabase.rpc("get_crowd", { p_event_ids: eventIds });
    const map: CrowdMap = {};
    for (const row of (data ?? []) as { event_id: string; option_id: string; picks: number }[]) {
      (map[row.event_id] ??= {})[row.option_id] = Number(row.picks);
    }
    setCrowd(map);
  }, [supabase, eventIds]);

  const loadChallenger = useCallback(async () => {
    if (!challenger || !eventIds.length) return;
    const { data } = await supabase.rpc("get_challenge_picks", {
      p_user: challenger.id,
      p_event_ids: eventIds,
    });
    const map: Record<string, string> = {};
    for (const r of (data ?? []) as { event_id: string; option_label: string }[]) {
      map[r.event_id] = r.option_label;
    }
    setTheirs(map);
  }, [supabase, challenger, eventIds]);

  useEffect(() => {
    if (challenger) track("challenge_open", { challenger: challenger.id });
  }, [challenger]);

  useEffect(() => {
    setOrigin(window.location.origin);
    (async () => {
      const {
        data: { user: current },
      } = await supabase.auth.getUser();
      setUser(current);
      if (current && eventIds.length) {
        const { data } = await supabase
          .from("picks")
          .select("id,event_id,option_id")
          .in("event_id", eventIds);
        const map: Record<string, MyPick> = {};
        for (const p of (data ?? []) as { id: string; event_id: string; option_id: string }[]) {
          map[p.event_id] = { id: p.id, option_id: p.option_id };
        }
        setMine(map);
      }
      await Promise.all([loadCrowd(), loadChallenger()]);
      setReady(true);
    })();
  }, [supabase, eventIds, loadCrowd, loadChallenger]);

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
        .upsert(
          { user_id: current.id, event_id: event.id, option_id: optionId },
          { onConflict: "user_id,event_id" },
        )
        .select("id,option_id")
        .single();
      if (pickError || !data) throw pickError ?? new Error("Pick not saved");
      const previous = mine[event.id]?.option_id;
      setMine((m) => ({ ...m, [event.id]: { id: data.id, option_id: data.option_id } }));
      track("pick", { event: event.id, guest: !!current.is_anonymous, change: !!previous });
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

  async function lockIn() {
    if (!adult) {
      setError("Tick the box to confirm you're 18 or older.");
      return;
    }
    setError(null);
    await signInWithGoogle(user, window.location.pathname);
  }

  const pickedCount = Object.keys(mine).length;
  const signedIn = !!user && !user.is_anonymous;
  const nextLock = events
    .filter((e) => !isLocked(e))
    .map((e) => e.lock_at)
    .sort()[0];

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        <p className="text-sm font-semibold text-muted">{seasonName}</p>
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          Tera andaaza kya hai?
        </h1>
        <p className="max-w-[34ch] text-[1.05rem] leading-snug text-muted">
          Pick before it locks. Call an upset most fans missed and you score big.
        </p>
        {nextLock && (
          <p className="inline-flex items-center gap-2 rounded-full bg-violet-2 px-4 py-2 text-sm font-semibold">
            <span className="h-2 w-2 rounded-full bg-marigold" aria-hidden />
            Next pick locks in {timeLeft(nextLock, now)}
          </p>
        )}
      </header>

      {ready && !signedIn && (
        <p className="border-l-2 border-marigold pl-4 text-sm leading-relaxed text-muted">
          You&apos;re playing as a guest. Guest picks are{" "}
          <strong className="text-ink">kaccha</strong>: you see the crowd, but your pick
          doesn&apos;t count. Sign in to make them <strong className="text-ink">pakka</strong>.
        </p>
      )}

      {challenger && (
        <p className="rounded-2xl bg-rani px-5 py-4 font-display text-lg font-bold leading-snug text-white">
          {challenger.name} challenged you. Make your picks to see theirs.
        </p>
      )}

      {events.length === 0 && (
        <p className="rounded-3xl bg-violet-2 p-8 text-center text-muted">
          No picks are open right now. The next one goes up before the next eviction.
        </p>
      )}

      {events.map((event) => {
        const locked = isLocked(event);
        const myPick = mine[event.id];
        const counts = crowd[event.id] ?? {};
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        // A signed-in player's own pick is in the counts. Show everyone else.
        const mineCounted = signedIn && !!myPick;
        const othersTotal = Math.max(0, total - (mineCounted ? 1 : 0));
        const othersFor = (optId: string) =>
          Math.max(0, (counts[optId] ?? 0) - (mineCounted && myPick?.option_id === optId ? 1 : 0));
        const enough = othersTotal >= MIN_SAMPLE;
        const showSplit = (!!myPick || locked) && othersTotal > 0;

        const status =
          event.status === "settled"
            ? "Result is in"
            : event.status === "void"
              ? "Cancelled, no points"
              : locked
                ? "Locked"
                : `Locks ${formatIST(event.lock_at)}`;

        return (
          <section key={event.id} className="space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-[1.6rem] font-bold leading-[1.05] tracking-[-0.02em]">
                {event.title}
              </h2>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                <span>{status}</span>
                {!locked && origin && (
                  <a
                    href={reminderUrl(event.title, event.lock_at, origin)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => track("remind", { event: event.id })}
                    className="font-semibold text-marigold underline-offset-4 hover:underline"
                  >
                    Remind me
                  </a>
                )}
              </p>
            </div>

            <div className="space-y-2.5">
              {event.options.map((opt) => {
                const selected = myPick?.option_id === opt.id;
                const winner = event.winners.includes(opt.id);
                const n = othersFor(opt.id);
                const pct = othersTotal ? Math.round((n / othersTotal) * 100) : 0;
                const pakka = selected && signedIn;
                const kaccha = selected && !signedIn;

                return (
                  <button
                    key={opt.id}
                    disabled={locked || busy === event.id}
                    onClick={() => pick(event, opt.id)}
                    aria-pressed={selected}
                    className={`relative flex w-full items-center gap-4 overflow-hidden rounded-[20px] px-4 py-3.5 text-left transition-colors ${
                      pakka
                        ? "bg-rani text-white"
                        : kaccha
                          ? "bg-violet-2 outline-2 outline-dashed outline-rani -outline-offset-2"
                          : "bg-violet-2 hover:bg-violet-3 disabled:hover:bg-violet-2"
                    } ${winner ? "ring-[3px] ring-marigold ring-offset-2 ring-offset-violet" : ""}`}
                  >
                    {showSplit && (
                      <span
                        aria-hidden
                        className={`absolute inset-y-0 left-0 transition-[width] duration-700 ease-out ${
                          pakka ? "bg-black/15" : "bg-white/[0.07]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    )}

                    <span
                      className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-full font-display text-lg font-extrabold ${
                        pakka ? "bg-white text-rani" : "bg-violet-3 text-ink"
                      }`}
                    >
                      {initials(opt.label)}
                    </span>

                    <span className="relative min-w-0 flex-1">
                      <span className="block font-display text-[1.3rem] font-bold leading-tight tracking-[-0.01em]">
                        {opt.label}
                      </span>
                      {(pakka || kaccha || winner) && (
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                          {(pakka || kaccha) && (
                            <span
                              key={`${opt.id}-${signedIn}`}
                              className={`stamp rounded-md border-2 px-2 py-px font-display text-sm font-extrabold ${
                                pakka ? "border-marigold text-marigold" : "border-rani text-rani"
                              }`}
                            >
                              {pakka ? "Pakka" : "Kaccha"}
                            </span>
                          )}
                          {winner && (
                            <span className="text-sm font-semibold text-marigold">
                              {pakka ? "You called it" : "Result"}
                            </span>
                          )}
                        </span>
                      )}
                    </span>

                    {showSplit && (
                      <span className="relative w-14 shrink-0 text-right leading-tight">
                        <span className="block font-display text-lg font-extrabold">{pct}%</span>
                        <span className="block text-[11px] font-semibold opacity-75">
                          {n} {n === 1 ? "fan" : "fans"}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 text-sm leading-relaxed text-muted">
              {changed === event.id && (
                <p className="font-semibold text-marigold">Pick changed</p>
              )}

              {myPick && !signedIn && (
                <p>Kaccha pick. Sign in to make it count and get your saboot.</p>
              )}

              {myPick && signedIn && (
                <p>
                  {enough ? (
                    <>
                      <strong className="text-ink">
                        {Math.round((othersFor(myPick.option_id) / othersTotal) * 100)}% of other
                        fans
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

              {signedIn && myPick && (
                <Link
                  href={`/p/${myPick.id}`}
                  className="inline-block rounded-full border border-white/25 px-4 py-2 font-semibold text-ink hover:border-white/60"
                >
                  Get your saboot
                </Link>
              )}
            </div>
          </section>
        );
      })}

      {error && (
        <p role="alert" className="rounded-2xl bg-rani/20 p-4 text-sm font-semibold text-ink">
          {error}
        </p>
      )}

      {ready && signedIn && pickedCount > 0 && origin && (
        <section className="space-y-3 rounded-[28px] bg-violet-2 p-6">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em]">Challenge a friend</h2>
          <p className="text-sm leading-relaxed text-muted">
            They pick first. Then you both see each other&apos;s calls. Got a whole group?{" "}
            <Link href="/me" className="font-semibold text-ink underline underline-offset-4">
              Start a league
            </Link>
            .
          </p>
          <ShareButtons
            url={`${origin}/vs/${user!.id}`}
            text="Tera andaaza vs mera. Dekhte hain kaun sahi nikalta hai."
            kind="challenge"
          />
        </section>
      )}

      {ready && pickedCount > 0 && !signedIn && (
        <>
          <div className="h-60" aria-hidden />
          <section className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[34rem] space-y-3 rounded-t-[28px] bg-marigold px-6 pb-6 pt-5 text-violet shadow-[0_-12px_40px_rgba(20,8,50,0.45)]">
            <h2 className="font-display text-[1.45rem] font-extrabold leading-tight tracking-[-0.02em]">
              Your {pickedCount === 1 ? "pick is" : "picks are"} kaccha.
            </h2>
            <p className="text-sm font-medium leading-snug">
              Sign in to make {pickedCount === 1 ? "it" : "them"} pakka: counted, on the
              leaderboard, with a saboot to show off.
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
            <button
              onClick={lockIn}
              className="w-full rounded-full bg-violet px-5 py-3.5 font-display text-lg font-bold text-ink"
            >
              Make it pakka with Google
            </button>
          </section>
        </>
      )}
    </div>
  );
}
