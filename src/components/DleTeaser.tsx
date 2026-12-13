"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { track } from "@/lib/client-actions";

// Small entry card for the daily Bigg Boss-dle. Shows whether today's is done and the streak.
export default function DleTeaser({ from }: { from: string }) {
  const [info, setInfo] = useState<{ n: number; done: boolean; solved: boolean; tries: number; streak: number } | null>(null);

  useEffect(() => {
    const supabase = supabaseBrowser();
    void (async () => {
      const { data: sess } = await supabase.auth.getSession();
      const [{ data: st }, streakRes] = await Promise.all([
        supabase.rpc("dle_state"),
        sess.session ? supabase.rpc("my_streak") : Promise.resolve({ data: null }),
      ]);
      const s = st as { number: number; done: boolean; solved: boolean; guesses: unknown[]; error?: string } | null;
      if (!s || s.error) return;
      const k = (streakRes.data as { streak: number }[] | null)?.[0]?.streak ?? 0;
      setInfo({ n: s.number, done: s.done, solved: s.solved, tries: s.guesses.length, streak: k });
    })();
  }, []);

  return (
    <Link
      href={`/dle?s=${from}`}
      onClick={() => track("dle_teaser", { from })}
      className="flex items-center gap-3 rounded-[20px] bg-[linear-gradient(135deg,#ff2d95,#5b21b6)] p-3.5 shadow-[0_5px_0_rgba(0,0,0,0.3)] transition-transform active:scale-[0.98]"
    >
      <svg viewBox="0 0 60 70" className="h-[58px] w-[50px] shrink-0" aria-hidden>
        <rect x="6" y="4" width="48" height="62" rx="4" fill="#14062a" stroke="#ffd166" strokeWidth="3" />
        <g transform="translate(30,40) scale(.42)" fill="#2a0f4a">
          <path d="M-42,60 C-42,52 -28,38 0,37 C28,38 42,52 42,60 Z" />
          <ellipse cx="0" cy="0" rx="16" ry="19" />
        </g>
        <text x="30" y="40" textAnchor="middle" fontWeight="800" fontSize="26" fill="#ffd166" stroke="#2a0a3d" strokeWidth="2">
          ?
        </text>
      </svg>
      <span className="min-w-0 flex-1">
        <span className="block text-[10.5px] font-black tracking-[0.12em] text-[#ffe08a]">
          BIGG BOSS-DLE{info ? ` #${info.n}` : ""} · ROZ NAYA
        </span>
        <span className="block font-display text-[1.15rem] font-extrabold leading-tight">
          {info?.done ? (info.solved ? `Aaj ka pakda in ${info.tries} 🎯` : "Aaj ka miss hua 😬") : "Aaj ka mystery housemate kaun?"}
        </span>
        <span className="block text-xs font-bold text-white/80">
          {info?.done ? "Kal naya housemate" : "Jaldi pakdo, +30 tak"}
          {info && info.streak > 0 ? ` · 🔥 Day ${info.streak}` : ""}
        </span>
      </span>
      <span className="shrink-0 rounded-full bg-[linear-gradient(180deg,#ffe08a,#ffb627)] px-3 py-1.5 font-display text-sm font-extrabold text-[#3b0a45]">
        {info?.done ? "Dekho" : "Khelo"}
      </span>
    </Link>
  );
}
