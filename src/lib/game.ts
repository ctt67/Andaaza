import type { SupabaseClient } from "@supabase/supabase-js";
import type { GameEvent, Season } from "@/lib/types";

type EventRow = Omit<GameEvent, "winners" | "options" | "season_id"> & {
  season_id: string;
  options: GameEvent["options"] | null;
  results: { option_id: string }[] | null;
};

// The season shown on the home page: the newest one marked live.
export async function getLiveSeason(supabase: SupabaseClient): Promise<Season | null> {
  const { data } = await supabase
    .from("seasons")
    .select("id,name,slug,status")
    .eq("status", "live")
    .order("created_at", { ascending: true })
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

export async function getEvents(supabase: SupabaseClient, seasonId: string | string[]): Promise<GameEvent[]> {
  const { data, error } = await supabase
    .from("events")
    .select("id,season_id,title,kind,lock_at,status,sort,options!options_event_id_fkey(id,label,sort),results(option_id)")
    .in("season_id", Array.isArray(seasonId) ? seasonId : [seasonId])
    .neq("kind", "poll") // daily polls are loaded separately, and never appear on SEO pages
    .order("sort", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) console.error("getEvents failed:", error.message);
  return toEvents(data);
}

// "Aaj ka Andaaza": today's unscored poll per show, plus yesterday's for its result.
export async function getPolls(supabase: SupabaseClient, seasonId: string | string[]): Promise<GameEvent[]> {
  const now = Date.now();
  const { data, error } = await supabase
    .from("events")
    .select("id,season_id,title,kind,lock_at,status,sort,options!options_event_id_fkey(id,label,sort),results(option_id)")
    .in("season_id", Array.isArray(seasonId) ? seasonId : [seasonId])
    .eq("kind", "poll")
    .gt("lock_at", new Date(now - 24 * 3600 * 1000).toISOString())
    .lt("lock_at", new Date(now + 24 * 3600 * 1000).toISOString())
    .order("lock_at", { ascending: true });

  if (error) console.error("getPolls failed:", error.message);
  return toEvents(data);
}

function toEvents(data: unknown): GameEvent[] {
  return ((data ?? []) as EventRow[]).map((e) => ({
    id: e.id,
    season_id: e.season_id,
    title: e.title,
    kind: e.kind,
    lock_at: e.lock_at,
    status: e.status,
    sort: e.sort,
    options: [...(e.options ?? [])].sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label)),
    winners: (e.results ?? []).map((r) => r.option_id),
  }));
}

// Every live season, newest first, with its show's name for the feed tabs.
export async function getLiveSeasons(supabase: SupabaseClient): Promise<Season[]> {
  const { data } = await supabase
    .from("seasons")
    .select("id,name,slug,status,shows(name,language)")
    .eq("status", "live")
    .order("created_at", { ascending: true }); // oldest first: the flagship season leads
  return ((data ?? []) as unknown as (Season & { shows: { name: string; language: string | null } | null })[]).map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    status: s.status,
    show_name: s.shows?.name,
    language: s.shows?.language ?? undefined,
  }));
}
