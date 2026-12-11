import { readFile } from "node:fs/promises";
import { copy, langFor } from "@/lib/copy";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { crowdLine, getReceipt, type Receipt } from "@/lib/receipt";
import { formatIST } from "@/lib/types";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Andaaza saboot";

const VIOLET = "#241552";
const INK = "#FBF4FF";
const RANI = "#E5007D";
const MARIGOLD = "#FFB627";

// If a font file is missing on the server, draw with the built-in font instead of failing.
async function font(file: string): Promise<Buffer | null> {
  try {
    return await readFile(join(process.cwd(), "assets/fonts", file));
  } catch (e) {
    console.error("Saboot font missing:", file, e);
    return null;
  }
}

function headlineSize(label: string): number {
  if (label.length <= 12) return 116;
  if (label.length <= 20) return 92;
  if (label.length <= 32) return 70;
  return 54;
}

function footer(r: Receipt | null): string {
  if (!r) return "Called before it happened";
  if (r.event_status === "settled") return r.is_correct ? `Called it. +${r.points ?? 0} points` : "Missed this one";
  if (r.event_status === "void") return "This question was cancelled";
  return crowdLine(r);
}

// The image shown when a saboot link is shared on WhatsApp, X or Instagram.
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, display, body, bodyBold] = await Promise.all([
    getReceipt(id),
    font("bricolage-800.woff"),
    font("figtree-500.woff"),
    font("figtree-700.woff"),
  ]);
  const label = r ? r.option_label : "Not found";
  const settled = r?.event_status === "settled";
  const t = copy(langFor({ name: r?.season_name }));
  const stamp = settled ? (r!.is_correct ? t.receiptRight : t.receiptWrong) : t.stampSaved;
  const stampColor = settled && !r!.is_correct ? "rgba(36,21,82,0.55)" : RANI;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: VIOLET,
          padding: 44,
          fontFamily: "Figtree",
        }}
      >
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: INK,
            color: VIOLET,
            borderRadius: 40,
            padding: "40px 56px 40px",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: "Bricolage", fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>
              {t.proof}
            </span>
            <div
              style={{
                display: "flex",
                transform: "rotate(-6deg)",
                border: `6px solid ${stampColor}`,
                color: stampColor,
                borderRadius: 14,
                padding: "4px 20px",
                fontFamily: "Bricolage",
                fontSize: 50,
                fontWeight: 800,
              }}
            >
              {stamp}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", maxWidth: 860 }}>
            <span style={{ fontSize: 34, fontWeight: 700 }}>
              {r ? `${t.receiptLead(r.display_name)}${r.doubled ? " (Double down)" : ""}` : "Prediction"}
            </span>
            <span
              style={{
                fontFamily: "Bricolage",
                fontSize: headlineSize(label),
                fontWeight: 800,
                lineHeight: 0.98,
                letterSpacing: -4,
                marginTop: 4,
              }}
            >
              {label}
            </span>
            <span style={{ fontSize: 30, marginTop: 16, opacity: 0.7 }}>{r ? r.event_title : ""}</span>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              borderTop: "4px dashed rgba(36,21,82,0.22)",
              paddingTop: 22,
            }}
          >
            <span style={{ fontFamily: "Bricolage", fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>
              {footer(r)}
            </span>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <span style={{ fontSize: 24, fontWeight: 700, opacity: 0.65 }}>
                {r ? `${formatIST(r.picked_at)} IST` : ""}
              </span>
              <span style={{ display: "flex", fontFamily: "Bricolage", fontSize: 44, fontWeight: 800 }}>
                Andaaza<span style={{ color: MARIGOLD }}>.</span>
              </span>
            </div>
          </div>

        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        display && { name: "Bricolage", data: display, weight: 800 as const, style: "normal" as const },
        body && { name: "Figtree", data: body, weight: 500 as const, style: "normal" as const },
        bodyBold && { name: "Figtree", data: bodyBold, weight: 700 as const, style: "normal" as const },
      ].filter((f): f is NonNullable<typeof f> => Boolean(f)),
    },
  );
}
