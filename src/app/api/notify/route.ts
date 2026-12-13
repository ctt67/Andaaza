import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/env";
import { emailConfigured, sendEmail, unsubscribeUrl } from "@/lib/email";
import { composeResultEmail, type Open, type Pending, type UserArmy } from "@/lib/result-email";
import { supabaseAdmin } from "@/lib/supabase/server";
import { sendResultPushes } from "@/lib/push";

// Sends one email per player with how their newly settled picks went, plus what's open next.
// Called every 10 minutes by a Supabase cron job. Safe to call any time: it only sends results
// that haven't been emailed, and marks each pick once it's done.
export const dynamic = "force-dynamic";

const MAX_PER_RUN = 80; // stays under free daily caps (Brevo 300, Resend 100) across a few runs



export async function GET() {
  return run();
}
export async function POST() {
  return run();
}

async function run() {
  // Push first: it reaches guests too, and doesn't depend on the email provider.
  const push = await sendResultPushes().catch((e) => ({ sent: 0, failed: 0, note: String(e) }));
  const out = await runEmails();
  const body = await out.json();
  return NextResponse.json({ ...body, push }, { status: out.status });
}

async function runEmails() {
  if (!emailConfigured()) return NextResponse.json({ sent: 0, note: "No email provider key set" });

  const db = supabaseAdmin();
  const { data, error } = await db.rpc("pending_result_emails");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []) as Pending[];
  if (!rows.length) return NextResponse.json({ sent: 0 });

  // Opted-out players: mark their picks handled and move on.
  const optedOut = rows.filter((r) => r.opted_out);
  if (optedOut.length) {
    const { error: skipError } = await db.from("result_emails").upsert(
      optedOut.map((r) => ({ pick_id: r.pick_id, user_id: r.user_id, skipped: true })),
      { onConflict: "pick_id" },
    );
    if (skipError) return NextResponse.json({ error: `Could not record sends: ${skipError.message}` }, { status: 500 });
  }

  const byUser = new Map<string, Pending[]>();
  for (const r of rows) if (!r.opted_out) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);

  // Overall rank and what's still open, for the "what next" part of the email.
  const [{ data: board }, { data: openRows }] = await Promise.all([
    db.rpc("get_leaderboard", { p_season: null }),
    db
      .from("events")
      .select("title,lock_at,seasons!inner(slug,name,status)")
      .eq("status", "open")
      .neq("kind", "poll")
      .eq("seasons.status", "live")
      .gt("lock_at", new Date().toISOString())
      .order("lock_at")
      .limit(40),
  ]);
  const rank = new Map(((board ?? []) as { user_id: string }[]).map((b, i) => [b.user_id, i + 1]));
  const { data: armyRows } = await db.rpc("user_armies", { p_users: [...byUser.keys()] });
  const armyOf = new Map<string, UserArmy>();
  for (const a of (armyRows ?? []) as (UserArmy & { user_id: string })[]) {
    armyOf.set(`${a.user_id}:${a.season_slug}`, { ...a, rank_now: Number(a.rank_now), points: Number(a.points) });
  }
  const open: Open[] = ((openRows ?? []) as unknown as { title: string; lock_at: string; seasons: { slug: string; name: string } }[]).map(
    (o) => ({ title: o.title, lock_at: o.lock_at, slug: o.seasons.slug, season: o.seasons.name }),
  );

  let sent = 0;
  const failures: string[] = [];
  for (const [userId, picks] of byUser) {
    if (sent >= MAX_PER_RUN) break;
    const msg = compose(picks, rank.get(userId), open, userId, armyOf.get(`${userId}:${picks[0].season_slug}`));
    const res = await sendEmail({ to: picks[0].email, ...msg, unsubscribe: unsubscribeUrl(userId) });
    if (!res.ok) {
      failures.push(res.error ?? "unknown");
      if (failures.length >= 3) break; // provider problem: stop and try again next run
      continue;
    }
    sent += 1;
    const { error: markError } = await db.from("result_emails").upsert(
      picks.map((p) => ({ pick_id: p.pick_id, user_id: userId })),
      { onConflict: "pick_id" },
    );
    // If we can't record the send, stop now: carrying on would email the same people again next run.
    if (markError) return NextResponse.json({ sent, error: `Could not record sends: ${markError.message}` }, { status: 500 });
  }

  return NextResponse.json({ sent, failures: failures.slice(0, 3) });
}

function compose(picks: Pending[], rank: number | undefined, open: Open[], userId: string, army?: UserArmy) {
  return composeResultEmail(picks, rank, open, siteUrl(), unsubscribeUrl(userId), army);
}
