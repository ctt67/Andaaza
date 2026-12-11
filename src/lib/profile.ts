import type { SupabaseClient, User } from "@supabase/supabase-js";

// First name from Google. A guest who links Google keeps empty user_metadata, so also look
// in the identity data. Never fall back to the email address: names are public on the leaderboard.
function firstName(user: User): string {
  const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
  const idData = (user.identities ?? []).map((i) => (i.identity_data ?? {}) as Record<string, string | undefined>);
  const full =
    meta.full_name || meta.name || idData.map((d) => d.full_name || d.name || d.given_name).find(Boolean) || "Player";
  return full.trim().split(/\s+/)[0]!.slice(0, 24);
}

// Make sure a signed-in (Google) player has a profile. Safe to call on every visit.
export async function ensureProfile(
  supabase: SupabaseClient,
  user: User | null,
  adult = false,
): Promise<void> {
  if (!user || user.is_anonymous) return;

  const { data: existing } = await supabase
    .from("profiles")
    .select("id,adult_confirmed")
    .eq("id", user.id)
    .maybeSingle();

  if (!existing) {
    const { error } = await supabase
      .from("profiles")
      .insert({ id: user.id, display_name: firstName(user), adult_confirmed: adult });
    if (error) console.error("Profile insert failed:", error.message);
  } else if (adult && !existing.adult_confirmed) {
    await supabase.from("profiles").update({ adult_confirmed: true }).eq("id", user.id);
  }
}
