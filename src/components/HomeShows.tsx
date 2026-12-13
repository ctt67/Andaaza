"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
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

function Sheet({ onClose, children, label }: { onClose: () => void; children: React.ReactNode; label: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={label}>
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60 motion-safe:animate-[fadein_.2s_ease-out]" />
      <div className="relative max-h-[86vh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-[#fbf4ff] px-5 pb-8 pt-3 text-[#1c1042] motion-safe:animate-[sheetup_.25s_ease-out]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-black/15" />
        {children}
      </div>
    </div>
  );
}

export default function HomeShows({ shows }: { shows: HomeShow[] }) {
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState<HomeShow | null>(null);
  const [how, setHow] = useState(false);

  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const onScroll = () => {
      const w = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.offsetWidth + 12 : el.clientWidth;
      setAt(Math.min(shows.length - 1, Math.round(el.scrollLeft / w)));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [shows.length]);

  function go(i: number) {
    const el = rail.current;
    const card = el?.children[i] as HTMLElement | undefined;
    if (!el || !card) return;
    el.scrollTo({ left: card.offsetLeft - el.offsetLeft, behavior: "smooth" });
  }

  function openShow(s: HomeShow) {
    setOpen(s);
    track("home_show_open", { show: s.slug });
  }

  return (
    <>
      <section aria-label="Live shows" className="space-y-3">
        <div
          ref={rail}
          className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {shows.map((s, i) => (
            <button
              key={s.slug}
              onClick={() => openShow(s)}
              style={{ background: BANDS[i % BANDS.length] }}
              className="relative flex min-h-[300px] w-[84%] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[28px] p-5 text-left text-white transition-transform active:scale-[0.98]"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -right-3 -top-8 select-none font-display text-[9rem] font-extrabold leading-none tracking-[-0.06em] text-white/15"
              >
                {tag(s.name)}
              </span>
              <span className="relative flex items-start justify-between gap-3">
                {s.badge ? (
                  <span className="rounded-full bg-black/25 px-3 py-1 text-xs font-extrabold">{s.badge}</span>
                ) : (
                  <span />
                )}
                <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold">
                  {s.picks.length} {s.picks.length === 1 ? "pick" : "picks"} open
                </span>
              </span>
              <span className="relative space-y-2">
                <span className="block font-display text-[2.4rem] font-extrabold leading-[0.92] tracking-[-0.04em]">{s.name}</span>
                <span className="block text-sm leading-snug text-white/85">{s.summary}</span>
                <span className="mt-2 inline-flex rounded-full bg-white px-5 py-2.5 font-display text-base font-extrabold text-[#1c1042]">
                  See picks
                </span>
              </span>
            </button>
          ))}
        </div>

        {shows.length > 1 && (
          <div className="flex items-center justify-between">
            <div className="flex gap-1.5" aria-hidden>
              {shows.map((s, i) => (
                <span key={s.slug} className={`h-1.5 rounded-full transition-all ${i === at ? "w-5 bg-ink" : "w-1.5 bg-violet-3"}`} />
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => go(Math.max(0, at - 1))}
                disabled={at === 0}
                aria-label="Previous show"
                className="grid h-10 w-10 place-items-center rounded-full bg-violet-2 font-display text-lg font-extrabold disabled:opacity-35"
              >
                ‹
              </button>
              <button
                onClick={() => {
                  go(Math.min(shows.length - 1, at + 1));
                  track("home_next", { from: at });
                }}
                disabled={at === shows.length - 1}
                className="h-10 rounded-full bg-ink px-4 font-display text-sm font-extrabold text-violet disabled:opacity-35"
              >
                Next show
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button onClick={() => setHow(true)} className="font-semibold text-ink underline underline-offset-4">
          How it works
        </button>
        <Link href="/leaderboard" className="font-semibold text-ink underline underline-offset-4">
          Leaderboard
        </Link>
        <span className="text-muted">Free. No money, no betting.</span>
      </div>

      {open && (
        <Sheet onClose={() => setOpen(null)} label={open.name}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-display text-[2rem] font-extrabold leading-[0.95] tracking-[-0.035em]">{open.name}</h2>
            <button onClick={() => setOpen(null)} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/5 text-lg font-bold">
              ×
            </button>
          </div>
          {open.badge && <p className="mt-1 text-sm font-bold text-[#e5007d]">{open.badge}</p>}
          {open.picks.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {open.picks.slice(0, 6).map((p) => (
                <li key={p.title} className="rounded-2xl bg-[#efe6fb] px-4 py-3">
                  <span className="block font-display text-[1.05rem] font-bold leading-snug">{p.title}</span>
                  <span className="text-xs font-semibold text-[#6b5a99]">Locks {p.locks}</span>
                </li>
              ))}
              {open.picks.length > 6 && <li className="px-1 text-sm text-[#6b5a99]">+{open.picks.length - 6} more inside</li>}
            </ul>
          ) : (
            <p className="mt-4 text-[#6b5a99]">New picks go up before the next episode.</p>
          )}
          <Link
            href={`/play/${open.slug}`}
            onClick={() => track("home_play", { show: open.slug })}
            className="mt-5 flex min-h-[56px] items-center justify-center rounded-[18px] bg-[#1c1042] font-display text-lg font-extrabold text-white"
          >
            {open.picks.length > 0 ? "Start picking" : "Open the show"}
          </Link>
        </Sheet>
      )}

      {how && (
        <Sheet onClose={() => setHow(false)} label="How it works">
          <h2 className="font-display text-[2rem] font-extrabold leading-[0.95] tracking-[-0.035em]">How it works</h2>
          <ol className="mt-4 space-y-3">
            {[
              ["Pick", "Choose who goes, who wins the task, who lifts the trophy."],
              ["It locks", "Picks close before the episode airs. Leaks can't help anyone."],
              ["Get the credit", "Right when most fans were wrong? Bigger points and a spot on the leaderboard."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="font-display text-2xl font-extrabold leading-none text-[#e5007d]">{i + 1}</span>
                <span className="leading-snug">
                  <strong className="block font-display text-lg">{t}</strong>
                  <span className="text-[#6b5a99]">{d}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-[#6b5a99]">Free to play. No money, no prizes, no betting. Not the official vote of any show.</p>
        </Sheet>
      )}
    </>
  );
}
