import type { SupabaseClient, User } from "@supabase/supabase-js";

function firstName(user: User): string {
  const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
  const full = meta.full_name || meta.name || user.email?.split("@")[0] || "Player";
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
