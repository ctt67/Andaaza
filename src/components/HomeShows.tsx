"use client";

import Link from "next/link";
import { track } from "@/lib/client-actions";

export type HomeShow = {
  slug: string;
  name: string;
  badge: string | null;
  summary: string;
  picks: { title: string; locks: string }[];
};

const BANDS = [
  "linear-gradient(140deg, #e5007d 0%, #7b3ff2 100%)",
  "linear-gradient(140deg, #d9650a 0%, #be185d 100%)",
  "linear-gradient(140deg, #0d8a79 0%, #2563eb 100%)",
  "linear-gradient(140deg, #9333ea 0%, #0e7490 100%)",
];

function tag(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const letters = words.filter((w) => !/^\d+$/.test(w)).map((w) => (/^(telugu|tamil)$/i.test(w) ? w.slice(0, 2) : w[0]!).toUpperCase()).join("");
  const num = words.find((w) => /^\d+$/.test(w)) ?? "";
  return (letters + num).slice(0, 6);
}

export default function HomeShows({ shows }: { shows: HomeShow[] }) {

  return (
    <>
      <section aria-label="Live shows" className="space-y-2">
        <h2 className="font-display text-lg font-bold">Pick your show to start</h2>
        <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {shows.map((s, i) => (
            <Link
              key={s.slug}
              href={`/play/${s.slug}`}
              onClick={() => track("home_play", { show: s.slug })}
              style={{ background: BANDS[i % BANDS.length] }}
              className="relative flex h-[104px] w-[150px] shrink-0 flex-col justify-between overflow-hidden rounded-[20px] p-3 text-left text-white transition-transform active:scale-[0.97]"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -right-2 -top-4 select-none font-display text-[4.2rem] font-extrabold leading-none tracking-[-0.06em] text-white/15"
              >
                {tag(s.name)}
              </span>
              <span className="relative text-[11px] font-bold opacity-90">
                {s.picks.length} {s.picks.length === 1 ? "pick" : "picks"} open
              </span>
              <span className="relative font-display text-[1.05rem] font-extrabold leading-[1.02] tracking-[-0.02em]">{s.name}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link href="/leaderboard" className="font-semibold text-ink underline underline-offset-4">
          Leaderboard
        </Link>
        <span className="text-muted">Free. No money, no betting.</span>
      </div>

    </>
  );
}
