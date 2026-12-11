import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Feed from "@/components/Feed";
import { BRAND } from "@/lib/brand";
import { getEvents, getLiveSeasons, getPolls } from "@/lib/game";
import { getCrowd } from "@/lib/seo";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ season: string }> };

// The pick page for one show. Search engines are pointed at the show's hub page instead.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: slug } = await params;
  const season = (await getLiveSeasons(await supabaseServer())).find((s) => s.slug === slug);
  if (!season) return {};
  const title = `${season.name} predictions: make your picks | ${BRAND.name}`;
  return {
    title: { absolute: title },
    description: `Lock your ${season.name} picks before the episode airs, then see who called it.`,
    alternates: { canonical: `/${season.slug}` },
    openGraph: { title },
  };
}

export default async function PlayPage({ params }: Props) {
  const { season: slug } = await params;
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await ensureProfile(supabase, user);

  const season = (await getLiveSeasons(supabase)).find((s) => s.slug === slug);
  if (!season) notFound();

  const [events, polls, { data: profile }] = await Promise.all([
    getEvents(supabase, season.id),
    getPolls(supabase, season.id),
    user && !user.is_anonymous
      ? supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const crowd = await getCrowd(
    supabase,
    [...events, ...polls].map((e) => e.id),
  );

  return (
    <Feed
      events={events}
      polls={polls}
      seasons={[season]}
      displayName={profile?.display_name ?? null}
      initialCrowd={crowd}
    />
  );
}
