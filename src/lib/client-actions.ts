"use client";

import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";

const VID_KEY = "andaaza_vid";
const SRC_KEY = "andaaza_src";
export const NOTRACK_KEY = "andaaza_notrack";

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// A random id per browser, so the admin insights can count unique visitors before anyone signs in.
export function visitorId(): string {
  const ls = store();
  let id = ls?.getItem(VID_KEY) ?? "";
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    ls?.setItem(VID_KEY, id);
  }
  return id;
}

const REFERRERS: [RegExp, string][] = [
  [/reddit\./, "reddit"],
  [/instagram\./, "instagram"],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, "x"],
  [/whatsapp\./, "whatsapp"],
  [/(facebook|fb)\./, "facebook"],
  [/youtube\.|youtu\.be/, "youtube"],
  [/google\./, "google"],
  [/bing\.|duckduckgo\./, "search"],
  [/telegram\.|t\.me/, "telegram"],
];

// Where this visit came from: our share links (?s=wa), any ?s= or utm_source tag, or the referring site.
export function visitSource(): string {
  const params = new URLSearchParams(window.location.search);
  const s = (params.get("s") ?? params.get("utm_source") ?? "").toLowerCase().slice(0, 30);
  if (s) return ["wa", "native", "copy"].includes(s) ? `share_${s}` : s;
  try {
    const host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
    if (!host || host === window.location.hostname) return "direct";
    return REFERRERS.find(([re]) => re.test(host))?.[1] ?? host.slice(0, 30);
  } catch {
    return "direct";
  }
}

// Referrals: ?r=<code> on a share link. The first code a browser sees is kept until the friend gets credited.
const REF_KEY = "andaaza_ref";
export function refCode(userId: string): string {
  return userId.replace(/-/g, "").slice(0, 10);
}
export function captureRef() {
  const r = new URLSearchParams(window.location.search).get("r")?.toLowerCase() ?? "";
  if (!/^[0-9a-f]{10}$/.test(r)) return;
  const ls = store();
  if (ls && !ls.getItem(REF_KEY)) ls.setItem(REF_KEY, r);
}
// After a pick: credits the friend who shared the link once this player has 2 picks. Returns true the moment it pays out.
export async function claimReferral(myId: string): Promise<boolean> {
  const ls = store();
  const code = ls?.getItem(REF_KEY);
  if (!code || code === "done" || code === refCode(myId)) return false;
  const { data, error } = await supabaseBrowser().rpc("claim_referral", { p_code: code });
  if (error) return false;
  const status = (data as { status?: string } | null)?.status ?? "";
  if (["credited", "credited_now", "bad_code", "not_new"].includes(status)) ls?.setItem(REF_KEY, "done");
  if (status === "credited_now") track("ref_credit", {});
  return status === "credited_now";
}

// The source of this browser's first visit. Every later action is credited to it.
export function firstSource(): string {
  const ls = store();
  let src = ls?.getItem(SRC_KEY) ?? "";
  if (!src) {
    src = visitSource();
    ls?.setItem(SRC_KEY, src);
  }
  return src;
}

// Fire-and-forget usage event, stored in our own database for the admin insights.
export function track(name: string, props: Record<string, string | number | boolean> = {}) {
  // Browsers marked as ours (admin visits or ?notrack=1) are left out of the insights.
  if (store()?.getItem(NOTRACK_KEY) === "1") return;
  let extra: Record<string, string> = {};
  try {
    extra = { vid: visitorId(), src: firstSource() };
  } catch {
    // Storage blocked: still record the event.
  }
  void supabaseBrowser()
    .rpc("track", { p_name: name, p_props: { ...props, ...extra } })
    .then(({ error }: { error: { message: string } | null }) => {
      if (error) console.warn("track failed", error.message);
    });
}

// Google refuses sign-in inside apps' built-in browsers (Instagram, Facebook, Snapchat and other webviews).
// Chrome Custom Tabs and Safari views opened by apps like Reddit are real browsers and are not caught here.
export function inAppBrowser(): "android" | "ios" | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent;
  const known = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Snapchat|Line\/|MicroMessenger|LinkedInApp|Twitter for|musical_ly|Bytedance/i;
  const ios = /iPhone|iPad|iPod/i.test(ua);
  if (ios) return known.test(ua) || !/Safari\//.test(ua) ? "ios" : null;
  if (/Android/i.test(ua)) return known.test(ua) || /; wv\)/.test(ua) ? "android" : null;
  return null;
}

export const IN_APP_EVENT = "andaaza:inapp";
export const IMPORT_KEY = "andaaza_import";

// Sign in with Google, keeping a guest's picks by linking the account when possible.
export async function signInWithGoogle(user: User | null, nextPath: string) {
  const supabase = supabaseBrowser();
  const inApp = inAppBrowser();
  if (inApp) {
    track("signin_inapp", { os: inApp, from: nextPath });
    window.dispatchEvent(new CustomEvent(IN_APP_EVENT));
    return;
  }
  const redirectTo = `${window.location.origin}/auth/callback?adult=1&next=${encodeURIComponent(nextPath)}`;
  track("signin_click", { from: nextPath, guest: !!user?.is_anonymous });
  if (user?.is_anonymous) {
    const { error } = await supabase.auth.linkIdentity({ provider: "google", options: { redirectTo } });
    if (!error) return;
    console.warn("Linking failed, falling back to sign-in", error);
  }
  await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
}

// The guest's Google account already belongs to another Andaaza account: remember the guest's
// picks, then sign in to that account. The feed adds the picks on return (see IMPORT_KEY).
export async function reloginWithGoogle() {
  const supabase = supabaseBrowser();
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user?.is_anonymous) {
      const { data } = await supabase.from("picks").select("event_id, option_id").eq("user_id", user.id);
      const pairs = ((data ?? []) as { event_id: string; option_id: string }[]).map((r) => `${r.event_id}.${r.option_id}`);
      if (pairs.length) store()?.setItem(IMPORT_KEY, pairs.join("~"));
    }
  } catch (e) {
    console.warn("Couldn't save guest picks before sign-in", e);
  }
  track("signin_relogin", {});
  const back = window.location.pathname.startsWith("/play/") ? window.location.pathname : "/play/bigg-boss-20";
  const redirectTo = `${window.location.origin}/auth/callback?adult=1&next=${encodeURIComponent(back)}`;
  await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
}

// Google Calendar link that reminds you an hour before a pick locks.
// Calendar reminder about a day after a pick locks, when the result is usually in.
export function resultReminderUrl(title: string, label: string, lockAtIso: string, pageUrl: string): string {
  const start = new Date(new Date(lockAtIso).getTime() + 26 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 15 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Andaaza result: ${title}`,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `Your pick: ${label}. See if you called it: ${pageUrl}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function reminderUrl(title: string, lockAtIso: string, pageUrl: string): string {
  const lock = new Date(lockAtIso).getTime();
  const start = new Date(lock - 60 * 60 * 1000);
  const end = new Date(lock - 45 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Andaaza: lock your pick (${title})`,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `Picks lock in an hour. Make yours: ${pageUrl}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
