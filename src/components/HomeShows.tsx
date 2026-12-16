"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { track } from "@/lib/client-actions";
import { supabaseBrowser } from "@/lib/supabase/client";
import { themeFor, tileArt } from "@/lib/show-art";

export type HomeShow = {
  slug: string;
  name: string;
  ribbon: string; // e.g. "FINALE WEEK", "NEW EP FRI"
  hot: boolean; // biggest show gets the fire
  meta: { kind: "playing"; n: number } | { kind: "text"; icon: string; text: string };
  eventIds: string[]; // open, non-poll questions
};

function splitName(name: string): { top: string; big: string } {
  const m = name.match(/^(Bigg Boss)\s+(.*)$/i);
  if (m) return { top: m[1]!.toUpperCase(), big: /^\d+$/.test(m[2]!) ? `Season ${m[2]}` : m[2]! };
  const [first, ...rest] = name.split(/\s+/);
  return rest.length ? { top: first!.toUpperCase(), big: rest.join(" ") } : { top: "", big: name };
}

export default function HomeShows({ shows }: { shows: HomeShow[] }) {
  const [done, setDone] = useState<Record<string, number>>({});

  // Count the visitor's own picks per show (guests too: anonymous session, RLS returns only their rows).
  useEffect(() => {
    const ids = shows.flatMap((s) => s.eventIds);
    if (!ids.length) return;
    let alive = true;
    (async () => {
      const supabase = supabaseBrowser();
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) return;
      const { data } = await supabase.from("picks").select("event_id").in("event_id", ids);
      if (!alive || !data) return;
      const mine = new Set((data as { event_id: string }[]).map((r) => r.event_id));
      setDone(Object.fromEntries(shows.map((s) => [s.slug, s.eventIds.filter((id) => mine.has(id)).length])));
    })();
    return () => {
      alive = false;
    };
  }, [shows]);

  return (
    <section aria-label="Live shows" className="space-y-1.5">
      <h2 className="font-display text-lg font-bold">Pick your show to start</h2>
      <div className="-mx-5 flex gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {shows.map((s, i) => {
          const t = themeFor(s.slug, i);
          const { top, big } = splitName(s.name);
          const total = s.eventIds.length;
          const n = Math.min(done[s.slug] ?? 0, total);
          return (
            <div key={s.slug} className="w-[146px] shrink-0">
              <Link prefetch={false}
                href={`/play/${s.slug}`}
                onClick={() => track("home_play", { show: s.slug })}
                aria-label={`${s.name}: lagao andaaza`}
                className="relative block h-[208px] overflow-hidden rounded-[22px] border-[3px] border-white/35 shadow-[0_7px_0_rgba(0,0,0,0.35)] transition-transform active:scale-[0.97]"
                style={{ background: t.b }}
              >
                <span dangerouslySetInnerHTML={{ __html: tileArt(s.slug, i) }} />
                <span className="absolute left-[9px] top-[9px] z-10 rounded-full border border-white/25 bg-black/55 px-[7px] py-[3px] text-[9px] font-black tracking-[0.06em]">
                  {s.hot ? "🔥 " : ""}
                  {s.ribbon}
                </span>
                <span className="absolute inset-x-0 bottom-0 top-[96px] flex flex-col items-center bg-[linear-gradient(180deg,transparent,rgba(10,3,25,0.85)_26%,#0d0420)] px-2.5 pb-2.5">
                  <span className="mt-[14px] text-center font-display text-[18px] font-extrabold leading-[0.95] tracking-[-0.02em]">
                    {top && <span className="mb-[3px] block text-[11px] tracking-[0.12em] text-marigold">{top}</span>}
                    {big}
                  </span>
                  {total > 0 ? (
                    <>
                      <span className="mt-[7px] flex w-full gap-[3px]">
                        {Array.from({ length: total }, (_, k) => (
                          <i key={k} className={`h-1.5 flex-1 rounded-[3px] ${k < n ? "bg-marigold" : "bg-white/20"}`} />
                        ))}
                      </span>
                      <span className="mt-1 text-[10.5px] font-extrabold text-muted">
                        {n === total ? "All picks done ✓" : `${n}/${total} picks done`}
                      </span>
                    </>
                  ) : (
                    <span className="mt-3 text-[10.5px] font-extrabold text-muted">New picks soon</span>
                  )}
                  <span className="mt-auto w-full rounded-[13px] bg-[linear-gradient(180deg,#ffe08a,#ffb627)] py-[7px] text-center font-display text-[13.5px] font-extrabold text-[#3b0a45] shadow-[0_4px_0_#b8730a,inset_0_2px_0_rgba(255,255,255,0.6)]">
                    Lagao andaaza
                  </span>
                </span>
              </Link>
              <p className="ml-0.5 mt-2 flex items-center gap-1.5 text-xs text-muted">
                {s.meta.kind === "playing" ? (
                  <>
                    <span className="h-[7px] w-[7px] rounded-full bg-[#2ee59d] shadow-[0_0_6px_#2ee59d]" />
                    <b className="text-ink">{s.meta.n}</b> playing
                  </>
                ) : (
                  <>
                    <span aria-hidden>{s.meta.icon}</span>
                    {s.meta.text}
                  </>
                )}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
