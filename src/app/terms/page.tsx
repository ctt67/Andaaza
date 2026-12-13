import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Terms" };

const UPDATED = "14 December 2026";

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-2 font-display text-xl font-bold text-ink">{children}</h2>;
}

export default function TermsPage() {
  const mail = (
    <a href={`mailto:${BRAND.email}`} className="font-semibold text-ink underline underline-offset-4">
      {BRAND.email}
    </a>
  );
  return (
    <article className="max-w-[62ch] space-y-4 text-[0.95rem] leading-relaxed text-muted">
      <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-ink">Terms of use</h1>
      <p className="text-xs">Last updated {UPDATED}</p>
      <p>
        {BRAND.name} is a free fan game where you predict what happens on reality TV shows. By using it you agree to
        these terms.
      </p>

      <H>Free to play, no money</H>
      <p>
        There are no entry fees, no paid coins, no cash prizes and no betting. Points, ranks, streaks and armies have
        no money value and can&apos;t be bought, sold or exchanged for anything.
      </p>

      <H>Who can play</H>
      <p>You must be 18 or older to play. One account per person.</p>

      <H>Guests and accounts</H>
      <p>
        You can play as a guest without signing in. Guest points count at half value, and a guest account lives only
        in your browser, so it can be lost if you clear your browser data or change phones. Signing in keeps your
        picks and full points safe.
      </p>

      <H>How picks and results work</H>
      <p>
        Each pick locks at the time shown. Results follow what the show officially airs or announces. If something
        unclear happens, such as a walkout, a cancelled eviction or a twist that doesn&apos;t match any option, we may
        cancel that pick and nobody scores on it. We may correct a result that was entered by mistake. Our decision on
        results is final.
      </p>
      <p>
        We may change questions, scoring, the daily quiz, streak bonuses or other features, or stop a show&apos;s game,
        at any time. Points already earned stay with you unless they came from a mistake or from breaking these terms.
      </p>

      <H>Fair play</H>
      <p>
        No bots, scripts, multiple accounts or other tricks to game picks, the crowd percentages or the leaderboard. We
        may remove picks, points or accounts that break this.
      </p>

      <H>Your content</H>
      <p>
        Keep your display name clean: nothing abusive, hateful, sexual or impersonating someone. We may change or
        remove names that break this.
      </p>

      <H>Not affiliated</H>
      <p>
        {BRAND.name} is made by fans. It isn&apos;t connected to, sponsored by or endorsed by any show, channel,
        streaming platform, producer or contestant. Show and contestant names are used only to describe what
        you&apos;re predicting. Rights holders who want something changed or removed can write to {mail}.
      </p>

      <H>No guarantees</H>
      <p>
        The game is provided as it is, for fun. We try to keep it running and accurate but can&apos;t promise it will
        always be available or error free, and we aren&apos;t liable for any loss arising from using it.
      </p>

      <H>Changes and law</H>
      <p>
        We may update these terms; the date at the top shows the latest version, and continuing to play means you
        accept it. These terms are governed by the laws of India.
      </p>

      <H>Complaints and contact</H>
      <p>For complaints, takedown requests, privacy requests or questions, write to {mail}. We aim to reply within a few days.</p>
    </article>
  );
}
