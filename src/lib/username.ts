// Username accounts: shared rules for the sign-up route and the form.
// The login address is a placeholder that is never mailed (see pending_result_emails).

export const USERNAME_DOMAIN = "u.andaaza.in";

export function loginEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${USERNAME_DOMAIN}`;
}

const RESERVED = [
  "admin", "andaaza", "support", "help", "official", "moderator", "mod", "staff", "team", "root",
  "salman", "salmankhan", "biggboss", "colors", "jiohotstar", "hotstar", "mtv", "roadies", "null", "undefined",
];

// A short list of common slurs and abuse, matched anywhere in the name. Not exhaustive.
const BLOCKED = [
  "chutiya", "chutia", "madarchod", "mc", "bc", "behenchod", "bhenchod", "bsdk", "gandu", "randi", "lund", "lauda", "loda",
  "bhosdi", "harami", "kutta", "kutti", "fuck", "shit", "bitch", "slut", "whore", "nigger", "nigga", "rape", "porn", "sex",
];

export function usernameProblem(raw: string): string | null {
  const u = raw.trim();
  if (u.length < 3) return "Username needs at least 3 characters.";
  if (u.length > 20) return "Keep the username under 20 characters.";
  if (!/^[A-Za-z0-9_.]+$/.test(u)) return "Use letters, numbers, _ or . only.";
  const low = u.toLowerCase();
  const squashed = low.replace(/[_.]/g, "");
  if (RESERVED.includes(squashed)) return "That username is taken.";
  if (BLOCKED.some((b) => (b.length <= 2 ? squashed === b : squashed.includes(b)))) return "Pick a different username.";
  return null;
}

export function passwordProblem(p: string): string | null {
  if (p.length < 6) return "Password needs at least 6 characters.";
  if (p.length > 72) return "Password is too long.";
  return null;
}

export function emailProblem(e: string): string | null {
  if (!e.trim()) return null; // optional
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) ? null : "That email doesn't look right.";
}
