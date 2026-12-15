import type { SupabaseClient } from "@supabase/supabase-js";

export type ArmyRow = {
  option_id: string;
  label: string;
  points: number;
  week_points: number;
  fans: number;
  rank_now: number;
  rank_before: number;
  evicted?: boolean;
};

export type ArmyFan = {
  user_id: string;
  display_name: string;
  is_guest?: boolean;
  points: number;
  week_points: number;
  rnk: number;
  is_me: boolean;
};

export async function getArmies(supabase: SupabaseClient, seasonId: string): Promise<ArmyRow[]> {
  const { data } = await supabase.rpc("army_standings", { p_season: seasonId });
  return ((data ?? []) as ArmyRow[]).map((r) => ({
    ...r,
    points: Number(r.points),
    week_points: Number(r.week_points),
    fans: Number(r.fans),
    rank_now: Number(r.rank_now),
    rank_before: Number(r.rank_before),
    evicted: !!r.evicted,
  }));
}

export async function getArmyFans(supabase: SupabaseClient, seasonId: string, optionId: string): Promise<ArmyFan[]> {
  const { data } = await supabase.rpc("army_fans", { p_season: seasonId, p_option: optionId });
  return ((data ?? []) as ArmyFan[]).map((r) => ({
    ...r,
    points: Number(r.points),
    week_points: Number(r.week_points),
    rnk: Number(r.rnk),
  }));
}

// The signed-in player's army in a season: their pick on the "who wins" question.
export async function getMyArmy(supabase: SupabaseClient, seasonId: string, userId?: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data: ev } = await supabase.rpc("army_event", { p_season: seasonId });
  if (!ev) return null;
  const { data } = await supabase.from("picks").select("option_id").eq("event_id", ev as string).eq("user_id", userId).maybeSingle();
  return (data as { option_id: string } | null)?.option_id ?? null;
}

export const ARMY_COLORS = ["#e5007d", "#7b3ff2", "#0d8a79", "#d9650a", "#2563eb", "#be185d", "#0e7490", "#9333ea"];

// The armies a guest can see: the season's top 3 still in the show. Every page uses this one list,
// so the homepage tiles, the army leaderboard and the army pages agree on what is unlocked.
export function guestVisibleIds(rows: ArmyRow[]): Set<string> {
  return new Set(
    rows
      .filter((r) => !r.evicted)
      .sort((a, b) => a.rank_now - b.rank_now)
      .slice(0, 3)
      .map((r) => r.option_id),
  );
}
