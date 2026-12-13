"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { signInWithGoogle, track } from "@/lib/client-actions";
import { supabaseBrowser } from "@/lib/supabase/client";

// A guest is asked to save their progress at most once per visit, and not again for
// 3 days after saying "Baad mein". The result reveal always shows its ask; it still counts.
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
};

export default function SaveNudge({ from, title, body, dismissable = true, onDismiss, tone = "gold" }: Props) {
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    markNudge(from);
    track("nudge_show", { from });
  }, [from]);

  async function google() {
    if (!adult) {
      setError("Pehle 18+ wala box tick kar.");
      return;
    }
    setError(null);
    track("nudge_google", { from });
    const {
      data: { user },
    } = await supabaseBrowser().auth.getUser();
    await signInWithGoogle(user, window.location.pathname);
  }

  return (
    <div className={`space-y-3 rounded-[20px] p-4 text-left ${tone === "gold" ? "bg-marigold text-violet" : "bg-[#efe6fb] text-[#1c1042]"}`}>
      <div>
        <p className="font-display text-[17px] font-extrabold leading-tight">{title}</p>
        <p className="mt-1 text-[13px] font-semibold leading-snug opacity-90">{body}</p>
      </div>
      <label className="flex items-center gap-2.5 text-[13px] font-semibold">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="h-5 w-5 accent-violet" />
        <span>
          I&apos;m 18+ and agree to the{" "}
          <Link href="/terms" className="underline">
            terms
          </Link>
        </span>
      </label>
      {error && <p className="text-[13px] font-bold text-rani">{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={google}
          className="min-h-[48px] flex-1 rounded-2xl bg-violet px-2 font-display text-[15px] font-extrabold text-ink"
        >
          Google se save kar
        </button>
        <a
          href={BRAND.whatsappChannel}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("wa_channel", { from: `nudge_${from}` })}
          className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl bg-[#25d366] px-2 text-center font-display text-[15px] font-extrabold text-[#0b2b17]"
        >
          WhatsApp channel
        </a>
      </div>
      {dismissable && (
        <button
          onClick={() => {
            safe(() => localStorage.setItem(OFF_KEY, String(Date.now())), undefined);
            track("nudge_dismiss", { from });
            onDismiss?.();
          }}
          className="w-full text-center text-[13px] font-bold underline underline-offset-4 opacity-80"
        >
          Baad mein
        </button>
      )}
    </div>
  );
}
