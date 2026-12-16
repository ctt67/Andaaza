import type { Metadata } from "next";
import { copy, langFor } from "@/lib/copy";
import Link from "next/link";
import { notFound } from "next/navigation";
import ShareButtons from "@/components/ShareButtons";
import { siteUrl } from "@/lib/env";
import { crowdLine, getReceipt } from "@/lib/receipt";
import { formatIST } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const r = await getReceipt(id);
  if (!r) return { title: "Proof card not found" };
  const title = `${copy(langFor({ name: r.season_name })).receiptLead(r.display_name)}: ${r.option_label}`;
  return { title, description: `${r.event_title}, ${r.season_name}`, openGraph: { title } };
}

export default async function SabootPage({ params }: Params) {
  const { id } = await params;
  const r = await getReceipt(id);
  if (!r) notFound();

  const url = `${siteUrl()}/p/${r.pick_id}`;
  const settled = r.event_status === "settled";
  const t = copy(langFor({ name: r.season_name }));
  const stampText = settled ? (r.is_correct ? t.receiptRight : t.receiptWrong) : t.stampSaved;

  return (
    <div className="space-y-8">
      <article className="relative overflow-hidden rounded-[28px] bg-ink px-6 pb-7 pt-6 text-violet">
        <div className="flex items-baseline justify-between">
          <p className="font-display text-xl font-extrabold tracking-[-0.02em]">{t.proof}</p>
          <p className="text-sm font-semibold opacity-70">{formatIST(r.picked_at)} IST</p>
        </div>

        <p className="mt-8 font-semibold">
          {t.receiptLead(r.display_name)}
          {r.doubled && <span className="ml-2 rounded-md bg-marigold px-2 py-0.5 text-sm font-bold">Double down</span>}
        </p>
        <p className="mt-1 font-display text-[3.1rem] font-extrabold leading-[0.95] tracking-[-0.04em]">
          {r.option_label}
        </p>
        <p className="mt-3 text-[0.95rem] leading-snug opacity-75">
          {r.event_title}
          <br />
          {r.season_name}
        </p>

        <div className="relative mt-8 flex items-center justify-between gap-4 border-t-2 border-dashed border-violet/25 pt-5">
          <span aria-hidden className="absolute -left-10 top-0 h-8 w-8 -translate-y-1/2 rounded-full bg-violet" />
          <span aria-hidden className="absolute -right-10 top-0 h-8 w-8 -translate-y-1/2 rounded-full bg-violet" />
          {settled ? (
            <p className="font-display text-2xl font-extrabold leading-tight tracking-[-0.02em]">
              {r.is_correct ? `Called it. +${r.points ?? 0} points` : "Missed this one"}
            </p>
          ) : r.event_status === "void" ? (
            <p className="font-display text-xl font-bold leading-snug">This question was cancelled</p>
          ) : (
            <p className="font-display text-xl font-bold leading-snug">{crowdLine(r)}</p>
          )}
          <span
            className={`stamp shrink-0 rounded-lg border-[3px] px-3 py-1 font-display text-2xl font-extrabold ${
              settled && !r.is_correct ? "border-violet/60 text-violet/60" : "border-rani text-rani"
            }`}
          >
            {stampText}
          </span>
        </div>
      </article>

      <div className="space-y-3">
        <p className="text-sm text-muted">Show everyone you called it first.</p>
        <ShareButtons url={url} text={t.receiptShare(r.option_label)} kind="saboot" />
      </div>

      <Link prefetch={false}
        href="/"
        className="block rounded-full bg-rani px-5 py-4 text-center font-display text-lg font-bold text-white"
      >
        {t.receiptCta}
      </Link>
    </div>
  );
}
