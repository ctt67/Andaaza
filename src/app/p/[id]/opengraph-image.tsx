import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { getReceipt, sharePct, type Receipt } from "@/lib/receipt";
import { formatIST } from "@/lib/types";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Prediction receipt";

// If the font files are missing on the server, fall back to the built-in font
// rather than failing to draw the receipt at all.
async function font(weight: 400 | 700 | 900): Promise<Buffer | null> {
  try {
    return await readFile(join(process.cwd(), "assets/fonts", `inter-latin-${weight}-normal.woff`));
  } catch (e) {
    console.error("Receipt font missing:", weight, e);
    return null;
  }
}

// Shrink long names so they fit on one or two lines.
function headlineSize(label: string): number {
  if (label.length <= 12) return 112;
  if (label.length <= 20) return 92;
  if (label.length <= 32) return 72;
  return 56;
}

function verdict(r: Receipt | null, pct: number | null): string {
  if (!r) return "Called before it happened";
  if (r.event_status === "settled") return r.is_correct ? `CALLED IT  +${r.points ?? 0}` : "MISSED THIS ONE";
  if (r.event_status === "void") return "This one was cancelled";
  if (pct !== null && pct <= 40) return `Only ${pct}% of fans picked this`;
  if (pct !== null) return `${pct}% of fans picked this`;
  return "Called before it happened";
}

// The image that shows when a receipt link is shared on WhatsApp, X or Instagram.
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, regular, bold, black] = await Promise.all([getReceipt(id), font(400), font(700), font(900)]);
  const pct = r ? sharePct(r) : null;
  const label = r ? r.option_label : "Not found";
  const settledRight = r?.event_status === "settled" && r.is_correct;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#ffd23f",
          color: "#0b0b12",
          padding: "60px 72px",
          fontFamily: "Inter",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span
            style={{
              fontSize: 26,
              fontWeight: 900,
              letterSpacing: 8,
              background: "#0b0b12",
              color: "#ffd23f",
              padding: "8px 18px",
              borderRadius: 8,
            }}
          >
            RECEIPT
          </span>
          <span style={{ fontSize: 28, fontWeight: 700 }}>
            {r ? `${formatIST(r.picked_at)} IST` : ""}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 38, fontWeight: 700 }}>
            {r ? `${r.display_name} called it` : "Prediction"}
          </span>
          <span
            style={{
              fontSize: headlineSize(label),
              fontWeight: 900,
              lineHeight: 1.02,
              marginTop: 6,
              letterSpacing: -2,
            }}
          >
            {label}
          </span>
          <span style={{ fontSize: 32, marginTop: 18, fontWeight: 400, opacity: 0.8 }}>
            {r ? `${r.event_title}  ·  ${r.season_name}` : ""}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderTop: "4px dashed rgba(11,11,18,0.35)",
            paddingTop: 24,
          }}
        >
          <span
            style={{
              fontSize: settledRight ? 46 : 36,
              fontWeight: 900,
            }}
          >
            {verdict(r, pct)}
          </span>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <span style={{ fontSize: 52, fontWeight: 900, lineHeight: 1 }}>
              {BRAND.name}
              <span style={{ color: "#ff3d7f" }}>.</span>
            </span>
            <span style={{ fontSize: 22, fontWeight: 700 }}>{BRAND.tagline}</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        regular && { name: "Inter", data: regular, weight: 400 as const, style: "normal" as const },
        bold && { name: "Inter", data: bold, weight: 700 as const, style: "normal" as const },
        black && { name: "Inter", data: black, weight: 900 as const, style: "normal" as const },
      ].filter((f): f is NonNullable<typeof f> => Boolean(f)),
    },
  );
}
