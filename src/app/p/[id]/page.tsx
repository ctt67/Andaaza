import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ShareButtons from "@/components/ShareButtons";
import { BRAND } from "@/lib/brand";
import { siteUrl } from "@/lib/env";
import { getReceipt, sharePct } from "@/lib/receipt";
import { formatIST } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const r = await getReceipt(id);
  if (!r) return { title: "Receipt not found" };
  const title = `${r.display_name} called it: ${r.option_label}`;
  return { title, description: `${r.event_title} (${r.season_name})`, openGraph: { title } };
}

export default async function ReceiptPage({ params }: Params) {
  const { id } = await params;
  const r = await getReceipt(id);
  if (!r) notFound();

  const pct = sharePct(r);
  const url = `${siteUrl()}/p/${r.pick_id}`;

  return (
    <div className="space-y-6">
      <div className="space-y-4 rounded-3xl bg-[var(--accent-2)] p-6 text-black">
        <p className="text-xs font-bold uppercase tracking-widest">Receipt</p>
        <p className="text-sm font-semibold">{r.display_name} called it</p>
        <p className="text-4xl font-black leading-none">{r.option_label}</p>
        <p className="text-sm">
          {r.event_title} <span className="opacity-60">· {r.season_name}</span>
        </p>
        <div className="space-y-1 border-t border-black/20 pt-3 text-sm">
          <p>Picked {formatIST(r.picked_at)} IST</p>
          {pct !== null && <p>{pct}% of fans made the same call</p>}
          {r.event_status === "settled" && (
            <p className="text-lg font-black">
              {r.is_correct ? `Called it. +${r.points ?? 0} points` : "Missed this one"}
            </p>
          )}
          {r.event_status === "void" && <p className="font-bold">This one was cancelled</p>}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm text-white/70">Show everyone you called it first.</p>
        <ShareButtons url={url} text={`Pehle bola tha: ${r.option_label}. ${r.event_title}`} />
      </div>

      <Link
        href="/"
        className="block rounded-full bg-[var(--accent)] px-5 py-3 text-center font-bold text-black"
      >
        Make your own pick on {BRAND.name}
      </Link>
    </div>
  );
}
