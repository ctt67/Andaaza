"use client";

import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";

// Fire-and-forget usage event, stored in our own database for the admin stats.
export function track(name: string, props: Record<string, string | number | boolean> = {}) {
  void supabaseBrowser()
    .rpc("track", { p_name: name, p_props: props })
    .then(({ error }: { error: { message: string } | null }) => {
      if (error) console.warn("track failed", error.message);
    });
}

// Sign in with Google, keeping a guest's picks by linking the account when possible.
export async function signInWithGoogle(user: User | null, nextPath: string) {
  const supabase = supabaseBrowser();
  const redirectTo = `${window.location.origin}/auth/callback?adult=1&next=${encodeURIComponent(nextPath)}`;
  track("signin_click", { from: nextPath, guest: !!user?.is_anonymous });
  if (user?.is_anonymous) {
    const { error } = await supabase.auth.linkIdentity({ provider: "google", options: { redirectTo } });
    if (!error) return;
    console.warn("Linking failed, falling back to sign-in", error);
  }
  await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
}

// Google Calendar link that reminds you an hour before a pick locks.
export function reminderUrl(title: string, lockAtIso: string, pageUrl: string): string {
  const lock = new Date(lockAtIso).getTime();
  const start = new Date(lock - 60 * 60 * 1000);
  const end = new Date(lock - 45 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Andaaza: lock your pick (${title})`,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `Picks lock in an hour. Make yours: ${pageUrl}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
