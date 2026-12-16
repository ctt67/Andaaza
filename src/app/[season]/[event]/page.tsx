import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { getEvents, getSeasonBySlug } from "@/lib/game";
import { eventSlug, findEventBySlug, getCrowd, pct, publicClient, seoTitle, withShares } from "@/lib/seo";
import { formatIST, isLocked } from "@/lib/types";

export const revalidate = 300;

// Pages are built on first visit, then cached and refreshed every 5 minutes.
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ season: string; event: string }> };

async function load(seasonSlug: string, slug: string) {
  const supabase = publicClient();
  const season = await getSeasonBySlug(supabase, seasonSlug);
  if (!season) return null;
  const events = await getEvents(supabase, season.id);
  const event = findEventBySlug(events, slug);
  if (!event) return null;
  return { supabase, season, event };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: s, event: slug } = await params;
  const found = await load(s, slug);
  if (!found) return {};
  const { season, event } = found;
  const title = seoTitle(event, season.name);
  const names = event.options.map((o) => o.label).join(", ");
  const description =
    event.status === "settled"
      ? `${title}: the result is in. See the answer and how many fans called it on Andaaza.`
      : `${title} ${names}. Lock your pick before ${formatIST(event.lock_at)} IST and see who fans are backing.`;
  const url = `/${season.slug}/${eventSlug(event)}`;
  // The season's winner page covers the same question, so search engines should rank that one.
  const canonical = event.kind === "winner" ? `/${season.slug}/winner` : url;
  return {
    title: { absolute: `${title} | Andaaza` },
    description,
    alternates: { canonical },
    openGraph: { title, description, url },
  };
}

export default async function EventPage({ params }: Props) {
  const { season: s, event: slug } = await params;
  const found = await load(s, slug);
  if (!found) notFound();
  const { supabase, season, event } = found;

  // Old or mistyped words before the id: send search engines to the one true address.
  const canonical = eventSlug(event);
  if (slug !== canonical) permanentRedirect(`/${season.slug}/${canonical}`);

  const counts = (await getCrowd(supabase, [event.id]))[event.id] ?? {};
  const total = Object.values(counts).reduce((t, x) => t + x, 0);
  const locked = isLocked(event);
  const settled = event.status === "settled";
  // The split is public for the winner pick (the fan army) and once a pick has locked.
  // Before that it stays hidden, like on the game page, so nobody copies the crowd.
  const showSplit = total > 0 && (event.kind === "winner" || locked);
  const rows = withShares(
    event.options
      .map((o) => ({ id: o.id, label: o.label, n: counts[o.id] ?? 0, won: event.winners.includes(o.id) }))
      .sort((a, b) => (showSplit ? b.n - a.n : 0) || a.label.localeCompare(b.label)),
  );
  const right = rows.filter((r) => r.won).reduce((t, r) => t + r.n, 0);
  const answer = rows
    .filter((r) => r.won)
    .map((r) => r.label)
    .join(" and ");

  return (
    <article className="space-y-8">
      <nav className="text-sm font-semibold text-muted">
        <Link prefetch={false} href={`/${season.slug}`} className="underline underline-offset-4 hover:text-ink">
          {season.name} predictions
        </Link>
      </nav>

      <header className="space-y-3">
        <h1 className="font-display text-[2.3rem] font-extrabold leading-[0.98] tracking-[-0.03em]">
          {seoTitle(event, season.name)}
        </h1>
        <p className="font-display text-xl font-bold text-muted">{event.title}</p>
        <p className="text-sm leading-relaxed text-muted">
          {settled
            ? `Result: ${answer}. ${total >= 10 ? `${pct(right, total)}% of ${total} signed-in fans called it.` : ""}`
            : event.status === "void"
              ? "This prediction was cancelled. No points were given."
              : locked
                ? `Picks locked ${formatIST(event.lock_at)} IST. The result comes in after the episode.`
                : `Picks lock ${formatIST(event.lock_at)} IST, before the episode airs. ${
                    total > 0 ? `${total} signed-in ${total === 1 ? "fan has" : "fans have"} picked so far.` : ""
                  }`}
        </p>
        {!locked && (
          <Link prefetch={false}
            href={`/play/${season.slug}#e-${event.id}`}
            className="inline-flex rounded-full bg-rani px-5 py-3 font-display text-lg font-extrabold text-white hover:brightness-110"
          >
            Lock your pick
          </Link>
        )}
      </header>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-bold">
          {showSplit ? "What fans picked" : `The ${rows.length} options`}
        </h2>
        <ol className="space-y-1.5">
          {rows.map((r) => (
            <li
              key={r.id}
              className={`relative flex items-center justify-between gap-3 overflow-hidden rounded-[16px] px-4 py-3 ${
                r.won ? "bg-rani text-white" : "bg-violet-2"
              }`}
            >
              {showSplit && (
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 bg-white/[0.08]"
                  style={{ width: `${r.share}%` }}
                />
              )}
              <span className="relative font-display text-lg font-bold">
                {r.label}
                {r.won && <span className="ml-2 text-xs font-extrabold">result</span>}
              </span>
              {showSplit && (
                <span className="relative text-sm font-bold tabular-nums">
                  {r.share}% ({r.n})
                </span>
              )}
            </li>
          ))}
        </ol>
        {!showSplit && !locked && (
          <p className="text-sm text-muted">The fan split shows here once picks lock. Make yours before then.</p>
        )}
      </section>

      <p className="text-xs leading-relaxed text-muted">
        A fan prediction game, not the official {season.name} vote. Andaaza is fan made and not affiliated with the
        show, channel or producers.
      </p>
    </article>
  );
}
