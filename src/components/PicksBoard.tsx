"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";
import { MIN_SAMPLE, formatIST, initials, isLocked, type GameEvent } from "@/lib/types";
import ShareButtons from "@/components/ShareButtons";

type Props = {
  events: GameEvent[];
  seasonName: string;
  challenger?: { id: string; name: string } | null;
};

type MyPick = { id: string; option_id: string };
type CrowdMap = Record<string, Record<string, number>>;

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

  const eventIds = useMemo(() => events.map((e) => e.id), [events]);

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
      if (previous && previous !== optionId) {
        setChanged(event.id);
        setTimeout(() => setChanged((c) => (c === event.id ? null : c)), 2000);
      }
      await Promise.all([loadCrowd(), loadChallenger()]);
    } catch (e) {
      console.error(e);
      setError("That pick didn't save. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function lockIn() {
    if (!adult) {
      setError("Please confirm you're 18 or older first.");
      return;
    }
    setError(null);
    const redirectTo = `${window.location.origin}/auth/callback?adult=1&next=${encodeURIComponent(
      window.location.pathname,
    )}`;
    if (user?.is_anonymous) {
      const { error: linkError } = await supabase.auth.linkIdentity({
        provider: "google",
        options: { redirectTo },
      });
      if (!linkError) return;
      console.warn("Linking failed, falling back to sign-in", linkError);
    }
    await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
  }

  const pickedCount = Object.keys(mine).length;
  const signedIn = !!user && !user.is_anonymous;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent-2)]">
          {seasonName}
        </p>
        <h1 className="text-3xl font-black leading-tight">Call it before it happens.</h1>
        <p className="text-sm text-white/70">
          Pick before the lock. Get it right when most fans got it wrong and you score big.
        </p>
      </header>

      {ready && !signedIn && (
        <div className="rounded-2xl border border-dashed border-white/30 p-3 text-xs text-white/70">
          You&apos;re playing as a guest. You can pick and see what fans think, but guest picks
          aren&apos;t counted. Sign in with Google to lock your picks in.
        </div>
      )}

      {challenger && (
        <div className="rounded-2xl border border-[var(--accent)]/50 bg-[var(--accent)]/10 p-4 text-sm">
          <strong>{challenger.name}</strong> challenged you. Make your picks to see theirs.
        </div>
      )}

      {events.length === 0 && (
        <p className="rounded-2xl bg-white/5 p-6 text-center text-white/70">
          No picks open right now. Check back soon.
        </p>
      )}

      {events.map((event) => {
        const locked = isLocked(event);
        const myPick = mine[event.id];
        const counts = crowd[event.id] ?? {};
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        // A signed-in player's own pick is in the counts. Show the split of everyone else.
        const mineCounted = signedIn && !!myPick;
        const othersTotal = Math.max(0, total - (mineCounted ? 1 : 0));
        const othersFor = (optId: string) =>
          Math.max(0, (counts[optId] ?? 0) - (mineCounted && myPick?.option_id === optId ? 1 : 0));
        const enough = othersTotal >= MIN_SAMPLE;
        const showSplit = (!!myPick || locked) && othersTotal > 0;

        return (
          <section key={event.id} className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold">{event.title}</h2>
              <span className="shrink-0 rounded-full bg-black/40 px-3 py-1 text-[11px] text-white/70">
                {event.status === "settled"
                  ? "Result in"
                  : event.status === "void"
                    ? "Cancelled"
                    : locked
                      ? "Locked"
                      : `Locks ${formatIST(event.lock_at)}`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {event.options.map((opt) => {
                const selected = myPick?.option_id === opt.id;
                const winner = event.winners.includes(opt.id);
                const pct = othersTotal ? Math.round((othersFor(opt.id) / othersTotal) * 100) : 0;
                return (
                  <button
                    key={opt.id}
                    disabled={locked || busy === event.id}
                    onClick={() => pick(event, opt.id)}
                    className={`relative flex items-center gap-3 overflow-hidden rounded-2xl px-3 py-3 text-left transition ${
                      selected && signedIn
                        ? "bg-[var(--accent)] text-black"
                        : selected
                          ? "border-2 border-dashed border-[var(--accent)] bg-[var(--accent)]/15"
                          : "bg-black/40 hover:bg-black/60 disabled:hover:bg-black/40"
                    } ${winner ? "ring-2 ring-[var(--accent-2)]" : ""}`}
                  >
                    {showSplit && (
                      <span
                        aria-hidden
                        className={`absolute inset-y-0 left-0 transition-all duration-500 ${selected ? "bg-black/15" : "bg-white/10"}`}
                        style={{ width: `${pct}%` }}
                      />
                    )}
                    <span
                      className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ${
                        selected ? "bg-black text-[var(--accent)]" : "bg-white/15"
                      }`}
                    >
                      {initials(opt.label)}
                    </span>
                    <span className="relative flex-1 font-semibold">
                      {opt.label}
                      {selected && !signedIn && (
                        <span className="ml-2 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                          Not counted
                        </span>
                      )}
                    </span>
                    {winner && (
                      <span className="relative text-xs font-bold uppercase">Result</span>
                    )}
                    {showSplit && (
                      <span className="relative text-right text-sm font-bold leading-tight">
                        {pct}%
                        <span className="block text-[11px] font-semibold opacity-70">
                          {othersFor(opt.id)} {othersFor(opt.id) === 1 ? "fan" : "fans"}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {changed === event.id && (
              <p className="mt-3 text-sm font-semibold text-[var(--accent-2)]">Pick changed</p>
            )}

            {myPick && !signedIn && (
              <p className="mt-3 text-sm text-white/80">
                Guest pick, not counted yet. Sign in to lock it in and get your receipt.
              </p>
            )}

            {myPick && signedIn && (
              <p className="mt-3 text-sm text-white/80">
                {enough ? (
                  <>
                    <strong>
                      {Math.round((othersFor(myPick.option_id) / othersTotal) * 100)}% of other fans
                    </strong>{" "}
                    made the same call.
                  </>
                ) : (
                  <>
                    You&apos;re one of the first <strong>{total}</strong>{" "}
                    {total === 1 ? "fan" : "fans"} to call this
                    {othersTotal > 0 &&
                      `, and ${othersFor(myPick.option_id)} of the other ${othersTotal} picked the same`}
                    .
                  </>
                )}
              </p>
            )}

            {challenger && (
              <p className="mt-2 text-sm text-white/70">
                {theirs[event.id]
                  ? `${challenger.name} picked: ${theirs[event.id]}`
                  : myPick
                    ? `${challenger.name} hasn't picked this yet.`
                    : `Pick to reveal ${challenger.name}'s call.`}
              </p>
            )}

            {signedIn && myPick && (
              <Link
                href={`/p/${myPick.id}`}
                className="mt-3 inline-block text-sm font-semibold text-[var(--accent-2)] underline"
              >
                Get your receipt
              </Link>
            )}
          </section>
        );
      })}

      {error && <p className="rounded-xl bg-red-500/20 p-3 text-sm text-red-200">{error}</p>}

      {ready && pickedCount > 0 && !signedIn && (
        <>
          <div className="h-56" aria-hidden />
          <section className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-xl space-y-3 rounded-t-3xl bg-[var(--accent-2)] p-5 text-black shadow-2xl">
            <h2 className="text-lg font-black">
              Your {pickedCount === 1 ? "pick isn't" : "picks aren't"} counted yet.
            </h2>
            <p className="text-xs">
              Sign in to lock {pickedCount === 1 ? "it" : "them"} in, get a timestamped receipt and
              join the leaderboard. Takes one tap.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={adult}
                onChange={(e) => setAdult(e.target.checked)}
                className="h-5 w-5"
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
              className="w-full rounded-full bg-black px-5 py-3 font-bold text-white"
            >
              Lock in with Google
            </button>
          </section>
        </>
      )}

      {ready && signedIn && pickedCount > 0 && origin && (
        <section className="space-y-3 rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
          <h2 className="text-lg font-bold">Challenge a friend</h2>
          <p className="text-sm text-white/70">
            They make their picks, then both of you see each other&apos;s calls.
          </p>
          <ShareButtons
            url={`${origin}/vs/${user!.id}`}
            text="Think you know this show better than me? Prove it."
          />
        </section>
      )}
    </div>
  );
}
