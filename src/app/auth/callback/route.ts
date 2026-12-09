import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Google sends players back here after sign-in or after linking their account.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") ?? "/";
  const adult = url.searchParams.get("adult") === "1";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  const supabase = await supabaseServer();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/?auth_error=1", url.origin));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user && !user.is_anonymous) {
    const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
    const full = meta.full_name || meta.name || user.email?.split("@")[0] || "Player";
    const firstName = full.trim().split(/\s+/)[0]!.slice(0, 24);

    const { data: existing } = await supabase
      .from("profiles")
      .select("id,adult_confirmed")
      .eq("id", user.id)
      .maybeSingle();

    if (!existing) {
      await supabase
        .from("profiles")
        .insert({ id: user.id, display_name: firstName, adult_confirmed: adult });
    } else if (adult && !existing.adult_confirmed) {
      await supabase.from("profiles").update({ adult_confirmed: true }).eq("id", user.id);
    }
  }

  return NextResponse.redirect(new URL(safeNext, url.origin));
}
