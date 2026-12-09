import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PicksBoard from "@/components/PicksBoard";
import { getEvents, getLiveSeason } from "@/lib/game";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ userId: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getChallenger(userId: string) {
  if (!UUID.test(userId)) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("get_player", { p_user: userId });
  const row = (data as { user_id: string; display_name: string }[] | null)?.[0];
  return row ? { id: row.user_id, name: row.display_name } : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { userId } = await params;
  const challenger = await getChallenger(userId);
  return { title: challenger ? `${challenger.name} challenged you` : "Challenge" };
}

export default async function ChallengePage({ params }: Params) {
  const { userId } = await params;
  const challenger = await getChallenger(userId);
  if (!challenger) notFound();

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await ensureProfile(supabase, user);
  const season = await getLiveSeason(supabase);
  if (!season) {
    return <p className="text-white/70">No season is live right now. Check back soon.</p>;
  }
  const events = await getEvents(supabase, season.id);
  return <PicksBoard events={events} seasonName={season.name} challenger={challenger} />;
}
