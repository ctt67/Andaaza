import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Privacy" };

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "contact email coming soon";

export default function PrivacyPage() {
  return (
    <article className="space-y-4 text-sm leading-relaxed text-white/80">
      <h1 className="text-2xl font-black text-white">Privacy</h1>
      <h2 className="font-bold text-white">What we collect</h2>
      <p>
        Before you sign in, we keep an anonymous ID on your device so your picks can be saved. If
        you sign in with Google, we receive your name and email address. We store your picks,
        when you made them, and your scores.
      </p>
      <h2 className="font-bold text-white">What others can see</h2>
      <p>
        Your first name appears on the leaderboard and on receipts you share. Your email is never
        shown. A friend you challenge sees your picks only after making their own, or once a pick
        has locked.
      </p>
      <h2 className="font-bold text-white">What we use it for</h2>
      <p>
        Running the game: saving picks, scoring them and showing leaderboards. We also count
        visits to understand how the site is used. We don&apos;t sell your data.
      </p>
      <h2 className="font-bold text-white">Where it&apos;s stored</h2>
      <p>Data is stored with our hosting and database providers.</p>
      <h2 className="font-bold text-white">Your choices</h2>
      <p>
        To delete your account and picks, or for any privacy question, write to {CONTACT}.{" "}
        {BRAND.name} is for people aged 18 and over.
      </p>
    </article>
  );
}
