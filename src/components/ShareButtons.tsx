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
      // User closed the share sheet.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked; nothing to do.
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full bg-[#25D366] px-4 py-2 text-sm font-semibold text-black"
      >
        WhatsApp
      </a>
      {canShare && (
        <button
          onClick={nativeShare}
          className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black"
        >
          Share
        </button>
      )}
      <button
        onClick={copy}
        className="rounded-full border border-white/30 px-4 py-2 text-sm font-semibold"
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
