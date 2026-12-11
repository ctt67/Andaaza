import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/env";
import { emailConfigured, escapeHtml, sendEmail, unsubscribeUrl } from "@/lib/email";
import { supabaseAdmin } from "@/lib/supabase/server";
import { formatIST } from "@/lib/types";

// Sends one email per player with how their newly settled picks went, plus what's open next.
// Called every 10 minutes by a Supabase cron job. Safe to call any time: it only sends results
// that haven't been emailed, and marks each pick once it's done.
export const dynamic = "force-dynamic";

const MAX_PER_RUN = 80; // stays under free daily caps (Brevo 300, Resend 100) across a few runs

type Pending = {
  pick_id: string;
  user_id: string;
  email: string;
  display_name: string;
  opted_out: boolean;
  season_name: string;
  season_slug: string;
  show_language: string | null;
  event_title: string;
  picked: string;
  winners: string | null;
  points: number;
  doubled: boolean;
};

type Open = { title: string; lock_at: string; slug: string; season: string };

export async function GET() {
  return run();
}
export async function POST() {
  return run();
}

async function run() {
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
  const open: Open[] = ((openRows ?? []) as unknown as { title: string; lock_at: string; seasons: { slug: string; name: string } }[]).map(
    (o) => ({ title: o.title, lock_at: o.lock_at, slug: o.seasons.slug, season: o.seasons.name }),
  );

  let sent = 0;
  const failures: string[] = [];
  for (const [userId, picks] of byUser) {
    if (sent >= MAX_PER_RUN) break;
    const msg = compose(picks, rank.get(userId), open, userId);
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

function compose(picks: Pending[], rank: number | undefined, open: Open[], userId: string) {
  const site = siteUrl();
  const hi = picks.every((p) => (p.show_language ?? "hi") === "hi");
  const name = picks[0].display_name;
  const wins = picks.filter((p) => p.points > 0);
  const losses = picks.length - wins.length;
  const total = picks.reduce((t, p) => t + p.points, 0);
  const first = picks[0];

  const subject =
    picks.length === 1
      ? wins.length
        ? hi
          ? `Sahi pakda! ${first.winners} 🎯 +${first.points}`
          : `You called it: ${first.winners} (+${first.points})`
        : hi
          ? `Is baar nahi: ${first.winners} nikla`
          : `Not this time: it was ${first.winners}`
      : hi
        ? `${wins.length} sahi, ${losses} galat: tere results aa gaye`
        : `${wins.length} right, ${losses} wrong: your results are in`;

  // Their shows first, then everything else; at most 3 picks to make next.
  const theirs = new Set(picks.map((p) => p.season_slug));
  const next = [...open.filter((o) => theirs.has(o.slug)), ...open.filter((o) => !theirs.has(o.slug))].slice(0, 3);
  const playUrl = `${site}/play/${next[0]?.slug ?? first.season_slug}?s=email`;

  const line = (p: Pending) => {
    const right = p.points > 0;
    const pts = p.points > 0 ? `+${p.points}` : p.points < 0 ? `${p.points} (Double Down)` : "0";
    return {
      right,
      text: `${right ? "✓" : "✗"} ${p.event_title} (${p.season_name})\n   You: ${p.picked}. Result: ${p.winners}. ${pts}`,
      html: `<tr><td style="padding:12px 0;border-bottom:1px solid #eee">
        <div style="font-weight:700;color:${right ? "#0a7d3b" : "#b4232c"}">${right ? "✓ Called it" : "✗ Missed"} <span style="color:#555;font-weight:400">· ${escapeHtml(p.season_name)}</span></div>
        <div style="margin-top:2px">${escapeHtml(p.event_title)}</div>
        <div style="color:#555;font-size:14px">You: ${escapeHtml(p.picked)} · Result: ${escapeHtml(p.winners ?? "")} · <b>${pts}</b></div>
        ${right ? `<div style="margin-top:6px"><a href="${site}/p/${p.pick_id}?s=email" style="color:#e0067a;font-weight:700">Share your ${hi ? "saboot" : "proof card"}</a></div>` : ""}
      </td></tr>`,
    };
  };
  const lines = picks.map(line);

  const intro = hi
    ? wins.length
      ? `Kya baat, ${name}! Results aa gaye.`
      : `${name}, is baar andaaza nahi laga. Next pick abhi khula hai.`
    : wins.length
      ? `Nice one, ${name}. Your results are in.`
      : `${name}, this one got away. The next pick is already open.`;
  const rankLine = rank ? (hi ? `Tu abhi overall #${rank} pe hai.` : `You're #${rank} overall.`) : "";
  const totalLine = hi ? `Is round mein: ${total >= 0 ? "+" : ""}${total} points.` : `This round: ${total >= 0 ? "+" : ""}${total} points.`;
  const nextTitle = hi ? "Agla andaaza lagao" : "Make your next calls";
  const cta = hi ? "Picks lagao" : "Make your picks";
  const unsub = unsubscribeUrl(userId);
  const footer = hi
    ? "Ye email isliye aaya kyunki tune Andaaza pe Google se sign in karke pick lagaya. Andaaza ek free fan game hai, kisi show ka official vote nahi."
    : "You're getting this because you made a pick on Andaaza while signed in with Google. Andaaza is a free fan game, not the official vote of any show.";

  const text = [
    intro,
    "",
    ...lines.map((l) => l.text),
    "",
    totalLine,
    rankLine,
    "",
    nextTitle + ":",
    ...next.map((o) => `- ${o.title} (${o.season}), locks ${formatIST(o.lock_at)}`),
    playUrl,
    "",
    footer,
    `Stop these emails: ${unsub}`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1d1240">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:18px;padding:24px" cellpadding="0" cellspacing="0">
    <tr><td style="font-size:22px;font-weight:800">Andaaza<span style="color:#f5a623">.</span></td></tr>
    <tr><td style="padding-top:16px;font-size:18px;font-weight:700">${escapeHtml(intro)}</td></tr>
    <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${lines.map((l) => l.html).join("")}</table></td></tr>
    <tr><td style="padding-top:14px;font-size:15px">${escapeHtml(totalLine)} ${escapeHtml(rankLine)}
      <a href="${site}/leaderboard?s=email" style="color:#1d1240">${hi ? "Leaderboard dekho" : "See the leaderboard"}</a></td></tr>
    ${
      next.length
        ? `<tr><td style="padding-top:22px;font-size:17px;font-weight:700">${escapeHtml(nextTitle)}</td></tr>
    ${next
      .map(
        (o) =>
          `<tr><td style="padding-top:6px;font-size:15px">${escapeHtml(o.title)} <span style="color:#555">· ${escapeHtml(o.season)} · locks ${escapeHtml(formatIST(o.lock_at))}</span></td></tr>`,
      )
      .join("")}`
        : ""
    }
    <tr><td style="padding-top:18px"><a href="${playUrl}" style="display:inline-block;background:#e0067a;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">${cta}</a></td></tr>
    <tr><td style="padding-top:22px;font-size:12px;color:#777">${escapeHtml(footer)} <a href="${unsub}" style="color:#777">${hi ? "Ye emails band karo" : "Stop these emails"}</a></td></tr>
  </table></td></tr></table></body></html>`;

  return { subject, html, text };
}
