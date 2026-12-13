// Silhouette scene art for the homepage show tiles. Original generic figures only:
// no show logos, no stills, no real contestants. Returned as SVG markup strings.

const D = "#14062a";
const D2 = "#1f0b3a";

export type TileTheme = { a: string; b: string; scene: "house" | "podium" | "throne" | "bike" | "lineup" };

const THEMES: Record<string, TileTheme> = {
  "bigg-boss-20": { a: "#ff2d95", b: "#5b21b6", scene: "house" },
  "bigg-boss-telugu-10": { a: "#ff8a00", b: "#9d174d", scene: "podium" },
  "bigg-boss-tamil-10": { a: "#14b8a6", b: "#1e3a8a", scene: "throne" },
  "roadies-rebirth": { a: "#a855f7", b: "#1e1b4b", scene: "bike" },
};
const FALLBACK: TileTheme[] = [
  { a: "#ff2d95", b: "#5b21b6", scene: "lineup" },
  { a: "#ff8a00", b: "#9d174d", scene: "lineup" },
  { a: "#14b8a6", b: "#1e3a8a", scene: "lineup" },
  { a: "#a855f7", b: "#1e1b4b", scene: "lineup" },
];

export function themeFor(slug: string, i: number): TileTheme {
  if (THEMES[slug]) return THEMES[slug];
  if (/roadies/.test(slug)) return { a: "#a855f7", b: "#1e1b4b", scene: "bike" };
  return FALLBACK[i % FALLBACK.length]!;
}

type Hair = "long" | "bun" | "cap" | "spiky" | "pony" | "plain";
const HAIR: Record<Hair, string> = {
  long: '<path d="M-13,-2 C-15,-20 15,-20 13,-2 C16,14 17,30 14,40 L-14,40 C-17,30 -16,14 -13,-2Z"/>',
  bun: '<circle cx="2" cy="-17" r="7"/>',
  cap: '<path d="M-12,-6 C-12,-20 12,-20 12,-6 Z"/><path d="M8,-8 L24,-5 L10,-3Z"/>',
  spiky: '<path d="M-12,-6 L-10,-18 L-5,-13 L-1,-21 L3,-13 L8,-19 L10,-11 L13,-6Z"/>',
  pony: '<path d="M9,-8 C22,-6 22,14 16,24 C14,12 12,2 9,-2Z"/><path d="M-12,-4 C-12,-18 12,-18 12,-4Z"/>',
  plain: "",
};

function fig(x: number, y: number, sc: number, h: Hair, fill = D, op = 1): string {
  return `<g transform="translate(${x},${y}) scale(${sc})" fill="${fill}" opacity="${op}"><path d="M-30,80 C-30,44 -20,32 0,31 C20,32 30,44 30,80 Z"/><rect x="-6" y="10" width="12" height="24" rx="4"/>${HAIR[h]}<ellipse cx="0" cy="0" rx="11.5" ry="14"/></g>`;
}

