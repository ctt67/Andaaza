import type { Metadata } from "next";
import Feed from "@/components/Feed";
import { BRAND } from "@/lib/brand";
import { getEvents, getLiveSeasons } from "@/lib/game";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Name the live show in the page title and link previews, since that is what fans search for.
export async function generateMetadata(): Promise<Metadata> {
  const seasons = await getLiveSeasons(await supabaseServer());
  const name = seasons[0]?.name;
  if (!name) return {};
  const title = `${name} Predictions: Who Will Win, Who Gets Evicted | ${BRAND.name}`;
  const others = seasons.slice(1).map((s) => s.name);
  const description = `Free ${name} prediction game. Call the eviction and the winner before it airs and see who fans back.${
    others.length ? ` Also ${others.join(", ")}.` : ""
  } No money, no betting.`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/" },
    openGraph: { title, description },
    twitter: { title, description },
  };
}

export default async function Home() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await ensureProfile(supabase, user);

  const seasons = await getLiveSeasons(supabase);
  if (!seasons.length) {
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

  const [events, { data: profile }] = await Promise.all([
    getEvents(supabase, seasons.map((s) => s.id)),
    user && !user.is_anonymous
      ? supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return <Feed events={events} seasons={seasons} displayName={profile?.display_name ?? null} />;
}
