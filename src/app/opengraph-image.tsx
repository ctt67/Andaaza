import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Andaaza: Tera andaaza kya hai?";

async function font(file: string): Promise<Buffer | null> {
  try {
    return await readFile(join(process.cwd(), "assets/fonts", file));
  } catch {
    return null;
  }
}

// The preview shown when the home page link is shared.
export default async function Image() {
  const [display, body] = await Promise.all([font("bricolage-800.woff"), font("figtree-700.woff")]);
  const plates = [
    { label: "Kanika", pct: "38%", w: 380, on: true },
    { label: "Scout", pct: "27%", w: 270, on: false },
    { label: "Gullu", pct: "19%", w: 190, on: false },
  ];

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
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 560 }}>
          <span style={{ display: "flex", fontFamily: "Bricolage", fontSize: 52, fontWeight: 800, letterSpacing: -1 }}>
            Andaaza<span style={{ color: "#FFB627" }}>.</span>
          </span>
          <span
            style={{
              fontFamily: "Bricolage",
              fontSize: 104,
              fontWeight: 800,
              lineHeight: 0.92,
              letterSpacing: -4,
            }}
          >
            Tera andaaza kya hai?
          </span>
          <span style={{ fontSize: 30, fontWeight: 700, color: "#CFC2E8" }}>
            Reality TV predictions with your friends. Free, no betting.
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 18, marginLeft: 40, flex: 1 }}>
          {plates.map((p) => (
            <div
              key={p.label}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                position: "relative",
                height: 96,
                borderRadius: 26,
                padding: "0 28px",
                background: p.on ? "#E5007D" : "#33206E",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: p.w,
                  background: p.on ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.07)",
                }}
              />
              <span style={{ fontFamily: "Bricolage", fontSize: 40, fontWeight: 800 }}>{p.label}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 18 }}>
                {p.on && (
                  <span
                    style={{
                      display: "flex",
                      transform: "rotate(-8deg)",
                      border: "4px solid #FFB627",
                      color: "#FFB627",
                      borderRadius: 10,
                      padding: "0 12px",
                      fontFamily: "Bricolage",
                      fontSize: 30,
                      fontWeight: 800,
                    }}
                  >
                    Pakka
                  </span>
                )}
                <span style={{ fontFamily: "Bricolage", fontSize: 36, fontWeight: 800 }}>{p.pct}</span>
              </span>
            </div>
          ))}
        </div>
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
