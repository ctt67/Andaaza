import PicksBoard from "@/components/PicksBoard";
import { getEvents, getLiveSeason } from "@/lib/game";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await ensureProfile(supabase, user);
  const season = await getLiveSeason(supabase);

  if (!season) {
    return (
      <div className="rounded-3xl bg-white/5 p-8 text-center">
        <h1 className="text-2xl font-black">Next game coming soon</h1>
        <p className="mt-2 text-white/70">No season is live right now.</p>
      </div>
    );
  }

  const events = await getEvents(supabase, season.id);
  return <PicksBoard events={events} seasonName={season.name} />;
}
