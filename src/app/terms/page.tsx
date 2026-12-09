import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Terms" };

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "contact email coming soon";

export default function TermsPage() {
  return (
    <article className="max-w-[62ch] space-y-4 text-[0.95rem] leading-relaxed text-muted">
      <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-ink">Terms of use</h1>
      <p>
        {BRAND.name} is a free fan game where you predict what happens on reality TV shows. By
        using it you agree to these terms.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Free to play, no money</h2>
      <p>
        There are no entry fees, no paid coins, no cash prizes and no betting. Points and ranks
        have no money value and can&apos;t be exchanged for anything.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Who can play</h2>
      <p>You must be 18 or older to sign in and keep your picks.</p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">How picks and results work</h2>
      <p>
        Each pick locks at the time shown. Results follow what the show officially airs or
        announces. If something unclear happens, such as a walkout, a cancelled eviction or a
        twist that doesn&apos;t match any option, we may cancel that pick and nobody scores on it.
        Our decision on results is final.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Not affiliated</h2>
      <p>
        {BRAND.name} is made by fans. It isn&apos;t connected to, sponsored by or endorsed by any
        show, channel, streaming platform, producer or contestant. Show and contestant names are
        used only to describe what you&apos;re predicting.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Fair play</h2>
      <p>
        One account per person. We may remove picks, scores or accounts that use bots, fake
        accounts or other tricks to game the leaderboard.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Complaints and contact</h2>
      <p>
        For complaints, takedown requests or questions, write to {CONTACT}. We aim to respond
        within a few days.
      </p>
    </article>
  );
}
