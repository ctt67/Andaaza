import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getEvents, getSeasonBySlug } from "@/lib/game";
import { Breadcrumbs, Faq, SeasonLinks } from "@/components/SeoBits";
import { factsFor, seasonFaq } from "@/lib/show-facts";
import { eventSlug, getCrowd, pct, publicClient, seoTitle } from "@/lib/seo";
import { formatIST, isLocked } from "@/lib/types";

export const revalidate = 300;

// Pages are built on first visit, then cached and refreshed every 5 minutes.
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ season: string }> };

// The search-style title as a lead-in, skipped when it would only repeat the question.
function seoLine(e: Parameters<typeof seoTitle>[0], seasonName: string): string {
  const t = seoTitle(e, seasonName);
  if (t === `${seasonName}: ${e.title}`) return "";
  return /[?!.)]$/.test(t) ? `${t} ` : `${t}. `;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: slug } = await params;
  const season = await getSeasonBySlug(publicClient(), slug);
  if (!season) return {};
  const kinds = new Set((await getEvents(publicClient(), season.id)).map((e) => e.kind));
  const f = factsFor(season.slug);
  const title =
    f?.seoTitle ??
    (kinds.has("winner")
      ? `${season.name} Winner Prediction and Eviction Fan Vote`
      : `${season.name} Winner Prediction: Fan Vote and Vote-Outs`);
  const facts = f ? ` Hosted by ${f.host}${f.finale ? `, finale ${f.finale.replace(/ \(.*\)$/, "")}` : ""}.` : "";
  const description = f?.seoDescription ?? (kinds.has("winner")
    ? `Who will win ${season.name}? See who fans are backing to win, predict this week's eviction and check who called past results.${facts}`
    : `Predict ${season.name} before each episode airs: tasks, vote-outs and which gang wins. See what other fans picked.${facts}`);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/${season.slug}` },
    openGraph: { title, description, url: `/${season.slug}` },
  };
}

export default async function SeasonPage({ params }: Props) {
  const { season: slug } = await params;
  const supabase = publicClient();
  const season = await getSeasonBySlug(supabase, slug);
  if (!season) notFound();

  const events = await getEvents(supabase, season.id);
  const crowd = await getCrowd(
    supabase,
    events.map((e) => e.id),
  );

  const winnerEvent = events.find((e) => e.kind === "winner");
  const armyCounts = winnerEvent ? (crowd[winnerEvent.id] ?? {}) : {};
  // Contestants already evicted drop out of the winner race.
  const out = new Set(
    events
      .filter((e) => e.kind === "eviction" && e.status === "settled")
      .flatMap((e) => e.options.filter((o) => e.winners.includes(o.id)).map((o) => o.label.trim().toLowerCase())),
  );
  const army = winnerEvent
    ? winnerEvent.options
        .filter((o) => !out.has(o.label.trim().toLowerCase()))
        .map((o) => ({ label: o.label, n: armyCounts[o.id] ?? 0 }))
        .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    : [];
  const armyTotal = army.reduce((t, a) => t + a.n, 0);

  const open = events.filter((e) => !isLocked(e)).sort((a, b) => a.lock_at.localeCompare(b.lock_at));
  const settled = events
    .filter((e) => e.status === "settled")
    .sort((a, b) => b.lock_at.localeCompare(a.lock_at));
  const updated = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  const facts = factsFor(season.slug);

  return (
    <article className="space-y-9">
      <Breadcrumbs items={[{ name: "Andaaza", path: "/" }, { name: `${season.name} predictions`, path: `/${season.slug}` }]} />
      <header className="space-y-4">
        <h1 className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.035em]">
          {winnerEvent ? `${season.name} winner prediction` : `${season.name} predictions`}
        </h1>
        <p className="max-w-[44ch] leading-relaxed text-muted">
          {winnerEvent
            ? `Who will win ${season.name}? Fans on Andaaza back the contestant they think will lift the trophy, and predict every eviction before the episode airs.`
            : `Fans on Andaaza call what happens in ${season.name} before each episode airs.`}{" "}
          This page shows the live fan count. Updated {updated} IST.
        </p>
        <Link prefetch={false}
          href={`/play/${season.slug}`}
          className="inline-flex rounded-full bg-rani px-5 py-3 font-display text-lg font-extrabold text-white hover:brightness-110"
        >
          Make your prediction
        </Link>
      </header>

      {winnerEvent && (
        <section className="space-y-3">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">
            Who fans are backing to win {season.name}
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            {armyTotal > 0
              ? `${armyTotal} signed-in ${armyTotal === 1 ? "fan has" : "fans have"} picked a winner. One pick per account.`
              : "No signed-in fan has picked a winner yet. Be the first."}{" "}
            {!isLocked(winnerEvent) && `Winner picks lock ${formatIST(winnerEvent.lock_at)} IST, before the finale.`}
          </p>
          <ol className="space-y-1.5">
            {army.map((a, i) => (
              <li
                key={a.label}
                className="relative flex items-center gap-3 overflow-hidden rounded-[16px] bg-violet-2 px-4 py-3"
              >
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 bg-white/[0.07]"
                  style={{ width: `${pct(a.n, armyTotal)}%` }}
                />
                <span className="relative w-5 text-sm font-bold tabular-nums text-muted">{i + 1}</span>
                <span className="relative flex-1 font-display text-lg font-bold">{a.label}</span>
                <span className="relative text-sm font-bold tabular-nums">
                  {a.n} {armyTotal > 0 && <span className="text-muted">({pct(a.n, armyTotal)}%)</span>}
                </span>
              </li>
            ))}
          </ol>
          <Link prefetch={false}
            href={`/${season.slug}/${eventSlug(winnerEvent)}`}
            className="inline-block text-sm font-bold underline underline-offset-4"
          >
            {season.name} winner prediction details
          </Link>
        </section>
      )}

      {open.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">
            Predict this week
          </h2>
          <ul className="space-y-2">
            {open.map((e) => {
              const n = Object.values(crowd[e.id] ?? {}).reduce((t, x) => t + x, 0);
              return (
                <li key={e.id} className="rounded-[18px] bg-violet-2 px-4 py-3.5">
                  <Link prefetch={false} href={`/${season.slug}/${eventSlug(e)}`} className="space-y-1">
                    <span className="block font-display text-lg font-bold leading-snug">{e.title}</span>
                    <span className="block text-sm text-muted">
                      {seoLine(e, season.name)}Locks {formatIST(e.lock_at)} IST
                      {n > 0 ? `, ${n} ${n === 1 ? "fan has" : "fans have"} picked` : ""}.
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {settled.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">
            Results so far: who called it
          </h2>
          <ul className="space-y-2">
            {settled.map((e) => {
              const counts = crowd[e.id] ?? {};
              const total = Object.values(counts).reduce((t, x) => t + x, 0);
              const right = e.winners.reduce((t, id) => t + (counts[id] ?? 0), 0);
              const answer = e.options
                .filter((o) => e.winners.includes(o.id))
                .map((o) => o.label)
                .join(" and ");
              return (
                <li key={e.id} className="rounded-[18px] bg-violet-2 px-4 py-3.5">
                  <Link prefetch={false} href={`/${season.slug}/${eventSlug(e)}`} className="space-y-1">
                    <span className="block font-display text-lg font-bold leading-snug">{e.title}</span>
                    <span className="block text-sm text-muted">
                      Answer: {answer}.{" "}
                      {total >= 10 ? `${pct(right, total)}% of signed-in fans called it.` : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {facts && <Faq items={seasonFaq(facts)} />}

      <SeasonLinks
        slug={season.slug}
        name={season.name}
        current={`/${season.slug}`}
        has={{
          winner: !!winnerEvent,
          eviction: events.some((e) => e.kind === "eviction"),
          contestants: !!winnerEvent,
        }}
      />

      <section className="space-y-3 text-[0.95rem] leading-relaxed text-muted">
        <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em] text-ink">
          How the predictions work
        </h2>
        <p>
          Before each episode you pick an answer: who goes out, who wins the task, who wins the season.
          Picks lock before the episode airs, so nobody can change their answer after a leak. A correct pick earns 50
          points, plus up to 50 more when few fans saw it coming.
        </p>
        <p>
          The fan count only includes signed-in players, one pick per account. Guest picks are kept but not counted.
        </p>
        <p>
          This is a fan prediction game, not the official {season.name} vote.
          {facts?.noOfficialVote ? "" : " Official voting happens on the show\u2019s streaming app."} Andaaza is fan
          made and not affiliated with the show, channel or producers.
        </p>
      </section>
    </article>
  );
}
