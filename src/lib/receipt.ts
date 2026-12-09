import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { MIN_SAMPLE } from "@/lib/types";

export type Receipt = {
  pick_id: string;
  user_id: string;
  display_name: string;
  event_id: string;
  event_title: string;
  season_name: string;
  option_label: string;
  picked_at: string;
  lock_at: string;
  event_status: "open" | "settled" | "void";
  option_picks: number;
  total_picks: number;
  is_correct: boolean | null;
  points: number | null;
  doubled: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Public data only, so no session cookie is needed (also works for the image route).
export async function getReceipt(id: string): Promise<Receipt | null> {
  if (!UUID.test(id)) return null;
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const { data } = await supabase.rpc("get_receipt", { p_pick: id });
  const row = (data as Receipt[] | null)?.[0];
  return row ? { ...row, option_picks: Number(row.option_picks), total_picks: Number(row.total_picks) } : null;
}

// Percent of signed-in fans who made the same call, once there are enough picks to mean something.
export function sharePct(r: Receipt): number | null {
  if (r.total_picks < MIN_SAMPLE) return null;
  return Math.round((r.option_picks / r.total_picks) * 100);
}

export function crowdLine(r: Receipt): string {
  const pct = sharePct(r);
  if (pct !== null) return pct <= 40 ? `Only ${pct}% of fans called this` : `${pct}% of fans called this`;
  if (r.total_picks > 0) return `One of the first ${r.total_picks} fans to call this`;
  return "Called before it happened";
}
