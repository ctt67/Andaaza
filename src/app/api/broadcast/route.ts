import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/env";
import { emailConfigured, sendEmail, unsubscribeUrl } from "@/lib/email";
import { supabaseAdmin } from "@/lib/supabase/server";

// One-off announcement emails. Each player gets a broadcast at most once (broadcast_sends),
// opted-out players are skipped, so calling this again only reaches anyone not yet sent.
export const dynamic = "force-dynamic";

const BROADCAST = "referral_dec14";
const UNTIL = Date.parse("2026-12-16T18:30:00Z"); // stops sending after this

export async function POST() {
  if (Date.now() > UNTIL) return NextResponse.json({ sent: 0, note: "Broadcast window closed" });
  if (!emailConfigured()) return NextResponse.json({ sent: 0, note: "No email provider key set" });
  const db = supabaseAdmin();
  const { data, error } = await db.rpc("broadcast_recipients", { p_broadcast: BROADCAST });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = ((data ?? []) as { user_id: string; email: string; ref: string }[]).slice(0, 40);
  let sent = 0;
  const failures: string[] = [];
  for (const r of rows) {
    const link = `${siteUrl()}/play/bigg-boss-20?s=email_ref&r=${r.ref}`;
    const share = `${siteUrl()}/play/bigg-boss-20?s=wa&r=${r.ref}`;
    const unsub = unsubscribeUrl(r.user_id);
    const subject = "Kya Scout, Love Gill ko bhaav dega?";
    const text = [
      "Reunion week. Kya Scout, Love Gill ko bhaav dega? Haan ya Nahi, Wed raat 11 baje tak lock kar.",
      "",
      `Lock kar: ${link}`,
      "",
      "Naya: dost ko la, dono ko +25.",
      `Ye tera link hai: ${share}`,
      "Dost is link se aaye aur 2 picks kare, toh tujhe aur usse +25 points. 5 dost tak.",
      "",
      "Finale 20 Dec. Leaderboard pe dekh kaun asli expert hai.",
      "",
      `Ye emails band karne ke liye: ${unsub}`,
    ].join("\n");
    const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1c1042">
<p style="font-size:13px;font-weight:bold;color:#e5007d;margin:0">REUNION WEEK</p>
<h1 style="font-size:28px;line-height:1.1;margin:8px 0 12px">Kya Scout, Love Gill ko bhaav dega?</h1>
<p style="font-size:16px">Haan ya Nahi. Wed raat 11 baje tak lock kar.</p>
<p><a href="${link}" style="display:inline-block;background:#e5007d;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">Lock kar</a></p>
<hr style="border:none;border-top:1px solid #ddd;margin:22px 0">
<p style="font-size:18px;font-weight:bold;margin:0 0 6px">Naya: dost ko la, dono ko +25</p>
<p style="font-size:15px;margin:0 0 6px">Ye tera link hai, dost ko bhej:</p>
<p style="font-size:15px;word-break:break-all;background:#f3eefc;padding:10px 12px;border-radius:10px"><a href="${share}">${share}</a></p>
<p style="font-size:15px">Dost is link se aaye aur 2 picks kare, toh tujhe aur usse +25 points. 5 dost tak.</p>
<p style="font-size:15px">Finale 20 Dec. Leaderboard pe dekh kaun asli expert hai.</p>
<p style="font-size:12px;color:#777;margin-top:24px">Free to play. No money, no betting. <a href="${unsub}" style="color:#777">Ye emails band kar</a></p>
</div>`;
    const res = await sendEmail({ to: r.email, subject, html, text, unsubscribe: unsub });
    if (!res.ok) {
      failures.push(res.error ?? "failed");
      continue;
    }
    await db.from("broadcast_sends").insert({ broadcast: BROADCAST, user_id: r.user_id });
    sent++;
  }
  return NextResponse.json({ sent, failed: failures.length, failures: failures.slice(0, 3) });
}
