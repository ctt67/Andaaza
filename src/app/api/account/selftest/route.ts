import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, siteUrl } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/server";
import { loginEmail } from "@/lib/username";

// Temporary: edge cases for username sign-up with throwaway accounts, all deleted at the end.
export const dynamic = "force-dynamic";

const fresh = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("k") !== "ef89ae9ecf8e782b") return NextResponse.json({ error: "no" }, { status: 404 });
  const admin = supabaseAdmin();
  const created: string[] = [];
  const out: Record<string, unknown> = {};
  const base = "zz_t" + Math.random().toString(36).slice(2, 7);

  async function guest(): Promise<{ c: SupabaseClient; token: string; id: string }> {
    const c = fresh();
    const { data } = await c.auth.signInAnonymously();
    created.push(data.user!.id);
    return { c, token: data.session!.access_token, id: data.user!.id };
  }
  async function signup(token: string, body: Record<string, unknown>) {
    const r = await fetch(new URL("/api/account/username", siteUrl()), {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body),
    });
    return r.status + " " + ((await r.json().catch(() => ({}))) as { error?: string }).error;
  }

  try {
    const a = await guest();
    // a guest pick that must survive the upgrade
    const { data: ev, error: evErr } = await admin.from("events").select("id").eq("status", "open").neq("kind", "poll").gt("lock_at", new Date().toISOString()).limit(1).single();
    if (evErr || !ev) throw new Error("no open event: " + evErr?.message);
    const { data: opt } = await admin.from("options").select("id").eq("event_id", ev.id).limit(1).single();
    const optId = opt!.id;
    const { error: pickErr } = await a.c.from("picks").insert({ user_id: a.id, event_id: ev!.id, option_id: optId });
    out.a_guest_pick = pickErr ? pickErr.message : "ok";
    out.a_signup = await signup(a.token, { username: base, password: "pass-123456", email: "test@example.com", adult: true });
    const b = await guest();
    out.b_same_name = await signup(b.token, { username: base, password: "pass-999999", adult: true });
    out.b_same_name_caps = await signup(b.token, { username: base.toUpperCase(), password: "pass-999999", adult: true });
    out.b_admin = await signup(b.token, { username: "Admin", password: "pass-999999", adult: true });
    out.b_slur = await signup(b.token, { username: "bsdk_king", password: "pass-999999", adult: true });
    out.b_short = await signup(b.token, { username: "ab", password: "pass-999999", adult: true });
    out.b_symbols = await signup(b.token, { username: "hey there", password: "pass-999999", adult: true });
    out.b_weak_pw = await signup(b.token, { username: base + "b", password: "123", adult: true });
    out.b_bad_email = await signup(b.token, { username: base + "b", password: "pass-999999", email: "nope", adult: true });
    out.b_not_adult = await signup(b.token, { username: base + "b", password: "pass-999999", adult: false });
    out.no_token = await signup("", { username: base + "c", password: "pass-999999", adult: true });
    out.junk_token = await signup("junk.token.here", { username: base + "c", password: "pass-999999", adult: true });

    const l1 = await fresh().auth.signInWithPassword({ email: loginEmail(base.toUpperCase()), password: "pass-123456" });
    out.login_caps = l1.error ? l1.error.message : (l1.data.user?.id === a.id ? "ok same user" : "WRONG USER");
    const l2 = await fresh().auth.signInWithPassword({ email: loginEmail(base), password: "wrong-pass" });
    out.login_wrong_pw = l2.error ? "rejected" : "ACCEPTED (bad)";
    const { data: picks } = await admin.from("picks").select("id").eq("user_id", a.id);
    out.a_picks_after_upgrade = picks?.length;
    const { data: prof } = await admin.from("profiles").select("display_name, username, contact_email, adult_confirmed").eq("id", a.id).single();
    out.a_profile = prof;
    const { data: u } = await admin.auth.admin.getUserById(a.id);
    out.a_is_anonymous = u.user?.is_anonymous;
    const ins = await l1.data.session ? await (async () => { const c = fresh(); await c.auth.setSession({ access_token: l1.data.session!.access_token, refresh_token: l1.data.session!.refresh_token }); const r = await c.from("profiles").update({ display_name: "hacked" }).eq("id", a.id); return r.error ? "blocked: " + r.error.message : "update ran"; })() : "n/a";
    out.a_edit_name_directly = ins;
  } catch (e) {
    out.crash = String(e);
  } finally {
    for (const id of created) await admin.auth.admin.deleteUser(id);
    out.cleanup = created.length + " deleted";
  }
  return NextResponse.json(out);
}
