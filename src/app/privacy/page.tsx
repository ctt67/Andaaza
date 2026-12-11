import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Privacy" };

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "contact email coming soon";

export default function PrivacyPage() {
  return (
    <article className="max-w-[62ch] space-y-4 text-[0.95rem] leading-relaxed text-muted">
      <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-ink">Privacy</h1>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">What we collect</h2>
      <p>
        Before you sign in, we keep an anonymous ID on your device so your picks can be saved. If
        you sign in with Google, we receive your name and email address. We store your picks,
        when you made them, and your scores.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">What others can see</h2>
      <p>
        Your first name appears on the leaderboard and on saboot cards you share. Your email is never
        shown. A friend you challenge sees your picks only after making their own, or once a pick
        has locked.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">What we use it for</h2>
      <p>
        Running the game: saving picks, scoring them and showing leaderboards. We also record
        which pages are visited, which buttons are tapped (like share or sign in) and which site
        sent you here, using a random ID stored in your browser. This tells us how the site is
        used; it isn&apos;t linked to your name and isn&apos;t shared with advertisers. We don&apos;t sell
        your data.
      </p>
      <p>
        If you&apos;re signed in, we email you when a pick you made is settled: whether you called it,
        your points and what&apos;s open next. Every email has a link to stop them.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Where it&apos;s stored</h2>
      <p>Data is stored with our hosting and database providers.</p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Your choices</h2>
      <p>
        To delete your account and picks, or for any privacy question, write to {CONTACT}.{" "}
        {BRAND.name} is for people aged 18 and over.
      </p>
    </article>
  );
}
