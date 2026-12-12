import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, siteUrl } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/server";
import { loginEmail } from "@/lib/username";

// Temporary: end-to-end check of username sign-up with a throwaway account, deleted at the end.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("k") !== "e569e13d61a7fd67") return NextResponse.json({ error: "no" }, { status: 404 });
  const steps: Record<string, unknown> = {};
  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const admin = supabaseAdmin();
  const name = "zz_selftest_" + Math.random().toString(36).slice(2, 8);
  let userId: string | undefined;
  try {
    const { data: a, error: ae } = await anon.auth.signInAnonymously();
    steps.anon = ae ? ae.message : "ok";
    userId = a.user?.id;
    const res = await fetch(new URL("/api/account/username", siteUrl()), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + (a.session?.access_token ?? "") },
      body: JSON.stringify({ username: name, password: "selftest-pass-123", email: "", adult: true }),
    });
    steps.signup = res.status + " " + (await res.text());
    const { data: s, error: se } = await anon.auth.signInWithPassword({ email: loginEmail(name), password: "selftest-pass-123" });
    steps.login = se ? se.message : "ok";
    steps.same_user = s.user?.id === userId;
    steps.is_anonymous = s.user?.is_anonymous;
    const { data: prof } = await admin.from("profiles").select("display_name,username").eq("id", userId!).maybeSingle();
    steps.profile = prof;
    const dup = await fetch(new URL("/api/account/username", siteUrl()), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + (a.session?.access_token ?? "") },
      body: JSON.stringify({ username: name, password: "x123456", email: "", adult: true }),
    });
    steps.second_signup_blocked = dup.status;
  } catch (e) {
    steps.crash = String(e);
  } finally {
    if (userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      steps.cleanup = error ? error.message : "deleted";
    }
  }
  return NextResponse.json(steps);
}
