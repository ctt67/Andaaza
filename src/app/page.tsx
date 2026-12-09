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
      <div className="space-y-4 pt-6">
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          Agla game jaldi.
        </h1>
        <p className="max-w-[34ch] leading-snug text-muted">
          No season is live right now. Picks open as soon as the next one starts.
        </p>
      </div>
    );
  }

  const events = await getEvents(supabase, season.id);
  return <PicksBoard events={events} seasonName={season.name} />;
}
