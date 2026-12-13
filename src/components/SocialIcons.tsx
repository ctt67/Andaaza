"use client";

import { BRAND } from "@/lib/brand";
import { track } from "@/lib/client-actions";

// Small WhatsApp channel and Instagram buttons for the top bar. Instagram shows once a handle is set in BRAND.
export default function SocialIcons() {
  return (
    <span className="flex items-center gap-1.5">
      <a
        href={BRAND.whatsappChannel}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Andaaza on WhatsApp: get every result"
        title="Results on WhatsApp"
        onClick={() => track("wa_channel", { from: "header" })}
        className="grid h-8 w-8 place-items-center rounded-full bg-[#25D366] text-[#0b2e17] transition-transform active:scale-90"
      >
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.2-.1-1-.4-2-1.2-.7-.6-1.2-1.4-1.3-1.6-.1-.2 0-.4.1-.5l.4-.4.3-.4v-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2 0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z" />
        </svg>
      </a>
      {BRAND.instagram && (
        <a
          href={`https://instagram.com/${BRAND.instagram}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Andaaza on Instagram, @${BRAND.instagram}`}
          title={`@${BRAND.instagram}`}
          onClick={() => track("ig_follow", { from: "header" })}
          className="grid h-8 w-8 place-items-center rounded-full bg-[linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)] text-white transition-transform active:scale-90"
        >
          <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
            <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none" />
          </svg>
        </a>
      )}
    </span>
  );
}
