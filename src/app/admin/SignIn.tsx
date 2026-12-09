"use client";

import { supabaseBrowser } from "@/lib/supabase/client";

export default function AdminSignIn() {
  async function signIn() {
    await supabaseBrowser().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=/admin` },
    });
  }
  return (
    <button onClick={signIn} className="rounded-full bg-white px-5 py-3 font-bold text-black">
      Sign in with Google
    </button>
  );
}
