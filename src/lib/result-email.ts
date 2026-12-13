import { BRAND } from "@/lib/brand";
// The "your results are in" email. Pure: no env or network, so it can be previewed locally.
import { formatIST } from "@/lib/types";

export type Pending = {
  pick_id: string;
  user_id: string;
  email: string;
  display_name: string;
  opted_out: boolean;
  season_name: string;
  season_slug: string;
  show_language: string | null;
  event_title: string;
  picked: string;
  winners: string | null;
  points: number;
  doubled: boolean;
  called?: boolean;
};

export type Open = { title: string; lock_at: string; slug: string; season: string };
export type UserArmy = { season_slug: string; label: string; rank_now: number; points: number; evicted: boolean };

const C = {
  bg: "#241552",
  card: "#33206e",
  row: "#46318f",
  ink: "#fbf4ff",
  muted: "#cfc2e8",
  rani: "#e5007d",
  marigold: "#ffb627",
};
const HEAD = "'Arial Black','Helvetica Neue',Arial,sans-serif";
const BODY = "'Helvetica Neue',Arial,sans-serif";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function composeResultEmail(
  picks: Pending[],
  rank: number | undefined,
  open: Open[],
  site: string,
  unsub: string,
  army?: UserArmy,
) {
  const hi = picks.every((p) => (p.show_language ?? "hi") === "hi");
  const name = picks[0].display_name;
  const isRight = (p: { points: number; called?: boolean }) => (p.called ?? p.points > 0);
  const wins = picks.filter(isRight);
  const losses = picks.length - wins.length;
  const total = picks.reduce((t, p) => t + p.points, 0);
  const first = picks[0];
  const allRight = losses === 0;
  const allWrong = wins.length === 0;

  const subject =
    picks.length === 1
      ? wins.length
        ? hi
          ? `Sahi pakda! ${first.winners} 🎯 +${first.points}`
          : `You called it: ${first.winners} (+${first.points})`
        : hi
          ? `Is baar nahi: ${first.winners} nikla`
          : `Not this time: it was ${first.winners}`
      : hi
        ? `${wins.length} sahi, ${losses} galat: tere results aa gaye`
        : `${wins.length} right, ${losses} wrong: your results are in`;

  const headline = allRight
    ? hi ? "Sahi pakda." : "Called it."
    : allWrong
      ? hi ? "Is baar nahi." : "Not this time."
      : hi ? "Results aa gaye." : "Results are in.";
  const sub = allRight
    ? hi ? `Kya baat, ${name}. Tera andaaza sahi nikla.` : `Nice one, ${name}. You saw it coming.`
    : allWrong
      ? hi ? `${name}, agla pick abhi khula hai. Wapas aa ja.` : `${name}, the next pick is already open.`
      : hi ? `${name}, kuch sahi, kuch galat. Score dekh.` : `${name}, some right, some wrong. Here's the score.`;

  // Their shows first, then everything else; at most 3 picks to make next.
  const theirs = new Set(picks.map((p) => p.season_slug));
  const next = [...open.filter((o) => theirs.has(o.slug)), ...open.filter((o) => !theirs.has(o.slug))].slice(0, 3);
  const playUrl = `${site}/play/${next[0]?.slug ?? first.season_slug}?s=email`;
  const bestWin = wins.sort((a, b) => b.points - a.points)[0];

  const pts = (n: number) => (n > 0 ? `+${n}` : `${n}`);

  const rows = picks
    .map((p) => {
      const right = isRight(p);
      return `
      <tr><td colspan="2" style="padding:0 0 10px 0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.row}" style="background:${C.row};border-radius:16px">
          <tr>
            <td style="padding:14px 16px;font-family:${BODY}">
              <div style="font-size:12px;color:${C.muted}">${esc(p.season_name)} · ${esc(p.event_title)}</div>
              <div style="font-family:${HEAD};font-size:19px;line-height:1.2;color:${C.ink};padding-top:4px">${esc(p.picked)}${p.doubled ? ` <span style="color:${C.marigold};font-size:14px">x2</span>` : ""}</div>
              <div style="font-size:13px;color:${C.muted};padding-top:3px">Result: ${esc(p.winners ?? "")}</div>
            </td>
            <td align="right" valign="middle" style="padding:14px 16px;white-space:nowrap">
              <span style="display:inline-block;font-family:${HEAD};font-size:20px;color:${right ? C.marigold : C.muted}">${right ? pts(p.points) : `${hi ? "Galat" : "Missed"}${p.points ? ` (${pts(p.points)})` : ""}`}</span>
            </td>
          </tr>
        </table>
      </td></tr>`;
    })
    .join("");

  const nextRows = next
    .map(
      (o) => `
      <tr><td style="padding:8px 0;border-top:1px solid ${C.row};font-family:${BODY}">
        <div style="font-size:15px;font-weight:700;color:${C.ink}">${esc(o.title)}</div>
        <div style="font-size:12px;color:${C.muted};padding-top:2px">${esc(o.season)} · locks ${esc(formatIST(o.lock_at))}</div>
      </td></tr>`,
    )
    .join("");

  const footer = hi
    ? "Ye email isliye aaya kyunki tune Andaaza pe Google se sign in karke pick lagaya. Andaaza ek free fan game hai, kisi show ka official vote nahi."
    : "You're getting this because you made a pick on Andaaza while signed in with Google. Andaaza is a free fan game, not the official vote of any show.";

  const html = `<!doctype html><html><head><meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"></head>
<body style="margin:0;padding:0;background:${C.bg}" bgcolor="${C.bg}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.bg}" style="background:${C.bg}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px">

  <tr><td style="font-family:${HEAD};font-size:22px;color:${C.ink};padding:0 4px 18px">andaaza<span style="color:${C.rani}">?</span></td></tr>

  <tr><td bgcolor="${C.card}" style="background:${C.card};border-radius:26px;padding:26px 22px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td style="font-family:${HEAD};font-size:38px;line-height:1;color:${C.ink};letter-spacing:-1px">${esc(headline)}</td>
        <td align="right" valign="top" style="white-space:nowrap">
          <span style="display:inline-block;border:3px solid ${total >= 0 ? C.marigold : C.muted};color:${total >= 0 ? C.marigold : C.muted};border-radius:10px;padding:4px 10px;font-family:${HEAD};font-size:20px">${pts(total)}</span>
        </td>
      </tr>
      <tr><td colspan="2" style="font-family:${BODY};font-size:15px;color:${C.muted};padding:12px 0 20px">${esc(sub)}</td></tr>
      ${rows}
      ${
        bestWin
          ? `<tr><td colspan="2" style="padding-top:6px">
        <a href="${site}/p/${bestWin.pick_id}?s=email" style="display:inline-block;background:${C.ink};color:${C.rani};text-decoration:none;font-family:${HEAD};font-size:15px;padding:12px 20px;border-radius:999px">${hi ? "Saboot share kar" : "Share your proof card"}</a>
      </td></tr>`
          : ""
      }
      ${
        army && total > 0
          ? `<tr><td colspan="2" style="padding-top:18px;font-family:${BODY};font-size:14px;color:${C.muted}">
        ${army.evicted
          ? `${esc(army.label)} is out, so your points aren't helping an army right now. <a href="${site}/play/${army.season_slug}?s=email" style="color:${C.ink};text-decoration:underline">Pick a new army</a>`
          : `Your points also went to <span style="color:${C.ink};font-weight:700">${esc(army.label)} Army</span>, now #${army.rank_now} with ${army.points} pts. <a href="${site}/leaderboard?view=armies&s=email" style="color:${C.ink};text-decoration:underline">See the armies</a>`}
      </td></tr>`
          : ""
      }
      ${
        rank
          ? `<tr><td colspan="2" style="padding-top:22px;font-family:${BODY};font-size:14px;color:${C.muted}">
        <span style="font-family:${HEAD};font-size:26px;color:${C.ink}">#${rank}</span>&nbsp; ${hi ? "overall rank" : "overall"} ·
        <a href="${site}/leaderboard?s=email" style="color:${C.ink};text-decoration:underline">${hi ? "Leaderboard dekh" : "See the leaderboard"}</a>
      </td></tr>`
          : ""
      }
    </table>
  </td></tr>

  ${
    next.length
      ? `<tr><td style="height:14px;line-height:14px;font-size:0">&nbsp;</td></tr>
  <tr><td bgcolor="${C.card}" style="background:${C.card};border-radius:26px;padding:22px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="font-family:${HEAD};font-size:20px;color:${C.ink};padding-bottom:8px">${hi ? "Agla andaaza" : "Your next calls"}</td></tr>
      ${nextRows}
      <tr><td style="padding-top:16px">
        <a href="${playUrl}" style="display:block;text-align:center;background:${C.marigold};color:${C.bg};text-decoration:none;font-family:${HEAD};font-size:18px;padding:15px 20px;border-radius:999px">${hi ? "Picks lagao" : "Make your picks"}</a>
      </td></tr>
    </table>
  </td></tr>`
      : ""
  }

  <tr><td style="height:14px;line-height:14px;font-size:0">&nbsp;</td></tr>
  <tr><td bgcolor="${C.card}" style="background:${C.card};border-radius:26px;padding:18px 22px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="font-family:${BODY};font-size:14px;line-height:1.5;color:${C.ink};padding-bottom:12px">${hi ? "Har episode ke baad results aur naye picks, seedha WhatsApp pe." : "Results and new picks after every episode, straight to WhatsApp."}</td></tr>
      <tr><td><a href="${BRAND.whatsappChannel}" style="display:inline-block;background:#25D366;color:#0b2e17;text-decoration:none;font-family:${HEAD};font-size:15px;padding:11px 18px;border-radius:999px">${hi ? "WhatsApp channel follow kar" : "Follow on WhatsApp"}</a></td></tr>
    </table>
  </td></tr>

  <tr><td style="font-family:${BODY};font-size:11px;line-height:1.5;color:${C.muted};padding:20px 6px 0">${esc(footer)} <a href="${unsub}" style="color:${C.muted}">${hi ? "Ye emails band karo" : "Stop these emails"}</a></td></tr>
</table>
</td></tr></table></body></html>`;

  const text = [
    `${headline} ${pts(total)}`,
    sub,
    "",
    ...picks.map(
      (p) => `${isRight(p) ? "✓" : "✗"} ${p.event_title} (${p.season_name})\n   ${hi ? "Tera pick" : "You"}: ${p.picked}. Result: ${p.winners}. ${pts(p.points)}`,
    ),
    "",
    rank ? (hi ? `Overall rank: #${rank}` : `Overall rank: #${rank}`) : "",
    bestWin ? `${hi ? "Saboot" : "Proof card"}: ${site}/p/${bestWin.pick_id}?s=email` : "",
    "",
    next.length ? (hi ? "Agla andaaza:" : "Your next calls:") : "",
    ...next.map((o) => `- ${o.title} (${o.season}), locks ${formatIST(o.lock_at)}`),
    playUrl,
    "",
    `${hi ? "WhatsApp channel" : "Follow on WhatsApp"}: ${BRAND.whatsappChannel}`,
    "",
    footer,
    `${hi ? "Ye emails band karo" : "Stop these emails"}: ${unsub}`,
  ]
    .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
    .join("\n");

  return { subject, html, text };
}
