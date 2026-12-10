import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/env";
import { getEvents } from "@/lib/game";
import { eventSlug, publicClient } from "@/lib/seo";

export const revalidate = 3600;

// Every public page search engines should know about: home, each season hub and each prediction.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/leaderboard`, lastModified: now, changeFrequency: "daily", priority: 0.5 },
  ];
  try {
    const supabase = publicClient();
    const { data } = await supabase.from("seasons").select("id,slug,status").in("status", ["live", "ended"]);
    for (const s of (data ?? []) as { id: string; slug: string; status: string }[]) {
      const live = s.status === "live";
      pages.push({ url: `${base}/${s.slug}`, lastModified: now, changeFrequency: live ? "hourly" : "monthly", priority: 0.9 });
      for (const e of await getEvents(supabase, s.id)) {
        pages.push({
          url: `${base}/${s.slug}/${eventSlug(e)}`,
          lastModified: now,
          changeFrequency: e.status === "open" ? "hourly" : "weekly",
          priority: e.kind === "winner" ? 0.8 : 0.6,
        });
      }
    }
  } catch {
    // Database unreachable: still serve the static pages.
  }
  return pages;
}
