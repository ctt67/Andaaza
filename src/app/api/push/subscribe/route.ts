import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

// Saves a browser's push subscription against the player's account (guest or signed in).
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "No session" }, { status: 401 });
  let body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const endpoint = body.endpoint ?? "";
  const p256dh = body.keys?.p256dh ?? "";
  const auth = body.keys?.auth ?? "";
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    return NextResponse.json({ error: "Bad subscription" }, { status: 400 });
  }
  const db = supabaseAdmin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return NextResponse.json({ error: "Session expired" }, { status: 401 });
  const { error: saveError } = await db
    .from("push_subscriptions")
    .upsert({ endpoint, user_id: data.user.id, p256dh, auth, failures: 0 }, { onConflict: "endpoint" });
  if (saveError) {
    console.error("push subscribe:", saveError.message);
    return NextResponse.json({ error: "Couldn't save" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