function q(x: number, y: number, size = 26): string {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="var(--font-bricolage), sans-serif" font-weight="800" font-size="${size}" fill="#ffd166" stroke="#2a0a3d" stroke-width="2.5">?</text>`;
}

function walker(x: number, y: number): string {
  return `<g transform="translate(${x},${y})" fill="${D}"><circle cx="0" cy="-46" r="7.5"/><rect x="-8" y="-37" width="16" height="28" rx="7"/><rect x="-7" y="-12" width="6.5" height="26" rx="3" transform="rotate(14 -4 -12)"/><rect x="0.5" y="-12" width="6.5" height="26" rx="3" transform="rotate(-16 4 -12)"/><rect x="6" y="-34" width="5" height="20" rx="2.5" transform="rotate(-10 8 -34)"/><rect x="9" y="-16" width="15" height="19" rx="3"/><rect x="13" y="-20" width="7" height="5" rx="2" fill="none" stroke="${D}" stroke-width="2"/></g>`;
}

function scene(kind: TileTheme["scene"], id: string): string {
  const sp = `url(#sp-${id})`;
  switch (kind) {
    case "house":
      return `<path d="M10,150 V82 L78,36 L146,82 V150 Z" fill="${D2}" opacity=".55"/>
<path d="M4,86 L78,34 L152,86" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linejoin="round"/>
<rect x="104" y="80" width="34" height="70" rx="3" fill="#ffe9a8"/><rect x="104" y="80" width="34" height="70" rx="3" fill="${sp}"/>
${fig(30, 92, 0.62, "bun")}${fig(58, 96, 0.7, "long")}${fig(84, 100, 0.62, "cap", D, 0.95)}${walker(121, 142)}${q(121, 74)}`;
    case "podium":
      return `<polygon points="58,0 98,0 120,150 36,150" fill="${sp}"/>
<rect x="8" y="112" width="44" height="38" fill="${D2}"/><rect x="56" y="96" width="44" height="54" fill="${D}"/><rect x="104" y="120" width="44" height="30" fill="${D2}"/>
<text x="30" y="137" text-anchor="middle" font-family="var(--font-bricolage), sans-serif" font-weight="800" font-size="16" fill="#fff" opacity=".5">2</text>
<text x="78" y="128" text-anchor="middle" font-family="var(--font-bricolage), sans-serif" font-weight="800" font-size="20" fill="#ffd166">1</text>
<text x="126" y="142" text-anchor="middle" font-family="var(--font-bricolage), sans-serif" font-weight="800" font-size="14" fill="#fff" opacity=".5">3</text>
${fig(30, 70, 0.58, "pony")}${fig(126, 80, 0.55, "spiky")}
<g transform="translate(78,58)" fill="${D}"><path d="M-17,-26 h34 v10 a17,19 0 0 1 -34,0 z"/><path d="M-17,-22 h-8 a8,10 0 0 0 10,13" fill="none" stroke="${D}" stroke-width="4"/><path d="M17,-22 h8 a8,10 0 0 1 -10,13" fill="none" stroke="${D}" stroke-width="4"/><rect x="-4" y="1" width="8" height="12"/><rect x="-14" y="12" width="28" height="8" rx="2"/></g>
${q(78, 52, 24)}
${Array.from({ length: 10 }, (_, k) => `<rect x="${12 + k * 14}" y="${44 + ((k * 37) % 40)}" width="4" height="7" fill="${["#ffd166", "#fff", "#e5007d"][k % 3]}" transform="rotate(${k * 40} ${14 + k * 14} ${48 + ((k * 37) % 40)})" opacity=".85"/>`).join("")}`;
    case "throne":
      return `<polygon points="58,0 98,0 128,150 28,150" fill="${sp}"/>
<path d="M44,150 V62 C44,40 58,30 78,26 C98,30 112,40 112,62 V150 Z" fill="#4c1d95"/><path d="M50,150 V64 C50,46 62,37 78,34 C94,37 106,46 106,64 V150 Z" fill="#6d28d9" opacity=".6"/>
<path d="M44,62 C44,40 58,30 78,26 C98,30 112,40 112,62" fill="none" stroke="#ffd166" stroke-width="3" opacity=".8"/><circle cx="78" cy="24" r="5" fill="#ffd166" opacity=".9"/>
<rect x="36" y="100" width="18" height="50" rx="6" fill="#3b0f7a" stroke="#ffd166" stroke-width="2"/><rect x="102" y="100" width="18" height="50" rx="6" fill="#3b0f7a" stroke="#ffd166" stroke-width="2"/>
${fig(78, 88, 0.95, "plain", "#0a0215")}${q(78, 64)}${fig(14, 128, 0.5, "long", D, 0.9)}${fig(142, 128, 0.5, "cap", D, 0.9)}`;
    case "bike":
      return `<polygon points="66,70 90,70 156,150 0,150" fill="#000" opacity=".3"/>
${fig(20, 66, 0.45, "cap", "#2a0f4a", 0.9)}${fig(136, 66, 0.45, "spiky", "#2a0f4a", 0.9)}${fig(42, 70, 0.5, "pony", "#2a0f4a", 0.95)}${fig(114, 70, 0.5, "long", "#2a0f4a", 0.95)}
<g transform="translate(78,104) scale(.95)" stroke="${D}" stroke-linecap="round" stroke-linejoin="round" fill="none">
<circle cx="-30" cy="6" r="14" stroke-width="6"/><circle cx="30" cy="6" r="14" stroke-width="6"/><circle cx="-30" cy="6" r="17" stroke="#ffd166" stroke-width="1.5" opacity=".7"/><circle cx="30" cy="6" r="17" stroke="#ffd166" stroke-width="1.5" opacity=".7"/>
<path d="M-30,6 L-8,-12 L16,-12 L30,6 M16,-12 L24,-26 M20,-26 h10" stroke-width="6"/><path d="M-20,-14 L4,-16" stroke-width="9"/></g>
<g transform="translate(78,104) scale(.95)" fill="${D}"><path d="M-12,-14 C-14,-32 -6,-42 6,-44 L14,-40 C18,-30 18,-22 22,-24 L24,-20 C14,-14 6,-14 -12,-14 Z"/><circle cx="8" cy="-52" r="10"/></g>
${q(86, 40, 24)}`;
    default:
      return `<polygon points="62,0 94,0 128,150 28,150" fill="${sp}"/>
${fig(22, 70, 0.62, "bun", "#1a0830", 0.85)}${fig(134, 70, 0.62, "cap", "#1a0830", 0.85)}${fig(46, 78, 0.78, "long", "#16072a", 0.95)}${fig(110, 78, 0.78, "spiky", "#16072a", 0.95)}${fig(78, 84, 1, "plain")}${q(78, 48, 30)}`;
  }
}

export function tileArt(slug: string, i: number): string {
  const t = themeFor(slug, i);
  const id = slug.replace(/[^a-z0-9]/gi, "");
  const lights = Array.from({ length: 9 }, (_, k) => `<circle cx="${10 + k * 17}" cy="${18 + (k % 2) * 6}" r="2.2" fill="#fff" opacity=".5"/>`).join("");
  return `<svg viewBox="0 0 156 150" preserveAspectRatio="xMidYMin slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;left:0;top:-10px;width:100%;height:136px"><defs>
<linearGradient id="bg-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.a}"/><stop offset="1" stop-color="${t.b}"/></linearGradient>
<radialGradient id="sp-${id}" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
<rect width="156" height="150" fill="url(#bg-${id})"/>${lights}${scene(t.scene, id)}</svg>`;
}
