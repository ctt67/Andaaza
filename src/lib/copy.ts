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
  armyNote: "Signed-in fans backing each housemate to win. Kaccha picks don't count.",
  armyYours: "your army",
  armyGuest: "kaccha",
  armyEmpty: "No one has backed anyone yet. Pehla fan tu ban.",
  armyShare: (who: string, n: number, season: string) => `${who} army: ${n}. ${season} kaun jeetega? Apna andaaza lagao`,
  armyKaccha: (who: string) => `Your ${who} pick is kaccha, so it isn't counted. Sign in below to add it to the army.`,
  stampSaved: "Pakka",
  stampSavedX2: "Pakka x2",
  stampGuest: "Kaccha",
  guestPickNote: "Kaccha pick. Sign in to make it count and get your saboot.",
  proof: "Saboot",
  challenge: "Tera andaaza vs mera. Dekhte hain kaun sahi nikalta hai.",
  sheetTitle: (many: boolean) => `Your ${many ? "picks are" : "pick is"} kaccha.`,
  sheetBody: (many: boolean, who?: string) =>
    `Sign in to make ${many ? "them" : "it"} pakka: counted${who ? ` in the ${who} army` : ""}, on the leaderboard, with a saboot to show off.`,
  sheetButton: "Make it pakka with Google",
  revealGuest: "These points are kaccha. Sign in to bank them and get on the leaderboard.",
  revealProof: "Show off your saboot",
  intro: "Pick before it locks. Call an upset most fans missed and you score big. Guest picks stay kaccha until you sign in.",
  receiptLead: (n: string) => `${n} ne pehle hi bol diya tha`,
  receiptRight: "Sahi nikla",
  receiptWrong: "Galat",
  receiptShare: (pick: string) => `Maine pehle hi bol diya tha: ${pick}. Saboot dekh lo.`,
  receiptCta: "Lagao apna andaaza",
  pollTitle: "Aaj ka Andaaza",
  pollNote: "Daily poll. No points, sirf dil ki baat.",
  pollVoted: (n: number) => `${n} ${n === 1 ? "vote" : "votes"} so far. Naya sawaal kal.`,
  pollYesterday: (label: string, pct: number, q: string) => `Kal ka result: ${pct}% ne kaha ${label} (${q})`,
  pollShare: (q: string) => `${q} Mera vote ho gaya, tera?`,
  stakes: (pct: number | null, label: string, pts: number) =>
    pct === null
      ? `Sabse pehla andaaza tera. ${label} sahi nikla toh abhi ke hisaab se +${pts} points.`
      : `${pct < 40 ? "Sirf " : ""}${pct}% fans ${label} ke saath. Sahi nikla toh abhi ke hisaab se +${pts} points.`,
  stakesHow: "Jitne kam fans tere saath, utne zyada points.",
  resultWhen: (when: string) => `Picks lock ${when}, result episode ke baad.`,
  saveWa: "WhatsApp pe bhej",
  waText: (title: string, label: string, url: string) => `Mera andaaza: ${label} (${title}). Tera kya hai? ${url}`,
  remindResult: "Result yaad dila",
  nextPick: (left: number) => `Agla pick lagao (${left} baaki)`,
};

const EN: typeof HI = {
  tagline: "Who wins, who goes home? Make your call.",
  taglineShort: "Make your call.",
  greet: (n: string) => `Hey ${n}`,
  armyTitle: "Whose fan army is biggest?",
  armyNote: "Signed-in fans backing each contestant to win. Draft picks don't count.",
  armyYours: "your army",
  armyGuest: "draft",
  armyEmpty: "No one has backed anyone yet. Be the first.",
  armyShare: (who: string, n: number, season: string) => `${who} army: ${n}. Who wins ${season}? Make your call`,
  armyKaccha: (who: string) => `Your ${who} pick is a draft, so it isn't counted. Sign in below to add it to the army.`,
  stampSaved: "Locked",
  stampSavedX2: "Locked x2",
  stampGuest: "Draft",
  guestPickNote: "Draft pick. Sign in to make it count and get your proof card.",
  proof: "Proof",
  challenge: "My calls vs yours. Let's see who's right.",
  sheetTitle: (many: boolean) => `Your ${many ? "picks are drafts" : "pick is a draft"}.`,
  sheetBody: (many: boolean, who?: string) =>
    `Sign in to lock ${many ? "them" : "it"} in: counted${who ? ` in the ${who} army` : ""}, on the leaderboard, with a proof card to show off.`,
  sheetButton: "Lock it in with Google",
  revealGuest: "These points aren't saved yet. Sign in to bank them and get on the leaderboard.",
  revealProof: "Show off your proof card",
  intro: "Pick before it locks. Call an upset most fans missed and you score big. Guest picks stay drafts until you sign in.",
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
    pct === null
      ? `You're the first to call this. If ${label} is right, that's +${pts} points right now.`
      : `${pct < 40 ? "Only " : ""}${pct}% of fans picked ${label}. If you're right, that's +${pts} points right now.`,
  stakesHow: "The fewer fans with you, the more points.",
  resultWhen: (when: string) => `Picks lock ${when}. Result after the episode.`,
  saveWa: "Send on WhatsApp",
  waText: (title: string, label: string, url: string) => `My call: ${label} (${title}). What's yours? ${url}`,
  remindResult: "Remind me of the result",
  nextPick: (left: number) => `Make your next pick (${left} left)`,
};

export function copy(lang: Lang) {
  return lang === "en" ? EN : HI;
}
