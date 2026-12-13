"use client";

import { BRAND } from "@/lib/brand";
import { track } from "@/lib/client-actions";

// Tells visitors Andaaza isn't just this season: every big reality show is coming,
// and the WhatsApp channel and Instagram are where they'll hear first.
const NEXT = ["Splitsvilla", "Alliance", "Khatron", "Bigg Boss 21"];

export default function ComingNext() {
  return (
    <section aria-label="Coming next" className="rounded-[22px] bg-violet-2 p-4">
      <h2 className="font-display text-[1.15rem] font-extrabold leading-tight">Har reality show pe aayega Andaaza</h2>
      <p className="mt-1 text-sm leading-snug text-muted">Agla kaunsa? Jo bhi aaye, picks pehle din se live.</p>
      <ul className="mt-2.5 flex flex-wrap gap-1.5">
        {NEXT.map((n) => (
          <li key={n} className="rounded-full bg-violet-3 px-3 py-1 text-[13px] font-bold">
            {n}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] font-semibold text-muted">Naya show shuru hote hi sabse pehle pata chalega:</p>
      <div className="mt-2 flex gap-2">
        <a
          href={BRAND.whatsappChannel}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("wa_channel", { from: "home_next" })}
          className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-[#25D366] px-2 text-center font-display text-[14px] font-extrabold text-[#0b2e17]"
        >
          WhatsApp channel
        </a>
        <a
          href={`https://instagram.com/${BRAND.instagram}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("ig_follow", { from: "home_next" })}
          className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-[linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)] px-2 text-center font-display text-[14px] font-extrabold text-white"
        >
          @{BRAND.instagram}
        </a>
      </div>
    </section>
  );
}
