"use client";

import { useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { track } from "@/lib/client-actions";
import { emailProblem, loginEmail, passwordProblem, usernameProblem } from "@/lib/username";

// Username and password sign-up or log-in. Works inside Instagram's and WhatsApp's browsers,
// where Google sign-in is blocked. Sign-up keeps the guest's picks: it upgrades the same account.
export default function UsernameAuth({
  adult,
  onNeedAdult,
  startMode = "signup",
  tone = "marigold",
}: {
  adult?: boolean; // when the parent already shows the 18+ box
  onNeedAdult?: () => void;
  startMode?: "signup" | "login";
  tone?: "marigold" | "violet";
}) {
  const [mode, setMode] = useState<"signup" | "login">(startMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [ownAdult, setOwnAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showAdultBox = adult === undefined;
  const isAdult = showAdultBox ? ownAdult : adult;

  function finish(method: string) {
    const target = new URL(window.location.href);
    target.searchParams.set("signed_in", "1");
    target.searchParams.set("method", method);
    window.location.replace(target.toString());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = supabaseBrowser();

    if (mode === "login") {
      const p = usernameProblem(username) && "Check your username.";
      if (p || !password) return setError(p || "Enter your password.");
      setBusy(true);
      const { error: loginError } = await supabase.auth.signInWithPassword({ email: loginEmail(username), password });
      setBusy(false);
      if (loginError) {
        track("username_login_fail", {});
        return setError("Wrong username or password.");
      }
      track("username_login", {});
      return finish("username_login");
    }

    const problem = usernameProblem(username) ?? passwordProblem(password) ?? emailProblem(email);
    if (problem) return setError(problem);
    if (!isAdult) {
      onNeedAdult?.();
      return setError("Tick the box to confirm you're 18 or older.");
    }
    setBusy(true);
    track("username_signup_start", {});
    try {
      let { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        const { error: anonError } = await supabase.auth.signInAnonymously();
        if (anonError) throw anonError;
        ({ data: sessionData } = await supabase.auth.getSession());
      }
      const token = sessionData.session?.access_token;
      const res = await fetch("/api/account/username", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token ?? ""}` },
        body: JSON.stringify({ username: username.trim(), password, email: email.trim(), adult: true }),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setBusy(false);
        track("username_signup_fail", { status: res.status });
        return setError(out.error ?? "Couldn't save that. Try again.");
      }
      const { error: loginError } = await supabase.auth.signInWithPassword({ email: loginEmail(username), password });
      if (loginError) throw loginError;
      finish("username");
    } catch (err) {
      console.error(err);
      setBusy(false);
      setError("Something went wrong. Try again.");
    }
  }

  const field =
    tone === "marigold"
      ? "w-full rounded-2xl border-2 border-violet/25 bg-white/70 px-4 py-3 text-base font-semibold text-violet placeholder:text-violet/50 focus:border-violet focus:outline-none"
      : "w-full rounded-2xl border border-white/20 bg-violet-3 px-4 py-3 text-base font-semibold text-ink placeholder:text-muted focus:border-white/60 focus:outline-none";
  const button =
    tone === "marigold"
      ? "w-full rounded-full bg-violet px-5 py-3.5 font-display text-lg font-bold text-ink disabled:opacity-60"
      : "w-full rounded-full bg-marigold px-5 py-3.5 font-display text-lg font-bold text-violet disabled:opacity-60";

  return (
    <form onSubmit={submit} className="space-y-2.5">
      <input
        className={field}
        placeholder="Username"
        autoComplete="username"
        autoCapitalize="none"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        maxLength={20}
      />
      <input
        className={field}
        placeholder="Password"
        type="password"
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {mode === "signup" && (
        <input
          className={field}
          placeholder="Email for results (optional, +25 points)"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      )}
      {mode === "signup" && showAdultBox && (
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input type="checkbox" checked={ownAdult} onChange={(e) => setOwnAdult(e.target.checked)} className="h-5 w-5 accent-violet" />
          <span>
            I&apos;m 18 or older and agree to the{" "}
            <Link prefetch={false} href="/terms" className="underline">
              terms
            </Link>
          </span>
        </label>
      )}
      {error && <p className="text-sm font-bold text-rani">{error}</p>}
      <button type="submit" disabled={busy} className={button}>
        {busy ? "Saving..." : mode === "signup" ? "Save my spot" : "Log in"}
      </button>
      <button
        type="button"
        onClick={() => {
          setMode(mode === "signup" ? "login" : "signup");
          setError(null);
        }}
        className="w-full text-sm font-bold underline underline-offset-4"
      >
        {mode === "signup" ? "Already have a username? Log in" : "New here? Pick a username"}
      </button>
    </form>
  );
}
