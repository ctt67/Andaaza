import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { getEvents, getLiveSeasons } from "@/lib/game";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Andaaza: Tera andaaza kya hai?";
export const revalidate = 600;

async function font(file: string): Promise<Buffer | null> {
  try {
    return await readFile(join(process.cwd(), "assets/fonts", file));
  } catch {
    return null;
  }
}

// The live show and who is still in, pulled from the database. Falls back to the brand line.
async function liveShow(): Promise<{ name: string; house: string[]; counts: number[] } | null> {
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const seasons = await getLiveSeasons(supabase);
    if (!seasons[0]) return null;
    const events = (await getEvents(supabase, seasons[0].id)).filter(
      (e) => e.status === "open" && new Date(e.lock_at).getTime() > Date.now(),
    );
    const houseEvent =
      events.find((e) => e.kind === "winner") ??
      [...events].sort((a, b) => b.options.length - a.options.length)[0];
    if (!houseEvent) return { name: seasons[0].name, house: [], counts: [] };
    // Fan army: signed-in backers per housemate, biggest first.
    const { data } = await supabase.rpc("get_crowd", { p_event_ids: [houseEvent.id] });
    const byOption = new Map(
      ((data ?? []) as { option_id: string; picks: number }[]).map((r) => [r.option_id, Number(r.picks)]),
    );
    const ranked = houseEvent.options
      .map((o) => ({ label: o.label, n: byOption.get(o.id) ?? 0 }))
      .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
    return { name: seasons[0].name, house: ranked.map((r) => r.label), counts: ranked.map((r) => r.n) };
  } catch {
    return null;
  }
}

// The preview shown when the home page link is shared.
export default async function Image() {
  const [display, body, show] = await Promise.all([
    font("bricolage-800.woff"),
    font("figtree-700.woff"),
    liveShow(),
  ]);
  const headline = show?.name ?? "Tera andaaza kya hai?";
  const shown = (show?.house ?? []).slice(0, 4);
  const counts = show?.counts ?? [];
  const showCounts = counts.some((c) => c > 0);
  const more = (show?.house.length ?? 0) - shown.length;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#241552",
          color: "#FBF4FF",
          padding: "64px 72px",
          fontFamily: "Figtree",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 600 }}>
          <span style={{ display: "flex", fontFamily: "Bricolage", fontSize: 48, fontWeight: 800, letterSpacing: -1 }}>
            Andaaza<span style={{ color: "#FFB627" }}>.</span>
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <span
              style={{
                fontFamily: "Bricolage",
                fontSize: show ? 118 : 104,
                fontWeight: 800,
                lineHeight: 0.9,
                letterSpacing: -5,
              }}
            >
              {headline}
            </span>
            {show && (
              <span style={{ fontFamily: "Bricolage", fontSize: 46, fontWeight: 800, color: "#FFB627", letterSpacing: -1 }}>
                Kaun jeetega, kaun bahar?
              </span>
            )}
          </div>
          <span style={{ fontSize: 28, fontWeight: 700, color: "#CFC2E8" }}>
            Free predictions with your friends. No money, no betting.
          </span>
        </div>
        {shown.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 16, marginLeft: 40, flex: 1 }}>
            {showCounts && (
              <span style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#CFC2E8", paddingLeft: 28 }}>
                Kiski army sabse badi?
              </span>
            )}
            {shown.map((label, i) => (
              <div
                key={label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  height: 88,
                  borderRadius: 24,
                  padding: "0 28px",
                  background: "#33206E",
                  fontFamily: "Bricolage",
                  fontSize: 38,
                  fontWeight: 800,
                }}
              >
                <span>{label}</span>
                {showCounts && <span style={{ color: "#FFB627" }}>{counts[i]}</span>}
              </div>
            ))}
            {more > 0 && (
              <span style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#CFC2E8", paddingLeft: 28 }}>
                +{more} more in the house
              </span>
            )}
          </div>
        )}
      </div>
    ),
    {
      ...size,
      fonts: [
        display && { name: "Bricolage", data: display, weight: 800 as const, style: "normal" as const },
        body && { name: "Figtree", data: body, weight: 700 as const, style: "normal" as const },
      ].filter((f): f is NonNullable<typeof f> => Boolean(f)),
    },
  );
}
