import { NextResponse } from "next/server";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

// Google sends players back here after sign-in or after linking their account.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") ?? "/";
  const adult = url.searchParams.get("adult") === "1";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  const back = (message: string) => {
    const target = new URL(safeNext, url.origin);
    target.searchParams.set("auth_error", message.slice(0, 200));
    return NextResponse.redirect(target);
  };

  // Supabase reports failures as ?error=...&error_description=...
  const providerError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (providerError) {
    // This Google account already has an Andaaza account (made on another device or browser).
    // Send the guest to sign in to that account instead; their open picks are carried across.
    const already =
      url.searchParams.get("error_code") === "identity_already_exists" || /already linked/i.test(providerError);
    if (already) {
      // Back to the pick page they came from, where the feed adds their guest picks.
      const target = new URL(safeNext.startsWith("/play/") ? safeNext : "/play/bigg-boss-20", url.origin);
      target.searchParams.set("relogin", "1");
      return NextResponse.redirect(target);
    }
    return back(providerError);
  }
  if (!code) return back("No sign-in code came back from Supabase");

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return back(error.message);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  await ensureProfile(supabase, user, adult);

  // The page counts this as a finished sign-in for the admin insights, then removes the flag.
  const target = new URL(safeNext, url.origin);
  target.searchParams.set("signed_in", "1");
  return NextResponse.redirect(target);
}
