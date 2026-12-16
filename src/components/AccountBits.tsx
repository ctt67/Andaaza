"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";
import { signInWithGoogle, track } from "@/lib/client-actions";
import UsernameAuth from "@/components/UsernameAuth";

export function SignInCard({ next, title, body }: { next: string; title: string; body: string }) {
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useUsername, setUseUsername] = useState(false);

  async function go() {
    if (!adult) {
      setError("Tick the box to confirm you're 18 or older.");
      return;
    }
    const {
      data: { user },
    } = await supabaseBrowser().auth.getUser();
    await signInWithGoogle(user as User | null, next);
  }

  return (
    <section className="space-y-3 rounded-[28px] bg-marigold p-6 text-violet">
      <h2 className="font-display text-[1.45rem] font-extrabold leading-tight tracking-[-0.02em]">{title}</h2>
      <p className="text-sm font-medium leading-snug">{body}</p>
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
      {error && <p className="text-sm font-semibold">{error}</p>}
      {useUsername ? (
        <>
          <UsernameAuth adult={adult} />
          <button onClick={() => setUseUsername(false)} className="w-full text-sm font-semibold underline underline-offset-4">
            Use Google instead
          </button>
        </>
      ) : (
        <>
          <button
            onClick={go}
            className="w-full rounded-full bg-violet px-5 py-3.5 font-display text-lg font-bold text-ink"
          >
            Continue with Google
          </button>
          <button onClick={() => setUseUsername(true)} className="w-full text-sm font-bold underline underline-offset-4">
            Or use a username
          </button>
        </>
      )}
    </section>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await supabaseBrowser().auth.signOut();
        router.push("/");
        router.refresh();
      }}
      className="rounded-full border border-white/25 px-4 py-2 text-sm font-semibold text-muted hover:text-ink"
    >
      Sign out
    </button>
  );
}

export function CreateLeague() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError("Give your league a name of at least 2 letters.");
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabaseBrowser().rpc("create_league", { p_name: name.trim() });
    setBusy(false);
    const row = (data as { invite_code: string }[] | null)?.[0];
    if (rpcError || !row) {
      setError(rpcError?.message ?? "Couldn't create the league. Try again.");
      return;
    }
    track("league_create");
    router.push(`/l/${row.invite_code}`);
  }

  return (
    <form onSubmit={create} className="space-y-2">
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="League name, like Office gang"
          className="min-w-0 flex-1 rounded-full bg-violet-3 px-4 py-3 text-sm text-ink placeholder:text-muted"
        />
        <button
          disabled={busy}
          className="shrink-0 rounded-full bg-rani px-5 py-3 text-sm font-bold text-white disabled:opacity-60"
        >
          {busy ? "Creating" : "Create"}
        </button>
      </div>
      {error && <p className="text-sm font-semibold text-marigold">{error}</p>}
    </form>
  );
}

export function LeagueActions({
  code,
  leagueId,
  isMember,
  signedIn,
}: {
  code: string;
  leagueId: string;
  isMember: boolean;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabaseBrowser().rpc("join_league", { p_code: code });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    track("league_join", { league: leagueId });
    router.refresh();
  }

  async function leave() {
    setBusy(true);
    await supabaseBrowser().rpc("leave_league", { p_league: leagueId });
    setBusy(false);
    router.push("/me");
    router.refresh();
  }

  if (!signedIn) {
    return (
      <SignInCard
        next={`/l/${code}`}
        title="Sign in to join this league"
        body="Leagues are for signed-in players, so every pick on the table is pakka."
      />
    );
  }

  if (!isMember) {
    return (
      <div className="space-y-2">
        <button
          onClick={join}
          disabled={busy}
          className="w-full rounded-full bg-rani px-5 py-4 font-display text-lg font-bold text-white disabled:opacity-60"
        >
          {busy ? "Joining" : "Join this league"}
        </button>
        {error && <p className="text-sm font-semibold text-marigold">{error}</p>}
      </div>
    );
  }

  return (
    <button onClick={leave} disabled={busy} className="text-sm font-semibold text-muted underline underline-offset-4">
      Leave this league
    </button>
  );
}

// Change the name shown on the leaderboard, saboot cards and leagues.
export function EditName({ current }: { current: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const v = name.trim().replace(/\s+/g, " ");
    if (v.length < 2 || v.length > 24) {
      setError("Names need 2 to 24 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabaseBrowser().rpc("set_display_name", { p_name: v });
    setBusy(false);
    if (rpcError) {
      setError(
        rpcError.message.includes("set_display_name")
          ? "Name changes aren't switched on yet. Try again in a bit."
          : rpcError.message,
      );
      return;
    }
    track("name_change");
    setEditing(false);
    router.refresh();
  }

  if (!editing) {
    return (
      <button
        onClick={() => {
          setName(current);
          setEditing(true);
        }}
        className="text-sm font-semibold text-muted underline underline-offset-4 hover:text-ink"
      >
        Change name
      </button>
    );
  }

  return (
    <form onSubmit={save} className="space-y-2">
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-muted">Name on the leaderboard and your proof cards</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          autoFocus
          className="w-full rounded-2xl bg-violet-2 px-4 py-3 font-display text-lg font-bold text-ink outline-none ring-2 ring-transparent focus:ring-marigold"
        />
      </label>
      {error && <p className="text-sm font-semibold text-[#ff7cc0]">{error}</p>}
      <div className="flex gap-2">
        <button
          disabled={busy}
          className="rounded-full bg-marigold px-5 py-2.5 font-display font-bold text-violet disabled:opacity-60"
        >
          {busy ? "Saving" : "Save name"}
        </button>
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            setError(null);
          }}
          className="rounded-full px-4 py-2.5 text-sm font-semibold text-muted hover:text-ink"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
