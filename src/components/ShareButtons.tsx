"use client";

import { useEffect, useState } from "react";

export default function ShareButtons({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;

  async function nativeShare() {
    try {
      await navigator.share({ text, url });
    } catch {
      // Share sheet closed.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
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
