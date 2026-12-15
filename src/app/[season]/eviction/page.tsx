import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs, Cta, Disclaimer, Faq, SeasonLinks } from "@/components/SeoBits";
import { istDate, loadSeason, total, updatedIST } from "@/lib/season-data";
import { pct, withShares } from "@/lib/seo";
import { formatIST, isLocked } from "@/lib/types";

export const revalidate = 300;
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ season: string }> };

// Roadies has vote-outs among Roadies, not public evictions of housemates.
function words(name: string) {
  const ro = /roadies/i.test(name);
  return ro
    ? { evicted: "voted out", eviction: "vote out", Evicted: "Voted Out", Eviction: "Vote Out", lineup: "Still in the game", next: "the next vote-out episode", whoIn: "Who can be voted out" }
    : { evicted: "evicted", eviction: "eviction", Evicted: "Evicted", Eviction: "Eviction", lineup: "Nominated this week", next: "the next Weekend Ka Vaar", whoIn: "Who is nominated" };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: slug } = await params;
  const d = await loadSeason(slug);
  if (!d) return {};
  const n = d.season.name;
  const w = words(n);
  const e = d.evictionEvent;
  // Titles under ~60 characters in the searcher's own words; live fan numbers in the description.
  const t = e ? total(d.crowd, e.id) : 0;
  const shares = e
    ? e.options
        .map((o) => ({ label: o.label, pct: t ? Math.round(((d.crowd[e.id]?.[o.id] ?? 0) * 100) / t) : 0 }))
        .sort((a, b) => b.pct - a.pct)
    : [];
  const out = e && e.status === "settled" ? e.options.filter((o) => e.winners.includes(o.id)).map((o) => o.label) : [];
  let title: string;
  let description: string;
  if (e && out.length) {
    const called = shares.filter((r) => out.includes(r.label)).reduce((s, r) => s + r.pct, 0);
    title = `Who Got ${w.Evicted} From ${n}? ${out.join(" and ")} Out`;
    description = `${out.join(" and ")} ${out.length > 1 ? "were" : "was"} ${w.evicted} from ${n}.${t >= 5 ? ` ${called}% of Andaaza fans called it.` : ""} Predict the next ${w.eviction} free and see if you beat the crowd.`;
  } else if (e) {
    title = `Who Will Be ${w.Evicted} From ${n} This Week? Fan Vote`;
    const lead = t >= 5 && shares[0] ? ` Fans say ${shares[0].label} goes (${shares[0].pct}% of picks).` : "";
    description = `${w.lineup}: ${e.options.map((o) => o.label).join(", ")}.${lead} Make your ${w.eviction} pick free, then see who called it right.`;
  } else {
    title = `${n} ${w.Eviction} This Week: Fan Prediction`;
    description = `Predict who gets ${w.evicted} from ${n} each week, before the episode airs. Free, no betting.`;
  }
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/${slug}/eviction` },
    openGraph: { title, description, url: `/${slug}/eviction` },
  };
}

export default async function EvictionPage({ params }: Props) {
  const { season: slug } = await params;
  const d = await loadSeason(slug);
  if (!d || !d.evictionEvent) notFound();
  const { season, evictionEvent: e, crowd } = d;
  const n = season.name;
  const w = words(n);
  const ro = /roadies/i.test(n);
  const t = e ? total(crowd, e.id) : 0;
  const locked = e ? isLocked(e) : false;
  const settled = e?.status === "settled";
  const showSplit = Boolean(e && locked && t > 0);
  const rows = e
    ? withShares(
        e.options
          .map((o) => ({ ...o, n: crowd[e.id]?.[o.id] ?? 0, out: e.winners.includes(o.id) }))
          .sort((a, b) => (showSplit ? b.n - a.n : 0) || a.label.localeCompare(b.label)),
      )
    : [];
  const out = rows.filter((r) => r.out).map((r) => r.label);
  const right = rows.filter((r) => r.out).reduce((s, r) => s + r.n, 0);
  const top = showSplit ? rows[0] : undefined;
  const past = d.events
    .filter((x) => x.kind === "eviction" && x.status === "settled" && x.id !== e?.id)
    .sort((a, b) => b.lock_at.localeCompare(a.lock_at));
  const slugOf = (label: string) => d.contestants.find((c) => c.name === label)?.slug ?? "";

  const faq = [
    e && {
      q: `Who will be ${w.evicted} from ${n} this week?`,
      a: settled
        ? `${out.join(" and ")} ${out.length > 1 ? "were" : "was"} ${w.evicted}.${t ? ` ${pct(right, t)}% of signed-in fans on Andaaza called it.` : ""}`
        : locked && top
          ? `Picks are locked. Most fans on Andaaza picked ${top.label} (${pct(top.n, t)}%) to go. The result comes with the episode.`
          : `Fans are locking their picks until ${istDate(e.lock_at)}. The fan split shows once picks lock, so nobody just copies the crowd.`,
    },
    e && { q: `${w.whoIn} in ${n} this week?`, a: `${w.lineup}: ${e.options.map((o) => o.label).join(", ")}.` },
    { q: "Is this the official vote?", a: ro ? `No. This is a free fan prediction game. Vote-outs on the show are decided by the Roadies themselves, and picks here don't affect them.` : `No. This is a free fan prediction game. Voting to save housemates happens on the show's streaming app, and picks here don't affect it.` },
  ].filter((x): x is { q: string; a: string } => Boolean(x));

  return (
    <article className="space-y-9">
      <Breadcrumbs items={[{ name: "Andaaza", path: "/" }, { name: `${n} predictions`, path: `/${slug}` }, { name: `This week's ${w.eviction}`, path: `/${slug}/eviction` }]} />
      <header className="space-y-4">
        <h1 className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.035em]">
          {settled ? `${out.join(" and ")} ${w.evicted} from ${n}` : `Who will be ${w.evicted} from ${n} this week?`}
        </h1>
        {e && <p className="font-display text-xl font-bold text-muted">{e.title}</p>}
        <p className="max-w-[44ch] leading-relaxed text-muted">
          {!e
            ? `No ${w.eviction} pick is open right now. Check back before ${w.next}.`
            : settled
              ? `The result is in.${t >= 10 ? ` ${pct(right, t)}% of ${t} signed-in fans called it.` : ""}`
              : locked
                ? `Picks locked ${formatIST(e.lock_at)} IST. The result comes with the episode.`
                : `Picks lock ${formatIST(e.lock_at)} IST, before the episode airs.${t ? ` ${t} signed-in ${t === 1 ? "fan has" : "fans have"} picked.` : ""} Updated ${updatedIST()} IST.`}
        </p>
        {e && !locked && <Cta href={`/play/${slug}#e-${e.id}`}>{`Lock your ${w.eviction} pick`}</Cta>}
      </header>

      {e && (
        <section className="space-y-2">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">
            {showSplit ? "What fans picked" : w.lineup}
          </h2>
          <ol className="space-y-1.5">
            {rows.map((r) => (
              <li key={r.id} className={`relative flex items-center justify-between gap-3 overflow-hidden rounded-[16px] px-4 py-3 ${r.out ? "bg-rani text-white" : "bg-violet-2"}`}>
                {showSplit && <span aria-hidden className="absolute inset-y-0 left-0 bg-white/[0.08]" style={{ width: `${r.share}%` }} />}
                {slugOf(r.label) ? (
                  <a href={`/${slug}/contestants/${slugOf(r.label)}`} className="relative font-display text-lg font-bold hover:underline">
                    {r.label}
                    {r.out && <span className="ml-2 text-xs font-extrabold">{w.evicted}</span>}
                  </a>
                ) : (
                  <span className="relative font-display text-lg font-bold">
                    {r.label}
                    {r.out && <span className="ml-2 text-xs font-extrabold">{w.evicted}</span>}
                  </span>
                )}
                {showSplit && <span className="relative text-sm font-bold tabular-nums">{r.share}%</span>}
              </li>
            ))}
          </ol>
          {!showSplit && !locked && <p className="text-sm text-muted">The fan split shows here once picks lock.</p>}
        </section>
      )}

      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">{ro ? "Past vote-outs" : "Past evictions"}</h2>
          <ul className="space-y-1.5">
            {past.map((p) => {
              const pt = total(crowd, p.id);
              const r = p.winners.reduce((s, id) => s + (crowd[p.id]?.[id] ?? 0), 0);
              return (
                <li key={p.id} className="rounded-[16px] bg-violet-2 px-4 py-3 text-sm">
                  <span className="font-bold">{p.options.filter((o) => p.winners.includes(o.id)).map((o) => o.label).join(" and ")}</span>
                  <span className="text-muted"> {w.evicted}, {istDate(p.lock_at)}{pt ? `. ${pct(r, pt)}% of fans called it` : ""}.</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Faq items={faq} />
      <SeasonLinks slug={slug} name={n} current={`/${slug}/eviction`} />
      <Disclaimer name={n} />
    </article>
  );
}
