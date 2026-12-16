import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs, Cta, Disclaimer, Faq, SeasonLinks } from "@/components/SeoBits";
import { istDate, loadSeason, total } from "@/lib/season-data";
import { eventSlug, pct, seoTitle, slugify } from "@/lib/seo";
import { isLocked } from "@/lib/types";

export const revalidate = 300;
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ season: string; name: string }> };

async function load(seasonSlug: string, name: string) {
  const d = await loadSeason(seasonSlug);
  const c = d?.contestants.find((x) => x.slug === name);
  return d && c ? { d, c } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season, name } = await params;
  const f = await load(season, name);
  if (!f) return {};
  const { d, c } = f;
  const n = d.season.name;
  const title = c.inHouse ? `Will ${c.name} Win ${n}? Fan Support and Predictions` : `${c.name} in ${n}: Eviction and Fan Predictions`;
  const description = c.inHouse
    ? `${c.name} is ${c.rank ? `#${c.rank}` : "in"} in the ${n} fan count${d.armyTotal ? ` with ${c.backersPct}% of fans backing a win` : ""}. See eviction predictions and lock your pick.`
    : `${c.name} was evicted from ${n}. See how many fans saw it coming.`;
  return {
    title: { absolute: `${title} | Andaaza` },
    description,
    alternates: { canonical: `/${season}/contestants/${name}` },
    openGraph: { title, description, url: `/${season}/contestants/${name}` },
  };
}

export default async function ContestantPage({ params }: Props) {
  const { season: slug, name } = await params;
  const f = await load(slug, name);
  if (!f) notFound();
  const { d, c } = f;
  const n = d.season.name;
  // Every question this housemate is an answer to, newest first.
  const involved = d.events
    .filter((e) => e.status !== "void" && e.options.some((o) => slugify(o.label) === c.slug))
    .sort((a, b) => b.lock_at.localeCompare(a.lock_at));
  const nominated = d.evictionEvent && !isLocked(d.evictionEvent) && d.evictionEvent.options.some((o) => slugify(o.label) === c.slug);

  const faq = [
    c.inHouse
      ? { q: `Will ${c.name} win ${n}?`, a: `Nobody knows until the finale. On Andaaza, ${c.name} is ${c.rank ? `#${c.rank} of ${d.contestants.filter((x) => x.inHouse).length}` : "in the running"} in the fan count${d.armyTotal ? `, with ${c.backersPct}% of signed-in fans backing a win` : ""}. This is a fan poll, not the official vote.` }
      : { q: `Is ${c.name} evicted from ${n}?`, a: `Yes.${c.evictedIn ? ` ${c.name} was evicted around ${istDate(c.evictedIn.lock_at)}.` : ""}` },
    nominated ? { q: `Is ${c.name} nominated this week?`, a: `Yes, ${c.name} is among this week's nominees. Fans are predicting the eviction until ${istDate(d.evictionEvent!.lock_at)}.` } : null,
  ].filter((x): x is { q: string; a: string } => Boolean(x));

  return (
    <article className="space-y-9">
      <Breadcrumbs items={[{ name: "Andaaza", path: "/" }, { name: `${n} predictions`, path: `/${slug}` }, { name: "Contestants", path: `/${slug}/contestants` }, { name: c.name, path: `/${slug}/contestants/${c.slug}` }]} />
      <header className="space-y-4">
        <h1 className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.035em]">
          {c.name} in {n}
        </h1>
        <p className="max-w-[44ch] leading-relaxed text-muted">
          {c.inHouse
            ? `Still in the house.${c.rank ? ` #${c.rank} in the Andaaza fan count${d.armyTotal ? `, with ${c.backers} signed-in ${c.backers === 1 ? "fan" : "fans"} (${c.backersPct}%) backing ${c.name} to win` : ""}.` : ""}${nominated ? " Nominated for eviction this week." : ""}`
            : `Evicted from ${n}.`}
        </p>
        {c.inHouse && d.winnerEvent && !isLocked(d.winnerEvent) && <Cta href={`/play/${slug}#e-${d.winnerEvent.id}`}>Back {c.name} to win</Cta>}
      </header>

      {involved.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">{c.name} predictions</h2>
          <ul className="space-y-1.5">
            {involved.map((e) => {
              const opt = e.options.find((o) => slugify(o.label) === c.slug)!;
              const t = total(d.crowd, e.id);
              const mine = d.crowd[e.id]?.[opt.id] ?? 0;
              const visible = isLocked(e) || e.kind === "winner";
              const result = e.status === "settled" ? (e.winners.includes(opt.id) ? "Yes" : "No") : null;
              return (
                <li key={e.id}>
                  <Link prefetch={false} href={`/${slug}/${eventSlug(e)}`} className="block space-y-1 rounded-[16px] bg-violet-2 px-4 py-3 hover:bg-violet-3">
                    <span className="block font-display text-base font-bold">{seoTitle(e, n)}</span>
                    <span className="block text-sm text-muted">
                      {visible && t ? `${pct(mine, t)}% of fans picked ${c.name}.` : isLocked(e) ? "" : `Open until ${istDate(e.lock_at)}.`}
                      {result ? ` Result: ${result === "Yes" ? `${c.name}` : "someone else"}.` : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Faq items={faq} />
      <SeasonLinks slug={slug} name={n} />
      <Disclaimer name={n} />
    </article>
  );
}
