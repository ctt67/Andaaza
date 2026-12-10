"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/client-actions";

export default function ShareButtons({
  url,
  text,
  kind,
}: {
  url: string;
  text: string;
  kind: "saboot" | "challenge" | "league" | "army";
}) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  // Tag each link with how it was shared, so visits from it show up in the admin insights.
  const tagged = (channel: string) => {
    try {
      const u = new URL(url);
      u.searchParams.set("s", channel);
      return u.toString();
    } catch {
      return url;
    }
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${text} ${tagged("wa")}`)}`;

  async function nativeShare() {
    track("share", { kind, channel: "native" });
    try {
      await navigator.share({ text, url: tagged("native") });
    } catch {
      // Share sheet closed.
    }
  }

  async function copy() {
    track("share", { kind, channel: "copy" });
    try {
      await navigator.clipboard.writeText(tagged("copy"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked.
    }
  }

  const base = "rounded-full px-5 py-2.5 text-sm font-bold";

  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track("share", { kind, channel: "whatsapp" })}
        className={`${base} bg-[#25D366] text-[#0a2e17]`}
      >
        WhatsApp
      </a>
      {canShare && (
        <button onClick={nativeShare} className={`${base} bg-ink text-violet`}>
          Share
        </button>
      )}
      <button onClick={copy} className={`${base} border border-white/25 text-ink`}>
        {copied ? "Link copied" : "Copy link"}
      </button>
    </div>
  );
}
