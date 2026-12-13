import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/env";
import { getEvents } from "@/lib/game";
import { loadSeason } from "@/lib/season-data";
import { eventSlug, publicClient } from "@/lib/seo";

export const revalidate = 3600;

// Every public page search engines should know about: home, each season hub and each prediction.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/leaderboard`, lastModified: now, changeFrequency: "daily", priority: 0.5 },
    { url: `${base}/how-to-play`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/quiz`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
  ];
  try {
    const supabase = publicClient();
    const { data } = await supabase.from("seasons").select("id,slug,status").in("status", ["live", "ended"]);
    for (const s of (data ?? []) as { id: string; slug: string; status: string }[]) {
      const live = s.status === "live";
      const freq = live ? "hourly" : "monthly";
      pages.push({ url: `${base}/${s.slug}`, lastModified: now, changeFrequency: freq, priority: 0.9 });
      const d = await loadSeason(s.slug);
      if (d?.winnerEvent) pages.push({ url: `${base}/${s.slug}/winner`, lastModified: now, changeFrequency: freq, priority: 0.9 });
      if (d?.evictionEvent) pages.push({ url: `${base}/${s.slug}/eviction`, lastModified: now, changeFrequency: freq, priority: 0.9 });
      if (d?.contestants.length) pages.push({ url: `${base}/${s.slug}/contestants`, lastModified: now, changeFrequency: live ? "daily" : "monthly", priority: 0.7 });
      for (const c of d?.contestants ?? []) {
        pages.push({ url: `${base}/${s.slug}/contestants/${c.slug}`, lastModified: now, changeFrequency: live ? "daily" : "monthly", priority: 0.6 });
      }
      for (const e of await getEvents(supabase, s.id)) {
        if (e.kind === "winner") continue; // canonical is the season's /winner page
        pages.push({
          url: `${base}/${s.slug}/${eventSlug(e)}`,
          lastModified: now,
          changeFrequency: e.status === "open" ? "hourly" : "weekly",
          priority: 0.6,
        });
      }
    }
  } catch {
    // Database unreachable: still serve the static pages.
  }
  return pages;
}
