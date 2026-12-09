import type { SupabaseClient } from "@supabase/supabase-js";
import type { GameEvent, Season } from "@/lib/types";

type EventRow = Omit<GameEvent, "winners" | "options"> & {
  options: GameEvent["options"] | null;
  results: { option_id: string }[] | null;
};

// The season shown on the home page: the newest one marked live.
export async function getLiveSeason(supabase: SupabaseClient): Promise<Season | null> {
  const { data } = await supabase
    .from("seasons")
    .select("id,name,slug,status")
    .eq("status", "live")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as Season | null) ?? null;
}

export async function getSeasonBySlug(
  supabase: SupabaseClient,
  slug: string,
): Promise<Season | null> {
  const { data } = await supabase
    .from("seasons")
    .select("id,name,slug,status")
    .eq("slug", slug)
    .maybeSingle();
  return (data as Season | null) ?? null;
}

export async function getEvents(supabase: SupabaseClient, seasonId: string): Promise<GameEvent[]> {
  const { data, error } = await supabase
    .from("events")
    .select("id,title,kind,lock_at,status,sort,options!options_event_id_fkey(id,label,sort),results(option_id)")
    .eq("season_id", seasonId)
    .order("sort", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) console.error("getEvents failed:", error.message);
  return ((data ?? []) as EventRow[]).map((e) => ({
    id: e.id,
    title: e.title,
    kind: e.kind,
    lock_at: e.lock_at,
    status: e.status,
    sort: e.sort,
    options: [...(e.options ?? [])].sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label)),
    winners: (e.results ?? []).map((r) => r.option_id),
  }));
}
