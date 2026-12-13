"use client";

import { supabaseBrowser } from "@/lib/supabase/client";
import { inAppBrowser } from "@/lib/client-actions";

export const PUSH_KEY = "andaaza_push_on";

// True where the browser can show push notifications and nobody has said no yet.
export function canAskPush(): boolean {
  if (typeof window === "undefined") return false;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return false;
  if (inAppBrowser()) return false;
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return false;
  if (Notification.permission === "denied") return false;
  try {
    if (localStorage.getItem(PUSH_KEY) === "1" && Notification.permission === "granted") return false;
  } catch {}
  return true;
}

function keyBytes(base64: string): Uint8Array {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function turnOnPush(): Promise<"on" | "denied" | "error"> {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return "denied";
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) as BufferSource,
      }));
    const supabase = supabaseBrowser();
    let { data } = await supabase.auth.getSession();
    if (!data.session) {
      await supabase.auth.signInAnonymously();
      ({ data } = await supabase.auth.getSession());
    }
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify(sub.toJSON()),
    });
    if (!res.ok) return "error";
    try {
      localStorage.setItem(PUSH_KEY, "1");
    } catch {}
    return "on";
  } catch (err) {
    console.error(err);
    return "error";
  }
}
