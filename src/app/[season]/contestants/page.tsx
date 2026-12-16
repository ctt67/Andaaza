import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs, Disclaimer, Faq, SeasonLinks } from "@/components/SeoBits";
import { loadSeason } from "@/lib/season-data";

export const revalidate = 300;
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ season: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: slug } = await params;
  const d = await loadSeason(slug);
  if (!d) return {};
  const n = d.season.name;
  const left = d.contestants.filter((c) => c.inHouse);
  const title = `${n} Contestants: Final ${left.length} and Who Fans Back`;
  const description = `${n} contestants still in the house: ${left.map((c) => c.name).join(", ")}. See each housemate's fan support and eviction predictions.`;
  return {
    title: { absolute: `${title} | Andaaza` },
    description,
    alternates: { canonical: `/${slug}/contestants` },
    openGraph: { title, description, url: `/${slug}/contestants` },
  };
}

export default async function ContestantsPage({ params }: Props) {
  const { season: slug } = await params;
  const d = await loadSeason(slug);
  if (!d || !d.contestants.length) notFound();
  const n = d.season.name;
  const left = d.contestants.filter((c) => c.inHouse);
  const gone = d.contestants.filter((c) => !c.inHouse);

  return (
    <article className="space-y-9">
      <Breadcrumbs items={[{ name: "Andaaza", path: "/" }, { name: `${n} predictions`, path: `/${slug}` }, { name: "Contestants", path: `/${slug}/contestants` }]} />
      <header className="space-y-3">
        <h1 className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.035em]">{n} contestants</h1>
        <p className="max-w-[44ch] leading-relaxed text-muted">
          {left.length} housemates are still in the running. Here&apos;s how many fans back each of them to win, ranked by the live
          Andaaza fan count.
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">Still in the house</h2>
        <ol className="space-y-1.5">
          {left.map((c) => (
            <li key={c.slug}>
              <Link prefetch={false} href={`/${slug}/contestants/${c.slug}`} className="flex items-center gap-3 rounded-[16px] bg-violet-2 px-4 py-3 hover:bg-violet-3">
                <span className="w-5 text-sm font-bold tabular-nums text-muted">{c.rank}</span>
                <span className="flex-1 font-display text-lg font-bold">{c.name}</span>
                <span className="text-sm font-bold tabular-nums">{d.armyTotal ? `${c.backersPct}% back to win` : ""}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {gone.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">Evicted</h2>
          <ul className="flex flex-wrap gap-2">
            {gone.map((c) => (
              <li key={c.slug}>
                <Link prefetch={false} href={`/${slug}/contestants/${c.slug}`} className="inline-flex rounded-full bg-violet-2 px-3.5 py-2 text-sm font-bold hover:bg-violet-3">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Faq
        items={[
          { q: `How many contestants are left in ${n}?`, a: `${left.length}: ${left.map((c) => c.name).join(", ")}.` },
          ...(left[0] && d.armyTotal
            ? [{ q: `Which ${n} contestant has the most fan support?`, a: `${left[0].name} leads the Andaaza fan count with ${left[0].backersPct}% of signed-in fans backing them to win. This is a fan poll, not the official vote.` }]
            : []),
        ]}
      />
      <SeasonLinks slug={slug} name={n} current={`/${slug}/contestants`} />
      <Disclaimer name={n} />
    </article>
  );
}
