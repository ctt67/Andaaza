import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Privacy" };

const UPDATED = "14 December 2026";

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-2 font-display text-xl font-bold text-ink">{children}</h2>;
}

export default function PrivacyPage() {
  const mail = (
    <a href={`mailto:${BRAND.email}`} className="font-semibold text-ink underline underline-offset-4">
      {BRAND.email}
    </a>
  );
  return (
    <article className="max-w-[62ch] space-y-4 text-[0.95rem] leading-relaxed text-muted">
      <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-ink">Privacy</h1>
      <p className="text-xs">Last updated {UPDATED}</p>
      <p>
        {BRAND.name} (andaaza.in) is a free fan game for predicting what happens on reality TV. This page explains
        what we collect, why, and what you can do about it. Questions or requests: {mail}.
      </p>

      <H>What we collect</H>
      <p>
        <strong className="text-ink">If you play without signing in:</strong> a random ID kept in your browser and a
        guest account linked to it. We store your picks, poll votes, quiz answers, streak and points, and the name
        shown for you on leaderboards (&quot;Fan #1234&quot; unless you choose one).
      </p>
      <p>
        <strong className="text-ink">If you sign in with Google:</strong> your name and email address from Google.{" "}
        <strong className="text-ink">If you sign in with a username:</strong> your username and password. The password
        is stored only as a one-way hash by our sign-in provider, so nobody, us included, can read it. An email for
        results is optional.
      </p>
      <p>
        <strong className="text-ink">How the site is used:</strong> pages visited, buttons tapped, which link or ad
        brought you here, and whether you&apos;re on a phone or computer, tied to the random ID, not to your name.
      </p>
      <p>
        <strong className="text-ink">Notifications:</strong> if you turn on browser notifications, the push address
        your browser gives us. You can switch it off any time in your browser.
      </p>
      <p>
        We don&apos;t collect your phone number, contacts, location or any payment details. Our WhatsApp channel and
        Instagram page are run by Meta: joining or following shares nothing with us, and Meta&apos;s own privacy policy
        applies there.
      </p>

      <H>What others can see</H>
      <p>
        Your display name and points appear on leaderboards and in fan armies, including as a guest. Your email is
        never shown. Other players see only totals of what fans picked, not your individual picks, except on cards
        or challenge links you choose to share.
      </p>

      <H>What we use it for</H>
      <p>
        To run the game (saving and scoring picks, leaderboards, armies, streaks), to email you results if you&apos;ve
        given us an email, and to understand which parts of the site work. We never sell your data, and we don&apos;t
        share it with advertisers. Result emails contain only results and what&apos;s open next, and every one has a
        link to stop them.
      </p>

      <H>How long we keep it</H>
      <p>
        Detailed records of taps and page visits are deleted after 30 days (some after 7); we keep only daily
        totals. Your account, picks and points are kept while your account exists, so your history and rank stay
        intact. A guest account lives in your browser: clearing your browser data loses access to it.
      </p>

      <H>Who processes it for us</H>
      <p>
        Vercel (hosting and site analytics), Supabase (database and sign-in), Brevo (result emails), Google (if you
        sign in with Google) and your browser&apos;s push service (if you turn on notifications). These providers may
        store data on servers outside India. Access is limited to running the site.
      </p>

      <H>Your rights</H>
      <p>
        Under India&apos;s Digital Personal Data Protection Act, 2023, you can ask us for a summary of the personal
        data we hold about you, ask us to correct or delete it, withdraw consent (for example by stopping emails or
        notifications), and nominate someone to act for you. Write to {mail} from the email on your account, or tell
        us your username or the name shown for you. We reply within 30 days. If you&apos;re not satisfied with our
        reply, you can complain to the Data Protection Board of India.
      </p>

      <H>Age</H>
      <p>
        {BRAND.name} is for people aged 18 and over. If we learn that an account belongs to someone younger, we
        delete it.
      </p>

      <H>Keeping your account safe</H>
      <p>
        Use a password you don&apos;t use anywhere else. We can&apos;t recover a forgotten username password, so if you
        lose it, make a new account. We never ask for your password by email or message.
      </p>

      <H>Changes</H>
      <p>
        If we change how we use your data, we&apos;ll update this page and the date at the top. Contact: {mail}.
      </p>
    </article>
  );
}
