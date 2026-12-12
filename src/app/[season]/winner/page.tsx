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

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: slug } = await params;
  const d = await loadSeason(slug);
  if (!d) return {};
  const n = d.season.name;
  const done = d.winnerEvent?.status === "settled";
  const winner = d.winnerEvent?.options.find((o) => d.winnerEvent!.winners.includes(o.id))?.label;
  const finale = d.winnerEvent
    ? new Date(d.winnerEvent.lock_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })
    : "";
  const ranked = [...d.contestants].filter((c) => c.backers > 0).sort((a, b) => b.backers - a.backers);
  const live = d.armyTotal >= 5 && ranked[0]
    ? `${ranked[0].name} leads with ${ranked[0].backersPct}% of fan picks${ranked[1] ? `, ${ranked[1].name} ${ranked[1].backersPct}%` : ""}. `
    : "";
  const title = done && winner
    ? `Who Won ${n}? ${winner} Is the Winner`
    : `Who Will Win ${n}? Live Fan Vote${finale && !done ? `, Finale ${finale}` : ""}`;
  const description = done && winner
    ? `${winner} won ${n}. See who fans backed to win, how many called it, and the runner-up.`
    : `${live}Pick your ${n} winner free before the finale${finale ? ` on ${finale}` : ""} and see if you called it. No money, no betting.`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/${slug}/winner` },
    openGraph: { title, description, url: `/${slug}/winner` },
  };
}

export default async function WinnerPage({ params }: Props) {
  const { season: slug } = await params;
  const d = await loadSeason(slug);
  if (!d || !d.winnerEvent) notFound();
  const { season, winnerEvent: w, crowd } = d;
  const n = season.name;
  const done = w?.status === "settled";
  const winner = w?.options.find((o) => w.winners.includes(o.id))?.label;
  const runnerEvent = d.events.find((e) => e.kind === "runner_up" && e.status === "settled");
  const runner = runnerEvent?.options.find((o) => runnerEvent.winners.includes(o.id))?.label;
  const wTotal = w ? total(crowd, w.id) : 0;
  const calledIt = w && done ? w.winners.reduce((t, id) => t + (crowd[w.id]?.[id] ?? 0), 0) : 0;
  const inHouse = d.contestants.filter((c) => c.inHouse);
  const [first, second, third] = inHouse;

  const faq = [
    done && winner
      ? { q: `Who won ${n}?`, a: `${winner} won ${n}.${wTotal ? ` On Andaaza, ${pct(calledIt, wTotal)}% of ${wTotal} signed-in fans had picked ${winner} to win before the finale.` : ""}${runner ? ` ${runner} was the runner-up.` : ""}` }
      : first && d.armyTotal
        ? { q: `Who will win ${n}?`, a: `Nobody knows until the finale, but on Andaaza ${first.name} leads the fan count with ${first.backersPct}% of signed-in fans backing them to win${second ? `, followed by ${second.name} (${second.backersPct}%)` : ""}${third ? ` and ${third.name} (${third.backersPct}%)` : ""}. This is a fan prediction, not the official vote.` }
        : null,
    inHouse.length ? { q: `Who are the ${n} finalists?`, a: `Still in the running: ${inHouse.map((c) => c.name).join(", ")}.` } : null,
    w && !isLocked(w) ? { q: `Until when can I predict the ${n} winner?`, a: `Winner picks on Andaaza lock on ${istDate(w.lock_at)} at ${formatIST(w.lock_at).split(", ").pop()} IST, before the finale airs. After that nobody can change their pick.` } : null,
    { q: "Is this the official Bigg Boss vote?", a: `No. Andaaza is a free fan prediction game. Official voting for ${n} happens on the show's streaming app. Picks here don't affect the show.` },
  ].filter((x): x is { q: string; a: string } => Boolean(x));

  return (
    <article className="space-y-9">
      <Breadcrumbs items={[{ name: "Andaaza", path: "/" }, { name: `${n} predictions`, path: `/${slug}` }, { name: done ? "Winner" : "Who will win", path: `/${slug}/winner` }]} />
      <header className="space-y-4">
        <h1 className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.035em]">
          {done && winner ? `${winner} won ${n}` : `Who will win ${n}?`}
        </h1>
        <p className="max-w-[44ch] leading-relaxed text-muted">
          {done && winner
            ? `${winner} lifted the ${n} trophy.${runner ? ` ${runner} finished runner-up.` : ""} Here's who the fans backed before the finale.`
            : `Fans on Andaaza pick who they think wins ${n}, one pick per account. This is the live count. Updated ${updatedIST()} IST.`}
        </p>
        {w && !isLocked(w) && <Cta href={`/play/${slug}#e-${w.id}`}>Pick your winner</Cta>}
      </header>

      {w && (
        <section className="space-y-3">
          <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">
            {done ? "Who fans backed to win" : `${n} fan poll: who's leading`}
          </h2>
          <p className="text-sm text-muted">
            {wTotal ? `${wTotal} signed-in ${wTotal === 1 ? "fan" : "fans"} picked a winner.` : "No signed-in picks yet. Be the first."}
          </p>
          <ol className="space-y-1.5">
            {withShares(
              w.options
                .map((o) => ({ ...o, n: crowd[w.id]?.[o.id] ?? 0, won: w.winners.includes(o.id) }))
                .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)),
            ).map((o, i) => (
                <li key={o.id} className={`relative flex items-center gap-3 overflow-hidden rounded-[16px] px-4 py-3 ${o.won ? "bg-rani text-white" : "bg-violet-2"}`}>
                  <span aria-hidden className="absolute inset-y-0 left-0 bg-white/[0.08]" style={{ width: `${o.share}%` }} />
                  <span className="relative w-5 text-sm font-bold tabular-nums opacity-70">{i + 1}</span>
                  <a href={`/${slug}/contestants/${d.contestants.find((c) => c.name === o.label)?.slug ?? ""}`} className="relative flex-1 font-display text-lg font-bold hover:underline">
                    {o.label}
                    {o.won && <span className="ml-2 text-xs font-extrabold">winner</span>}
                  </a>
                  <span className="relative text-sm font-bold tabular-nums">
                    {o.share}% ({o.n})
                  </span>
                </li>
              ))}
          </ol>
        </section>
      )}

      <Faq items={faq} />
      <SeasonLinks slug={slug} name={n} current={`/${slug}/winner`} />
      <Disclaimer name={n} />
    </article>
  );
}
