import type { Metadata } from "next";
import Link from "next/link";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "How to play",
  description:
    "How Andaaza works: call evictions, tasks and winners before they air, score 50 to 100 points per right call, join your favourite's fan army and climb the leaderboards. Free, no betting.",
  alternates: { canonical: "/how-to-play" },
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 rounded-[22px] bg-violet-2 p-4">
      <h2 className="font-display text-[1.25rem] font-extrabold leading-tight tracking-[-0.02em]">{title}</h2>
      <div className="space-y-2 text-[0.95rem] leading-relaxed text-muted [&_strong]:text-ink">{children}</div>
    </section>
  );
}

const WEEK: { when: string; text: string; chip: React.ReactNode; hot?: boolean }[] = [
  {
    when: "Saturday, 6 pm",
    text: "You call who goes home",
    chip: <span className="shrink-0 rounded-[10px] bg-[#7b3ff2] px-2.5 py-1 text-xs font-extrabold text-white">Gullu ✓</span>,
  },
  {
    when: "Saturday, 9 pm",
    text: "Picks lock before the episode. No changing after leaks",
    chip: <span className="shrink-0 rounded-[10px] bg-ink px-2.5 py-1 text-xs font-extrabold text-violet">Locked</span>,
  },
  {
    when: "Sunday night",
    text: "Gullu is out. Sahi nikla.",
    hot: true,
    chip: (
      <span className="shrink-0 -rotate-6 rounded-[10px] border-[3px] border-marigold px-2 py-0.5 font-display text-base font-extrabold text-marigold">
        +105
      </span>
    ),
  },
  {
    when: "Same moment",
    text: "You climb the leaderboard, and your fan army climbs with you",
    chip: <span className="shrink-0 rounded-[10px] bg-marigold px-2.5 py-1 font-display text-xs font-extrabold text-violet">#6</span>,
  },
];

const POINTS = [
  { pts: "50", name: "Crowd pick", note: "The name most fans picked", color: "text-[#cfc2e8]" },
  { pts: "75", name: "Contender", note: "15% or more of fans picked it", color: "text-marigold" },
  { pts: "100", name: "Dark horse", note: "Under 15% of fans picked it", color: "text-[#ff7cc0]" },
  { pts: "+5", name: "Every pick", note: "Right or wrong, just for playing", color: "text-[#4ade80]" },
];

