import webpush from "web-push";
import { siteUrl } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/server";

// Sends a result notification to every browser that allowed push, once per settled question.
// Called from the 10-minute notify job. Safe to call any time.

type PendingPush = {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_id: string;
  event_id: string;
  event_title: string;
  season_slug: string;
  picked: string;
  called: boolean;
  winners: string | null;
  points: number;
  signed_in: boolean;
};

export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export async function sendResultPushes(): Promise<{ sent: number; failed: number; note?: string }> {
  if (!pushConfigured()) return { sent: 0, failed: 0, note: "push keys not set" };
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:results@andaaza.in",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  const db = supabaseAdmin();
  const { data, error } = await db.rpc("pending_pushes");
  if (error) return { sent: 0, failed: 0, note: error.message };
  const rows = (data ?? []) as PendingPush[];

  const users = [...new Set(rows.map((r) => r.user_id))];
  const armyOf = new Map<string, { label: string; rank_now: number; evicted: boolean }>();
  if (users.length) {
    const { data: ar } = await db.rpc("user_armies", { p_users: users });
    for (const a of (ar ?? []) as { user_id: string; season_slug: string; label: string; rank_now: number; evicted: boolean }[]) {
      armyOf.set(`${a.user_id}:${a.season_slug}`, { label: a.label, rank_now: Number(a.rank_now), evicted: a.evicted });
    }
  }

  let sent = 0;
  let failed = 0;
  for (const r of rows.slice(0, 300)) {
    const army = armyOf.get(`${r.user_id}:${r.season_slug}`);
    const armyLine = army && !army.evicted ? ` ${army.label} Army is #${army.rank_now}.` : "";
    const body = r.called
      ? r.signed_in
        ? `You called it. +${r.points} points.${armyLine}`
        : `You called it. +${r.points} guest points. Sign in to double them.${armyLine}`
      : `Missed. It was ${r.winners ?? "someone else"}.`;
    const payload = JSON.stringify({
      title: `Result: ${r.event_title}`,
      body,
      url: `${siteUrl()}/play/${r.season_slug}?s=push`,
      tag: `result-${r.event_id}`,
    });
    try {
      await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload, { TTL: 60 * 60 * 24 });
      sent += 1;
      await db.from("push_log").upsert({ endpoint: r.endpoint, event_id: r.event_id }, { onConflict: "endpoint,event_id" });
    } catch (err) {
      failed += 1;
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // The browser unsubscribed or the subscription expired.
        await db.from("push_subscriptions").delete().eq("endpoint", r.endpoint);
      } else {
        const { data: sub } = await db.from("push_subscriptions").select("failures").eq("endpoint", r.endpoint).maybeSingle();
        await db.from("push_subscriptions").update({ failures: (sub?.failures ?? 0) + 1 }).eq("endpoint", r.endpoint);
        console.error("push failed:", status, (err as Error).message);
      }
    }
  }
  return { sent, failed };
}
