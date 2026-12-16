"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signInWithGoogle, track } from "@/lib/client-actions";
import { supabaseBrowser } from "@/lib/supabase/client";
import UsernameAuth from "@/components/UsernameAuth";

// A guest is asked to save their progress at most once per visit, and not again for
// 3 days after saying "Not now". The result reveal always shows its ask; it still counts.
const SHOWN_KEY = "andaaza_nudge_shown";
const OFF_KEY = "andaaza_nudge_off";
const OFF_MS = 3 * 24 * 60 * 60 * 1000;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function canNudge(from: string): boolean {
  if (typeof window === "undefined") return false;
  const off = Number(safe(() => localStorage.getItem(OFF_KEY), null) ?? 0);
  if (off && Date.now() - off < OFF_MS) return false;
  const shown = safe(() => sessionStorage.getItem(SHOWN_KEY), null);
  return !shown || shown === from;
}

export function markNudge(from: string) {
  safe(() => sessionStorage.setItem(SHOWN_KEY, from), undefined);
}

type Props = {
  from: string;
  title: string;
  body: string;
  dismissable?: boolean;
  onDismiss?: () => void;
  tone?: "light" | "gold";
  // A gate (army ranks) is always shown and doesn't use up the once-per-visit ask.
  gate?: boolean;
};

// Username first: it works everywhere, including Instagram's and WhatsApp's browsers where Google is blocked.
export default function SaveNudge({
  from,
  title,
  body,
  dismissable = true,
  onDismiss,
  tone = "gold",
  gate = false,
}: Props) {
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!gate) markNudge(from);
    track("nudge_show", { from });
  }, [from, gate]);

  async function google() {
    if (!adult) {
      setError("Tick the box to confirm you're 18 or older.");
      return;
    }
    setError(null);
    track("nudge_google", { from });
    const {
      data: { user },
    } = await supabaseBrowser().auth.getUser();
    await signInWithGoogle(
      user,
      window.location.pathname + window.location.search,
    );
  }

  return (
    <div
      className={`space-y-3 rounded-[20px] p-4 text-left ${tone === "gold" ? "bg-marigold text-violet" : "bg-[#efe6fb] text-[#1c1042]"}`}
    >
      <div>
        <p className="font-display text-[17px] font-extrabold leading-tight">
          {title}
        </p>
        <p className="mt-1 text-[13px] font-semibold leading-snug opacity-90">
          {body}
        </p>
      </div>
      <label className="flex items-center gap-2.5 text-[13px] font-semibold">
        <input
          type="checkbox"
          checked={adult}
          onChange={(e) => {
            setAdult(e.target.checked);
            if (e.target.checked) setError(null);
          }}
          className="h-5 w-5 accent-violet"
        />
        <span>
          I&apos;m 18+ and agree to the{" "}
          <Link prefetch={false} href="/terms" className="underline">
            terms
          </Link>
        </span>
      </label>
      {error && <p className="text-[13px] font-bold text-rani">{error}</p>}
      <UsernameAuth
        adult={adult}
        onNeedAdult={() => track("nudge_need_adult", { from })}
      />
      <button
        onClick={google}
        className="w-full text-center text-[13px] font-bold underline underline-offset-4"
      >
        Or save with Google
      </button>
      {dismissable && (
        <button
          onClick={() => {
            // Closing a gate the player opened themselves doesn't silence the other asks.
            if (!gate)
              safe(
                () => localStorage.setItem(OFF_KEY, String(Date.now())),
                undefined,
              );
            track("nudge_dismiss", { from });
            onDismiss?.();
          }}
          className="w-full text-center text-[13px] font-bold opacity-70"
        >
          Not now
        </button>
      )}
    </div>
  );
}