export default function HowToPlayPage() {
  return (
    <div className="space-y-4">
      <header className="space-y-2 pb-1 pt-1">
        <h1 className="font-display text-[2.6rem] font-extrabold leading-[0.92] tracking-[-0.045em]">How to play</h1>
        <p className="max-w-[38ch] leading-snug text-muted">
          {BRAND.name} is a free prediction game for reality shows. Call what happens before the episode airs, score points when you&apos;re
          right, and back your favourite with their fan army.
        </p>
      </header>

      <section aria-label="How a week goes" className="rounded-[22px] bg-violet-2 px-4 pb-1 pt-4">
        <h2 className="mb-3 font-display text-[1.25rem] font-extrabold">How a week goes</h2>
        <ol>
          {WEEK.map((w, i) => (
            <li key={w.when} className="relative flex gap-3 pb-3.5">
              {i < WEEK.length - 1 && <span aria-hidden className="absolute bottom-0 left-[13px] top-[30px] w-0.5 bg-violet-3" />}
              <span
                className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-[13px] font-extrabold ${
                  w.hot ? "bg-rani text-white" : "bg-ink text-violet"
                }`}
              >
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
                <span className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-extrabold text-marigold">{w.when}</span>
                  <span className="text-[0.92rem] font-bold leading-snug">{w.text}</span>
                </span>
                {w.chip}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <Card title="The questions">
        <p>Every show has three tabs. Answer one question at a time and tap Next.</p>
        <p>
          <strong>Daily:</strong> one quick poll a day. Just for fun, no points.
          <br />
          <strong>This week:</strong> the eviction, tasks, twists. These lock before the episode.
          <br />
          <strong>Whole season:</strong> who wins, the runner-up, the finale. These stay open until finale night.
        </p>
      </Card>

      <section className="space-y-2.5 rounded-[22px] bg-violet-2 p-4">
        <h2 className="font-display text-[1.25rem] font-extrabold leading-tight tracking-[-0.02em]">How points work</h2>
        <div className="grid grid-cols-2 gap-2">
          {POINTS.map((p) => (
            <div key={p.name} className="rounded-2xl bg-violet-3/60 p-3">
              <span className={`block font-display text-2xl font-extrabold ${p.color}`}>{p.pts}</span>
              <span className="block font-bold">{p.name}</span>
              <span className="block text-xs leading-snug text-muted">{p.note}</span>
            </div>
          ))}
        </div>
        <div className="space-y-2 text-[0.95rem] leading-relaxed text-muted [&_strong]:text-ink">
          <p>
            <strong>Your points lock the moment you pick.</strong> If your name is a dark horse when you tap it, you get 100 if you&apos;re
            right, even if lots of fans pile on later. Change your pick and it locks again at the new name&apos;s level.
          </p>
          <p>Until a question has about 10 picks, every name counts as a contender (75), so early pickers can&apos;t farm 100s.</p>
          <p>
            <strong>Double Down:</strong> once a week, double one pick. Right: double points. Wrong: minus 25.
          </p>
        </div>
      </section>

      <section className="space-y-2.5 rounded-[22px] bg-gradient-to-br from-[#7b3ff2] to-rani p-4 text-white">
        <h2 className="font-display text-[1.25rem] font-extrabold leading-tight tracking-[-0.02em]">Fan armies</h2>
        <div className="space-y-2 text-[0.95rem] leading-relaxed text-white/90 [&_strong]:text-white">
          <p>
            <strong>Pick who you think wins the show and you join their army.</strong> Every right call you make on that show, on any
            question, also goes to your army.
          </p>
          <p>
            Armies are ranked by their fans&apos; total points, every week and all season. Bring your friends in, beat the rival
            fandoms, and take your favourite to #1.
          </p>
          <p>
            Change your mind? Switch your winner pick any time before the finale locks. Your points move with you. If your contestant
            is evicted, their army freezes, and you pick a new one to keep scoring.
          </p>
          <p>Each show has its own armies. Guests count at half points.</p>
        </div>
      </section>

      <Card title="Leaderboards">
        <p>
          <strong>Players:</strong> your points from every show add up. See the top fans all season or just this week, overall or for one
          show.
        </p>
        <p>
          <strong>Fan armies:</strong> every show&apos;s armies, with their top fans. Open any army to see how far it is from the next spot.
        </p>
      </Card>

      <Card title="Results">
        <p>
          Results go up after the episode airs. Next time you open {BRAND.name} you&apos;ll see how your picks went, your points, your rank
          and your army.
        </p>
        <p>
          Signed in? You also get an email with your results. Turn on notifications to get pinged the moment a result is in, or follow
          the{" "}
          <a href={BRAND.whatsappChannel} target="_blank" rel="noopener noreferrer" className="font-bold text-ink underline underline-offset-4">
            WhatsApp channel
          </a>
          .
        </p>
      </Card>

      <Card title="Evictions">
        <p>
          When a contestant is evicted, they&apos;re crossed out on every open question. If you&apos;d picked them, you&apos;ll be asked to
          pick again before it locks.
        </p>
      </Card>

      <Card title="Bigg Boss-dle and streaks">
        <p>
          Every day there&apos;s a new mystery housemate on{" "}
          <Link href="/dle" className="font-bold text-ink underline underline-offset-4">
            Bigg Boss-dle
          </Link>
          , picked from every season&apos;s winners and runners-up. Guess them in 6 tries. Each guess shows if you matched their season
          (with ↑↓), result, work and gender. Solve it on the 1st try for 30 points, then 25, 20, 15, 10 and 5. Showing the season costs 5.
        </p>
        <p className="mt-2">
          Do anything on a day (a pick, a poll vote or Bigg Boss-dle) and your streak grows. From day 2 you get a daily bonus of 3 points per
          day of streak, up to 21. Miss one day and your streak saver covers it, once a week.
        </p>
        <p className="mt-2">Bigg Boss-dle and streak points count for your overall points and for every fan army you&apos;re in.</p>
      </Card>

      <Card title="Guest or signed in">
        <p>
          You can pick straight away as a guest. Guests are on the leaderboards and in fan armies, but at{" "}
          <strong>half points</strong>. Sign in with Google or pick a username and you get full points, and your past guest points
          double.
        </p>
        <p className="mt-2">Playing as a guest also means:</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>Your picks live only in that browser. Clear it, or open Andaaza from another app, and they&apos;re gone.</li>
          <li>No result emails, and you can&apos;t play from another phone.</li>
        </ul>
        <p className="mt-2">
          Signed in or not, join our{" "}
          <a href={BRAND.whatsappChannel} target="_blank" rel="noopener noreferrer" className="font-bold text-ink underline underline-offset-4">
            WhatsApp channel
          </a>{" "}
          to get every result.
        </p>
      </Card>

      <Card title="Play with friends">
        <p>
          Send a challenge link so a friend sees your picks after making theirs, or start a league for your group from{" "}
          <Link href="/me" className="font-bold text-ink underline underline-offset-4">
            your page
          </Link>
          .
        </p>
      </Card>

      <Card title="Fair play">
        <p>
          Picks lock before the episode airs, so leaks can&apos;t help anyone. {BRAND.name} is a free fan game: no money, no prizes, no
          betting. It isn&apos;t the official vote of any show or channel.
        </p>
      </Card>

      <Link href="/" className="block rounded-2xl bg-ink py-3.5 text-center font-display text-lg font-extrabold text-violet">
        Start playing
      </Link>
    </div>
  );
}
