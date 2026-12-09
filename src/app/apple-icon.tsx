import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// App icon: the Andaaza "A" with the marigold dot.
export default async function AppleIcon() {
  let display: Buffer | null = null;
  try {
    display = await readFile(join(process.cwd(), "assets/fonts", "bricolage-800.woff"));
  } catch {
    display = null;
  }
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#241552",
          borderRadius: 0,
          color: "#FBF4FF",
          fontFamily: "Bricolage",
          fontSize: 134,
          fontWeight: 800,
          letterSpacing: -4,
        }}
      >
        A<span style={{ color: "#FFB627" }}>.</span>
      </div>
    ),
    {
      ...size,
      fonts: display ? [{ name: "Bricolage", data: display, weight: 800 as const, style: "normal" as const }] : [],
    },
  );
}
