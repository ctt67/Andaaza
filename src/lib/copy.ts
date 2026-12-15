// Interface copy per audience. Hindi shows get Hinglish; Telugu, Tamil and other non-Hindi
// shows get plain English, since those fans read English but not Hindi.

export type Lang = "hi" | "en";

const NON_HINDI = /\b(telugu|tamil|kannada|malayalam|bangla|bengali|marathi)\b/i;

// Language from the show's language code when known, else from the season name.
export function langFor(season?: { language?: string | null; name?: string | null } | null): Lang {
  if (season?.language) return season.language === "hi" ? "hi" : "en";
  return season?.name && NON_HINDI.test(season.name) ? "en" : "hi";
}

const HI = {
  tagline: "Kaun jeetega, kaun bahar? Tera andaaza kya hai?",
  taglineShort: "Tera andaaza kya hai?",
  greet: (n: string) => `Kya scene hai, ${n}?`,
  armyTitle: "Kiski army sabse badi?",
  armyNote: "Fans backing each housemate to win. Guests count at half points.",
  armyYours: "your army",
  armyGuest: "kaccha",
  armyEmpty: "No one has backed anyone yet. Pehla fan tu ban.",
  armyShare: (who: string, n: number, season: string) => `${who} army: ${n}. ${season} kaun jeetega? Apna andaaza lagao`,
  armyKaccha: (who: string) => `You're in ${who} Army at half points. Sign in to give them your full points.`,
  stampSaved: "Pakka",
  stampSavedX2: "Pakka x2",
  stampGuest: "Kaccha",
  guestPickNote: "Guest pick: half points. Sign in for full points and your proof card.",
  proof: "Proof card",
  challenge: "Tera andaaza vs mera. Dekhte hain kaun sahi nikalta hai.",
  sheetTitle: (many: boolean) => `Guest ${many ? "picks" : "pick"}: half points.`,
  sheetBody: (many: boolean, who?: string) =>
    `Sign in to make ${many ? "them" : "it"} pakka: full points${who ? ` for ${who} Army` : ""}, saved to your account, with a proof card to show off.`,
  sheetButton: "Make it pakka with Google",
  revealGuest: "You played as a guest, so these are half points. Sign in and they double, and your picks stay safe.",
  revealProof: "Show off your proof card",
  intro: "Pick before it locks. Call an upset most fans missed and you score big. Guests get half points until they sign in.",
  receiptLead: (n: string) => `${n} ne pehle hi bol diya tha`,
  receiptRight: "Sahi nikla",
  receiptWrong: "Galat",
  receiptShare: (pick: string) => `Maine pehle hi bol diya tha: ${pick}. Proof dekh lo.`,
  receiptCta: "Lagao apna andaaza",
  pollTitle: "Aaj ka Andaaza",
  pollNote: "Daily poll. No points, sirf dil ki baat.",
  pollVoted: (n: number) => `${n} ${n === 1 ? "vote" : "votes"} so far. Naya sawaal kal.`,
  pollYesterday: (label: string, pct: number, q: string) => `Kal ka result: ${pct}% ne kaha ${label} (${q})`,
  pollShare: (q: string) => `${q} Mera vote ho gaya, tera?`,
  stakes: (pct: number | null, label: string, pts: number) =>
    pct === null ? `First call on this one. Get it right for +${pts}.` : `${pct}% picked ${label}. Get it right for +${pts}.`,
  saveWa: "Share on WhatsApp",
  waText: (title: string, label: string, url: string) => `Mera pick: ${label} (${title}). Tera? ${url}`,
  remindResult: "Remind me of the result",
  nextPick: (left: number) => `Next pick (${left} left)`,
  stakesGuest: "Guest = half points. Sign in for full",
  barStakes: (pts: number) => `Guest = half points. Sign in for +${pts}`,
  sheetStakes: (pts: number) => `Sign in for +${pts}, not +${Math.round(pts / 2)}`,
};

const EN: typeof HI = {
  tagline: "Who wins, who goes home? Make your call.",
  taglineShort: "Make your call.",
  greet: (n: string) => `Hey ${n}`,
  armyTitle: "Whose fan army is biggest?",
  armyNote: "Fans backing each contestant to win. Guests count at half points.",
  armyYours: "your army",
  armyGuest: "draft",
  armyEmpty: "No one has backed anyone yet. Be the first.",
  armyShare: (who: string, n: number, season: string) => `${who} army: ${n}. Who wins ${season}? Make your call`,
  armyKaccha: (who: string) => `You're in ${who} Army at half points. Sign in to give them your full points.`,
  stampSaved: "Locked",
  stampSavedX2: "Locked x2",
  stampGuest: "Draft",
  guestPickNote: "Guest pick: half points. Sign in for full points and your proof card.",
  proof: "Proof",
  challenge: "My calls vs yours. Let's see who's right.",
  sheetTitle: (many: boolean) => `Guest ${many ? "picks" : "pick"}: half points.`,
  sheetBody: (many: boolean, who?: string) =>
    `Sign in to lock ${many ? "them" : "it"} in: full points${who ? ` for ${who} Army` : ""}, saved to your account, with a proof card to show off.`,
  sheetButton: "Lock it in with Google",
  revealGuest: "You played as a guest, so these are half points. Sign in and they double, and your picks stay safe.",
  revealProof: "Show off your proof card",
  intro: "Pick before it locks. Call an upset most fans missed and you score big. Guests get half points until they sign in.",
  receiptLead: (n: string) => `${n} called it first`,
  receiptRight: "Called it",
  receiptWrong: "Missed",
  receiptShare: (pick: string) => `I called it first: ${pick}. Here's the proof.`,
  receiptCta: "Make your own call",
  pollTitle: "Today's poll",
  pollNote: "Daily poll. No points, just your opinion.",
  pollVoted: (n: number) => `${n} ${n === 1 ? "vote" : "votes"} so far. New question tomorrow.`,
  pollYesterday: (label: string, pct: number, q: string) => `Yesterday: ${pct}% said ${label} (${q})`,
  pollShare: (q: string) => `${q} I voted, your turn.`,
  stakes: (pct: number | null, label: string, pts: number) =>
    pct === null ? `First call on this one. Get it right for +${pts}.` : `${pct}% picked ${label}. Get it right for +${pts}.`,
  saveWa: "Share on WhatsApp",
  waText: (title: string, label: string, url: string) => `My pick: ${label} (${title}). Yours? ${url}`,
  remindResult: "Remind me of the result",
  nextPick: (left: number) => `Next pick (${left} left)`,
  stakesGuest: "Guest = half points. Sign in for full",
  barStakes: (pts: number) => `Guest = half points. Sign in for +${pts}`,
  sheetStakes: (pts: number) => `Sign in for +${pts}, not +${Math.round(pts / 2)}`,
};

export function copy(lang: Lang) {
  return lang === "en" ? EN : HI;
}
