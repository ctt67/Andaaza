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
        Before you sign in, we keep an anonymous ID on your device so your picks can be saved. We store your
        picks, when you made them, and your scores.
      </p>
      <p>
        You can sign in two ways. With Google, we receive your name and email address. With a username, we
        store your username and your password; the password is stored only as a one-way scrambled hash by our
        authentication provider, so nobody at {BRAND.name}, us included, can see it. If you add an email for
        results when you pick a username, we store that email too. It&apos;s optional.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">What others can see</h2>
      <p>
        Your display name (your first name from Google, or your username) appears on the leaderboard, in
        leagues and on saboot cards you share. Your email is never shown to anyone. Other players can&apos;t see
        your picks or scores directly; fan armies and pick percentages only show totals. A friend you challenge
        sees your picks only after making their own, or once a pick has locked.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">What we use it for</h2>
      <p>
        Running the game: saving picks, scoring them and showing leaderboards. We also record which pages are
        visited, which buttons are tapped (like share or sign in) and which site or ad sent you here, using a
        random ID stored in your browser. This tells us how the site is used; it isn&apos;t linked to your name and
        isn&apos;t shared with advertisers. We don&apos;t sell your data.
      </p>
      <p>
        If you&apos;re signed in with Google, or gave an email with your username, we email you when a pick you made
        is settled: whether you called it, your points and what&apos;s open next. Every email has a link to stop
        them. We never send anything else to that address.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Keeping your account safe</h2>
      <p>
        Use a password you don&apos;t use anywhere else. We can&apos;t recover a forgotten username password, so if you
        lose it, make a new account. We never ask for your password by email or message.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Where it&apos;s stored</h2>
      <p>
        Data is stored with our hosting provider (Vercel) and database and authentication provider (Supabase).
        Result emails are sent through our email provider (Brevo). Access is limited to running the site.
      </p>
      <h2 className="pt-2 font-display text-xl font-bold text-ink">Your choices</h2>
      <p>
        To delete your account, picks and any email we hold, or for any privacy question, write to {CONTACT}{" "}
        from the email on your account, or tell us your username.{" "}
        {BRAND.name} is for people aged 18 and over.
      </p>
    </article>
  );
}
