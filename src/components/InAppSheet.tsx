"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { firstSource, IN_APP_EVENT, inAppBrowser, track } from "@/lib/client-actions";
import UsernameAuth from "@/components/UsernameAuth";

// When sign-in is tapped inside an app's built-in browser, explain why and hand the player to a real browser,
// carrying their guest picks in the link so they don't have to pick again.
export default function InAppSheet() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const os = typeof window === "undefined" ? null : inAppBrowser();

  useEffect(() => {
    async function show() {
      const target = new URL(window.location.href);
      target.hash = "";
      target.searchParams.delete("import");
      target.searchParams.set("s", firstSource());
      // Open straight away, then add the guest's picks to the link once they load.
      setUrl(target.toString());
      setCopied(false);
      setOpen(true);
      try {
        const { data } = await supabaseBrowser().from("picks").select("event_id,option_id");
        const pairs = ((data ?? []) as { event_id: string; option_id: string }[]).map(
          (p) => `${p.event_id}.${p.option_id}`,
        );
        if (pairs.length) {
          target.searchParams.set("import", pairs.slice(0, 20).join("~"));
          setUrl(target.toString());
        }
      } catch {
        // No guest session yet: nothing to carry over.
      }
    }
    const handler = () => void show();
    window.addEventListener(IN_APP_EVENT, handler);
    return () => window.removeEventListener(IN_APP_EVENT, handler);
  }, []);

  if (!open) return null;

  const u = url ? new URL(url) : null;
  const intent = u
    ? `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`
    : "";

  async function copy() {
    track("inapp_copy", { os: os ?? "?" });
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard blocked: the link is shown below to copy by hand.
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Open in your browser to sign in"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#140a33]/80 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="max-h-[92dvh] w-full max-w-[30rem] space-y-4 overflow-y-auto rounded-[28px] bg-marigold p-6 text-violet"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-[1.5rem] font-extrabold leading-tight tracking-[-0.02em]">
          Save your picks
        </h2>
        <p className="text-sm font-medium leading-snug">
          Pick a username. Works right here, your picks stay with you.
        </p>
        <UsernameAuth />
        <p className="border-t border-violet/20 pt-3 text-sm font-medium leading-snug">
          Prefer Google? It doesn&apos;t work inside this app, so open Andaaza in {os === "ios" ? "Safari" : "Chrome"}.
        </p>
        {os === "android" ? (
          <a
            href={intent}
            onClick={() => track("inapp_open", { os: "android" })}
            className="block w-full rounded-full border-2 border-violet px-5 py-3 text-center font-display text-base font-bold"
          >
            Open in Chrome
          </a>
        ) : (
          <ol className="list-decimal space-y-1 pl-5 text-sm font-semibold">
            <li>Tap the ••• or share button at the top or bottom of this screen</li>
            <li>Choose &quot;Open in browser&quot; or &quot;Open in Safari&quot;</li>
            <li>Tap the Google sign-in button again there</li>
          </ol>
        )}
        <button
          onClick={copy}
          className="w-full rounded-full border-2 border-violet px-5 py-3 font-display text-base font-bold"
        >
          {copied ? "Link copied, paste it in your browser" : "Copy link instead"}
        </button>
        <button onClick={() => setOpen(false)} className="w-full text-sm font-bold underline underline-offset-4">
          Not now
        </button>
      </div>
    </div>
  );
}
