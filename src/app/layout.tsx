import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { siteUrl } from "@/lib/env";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${BRAND.name}: ${BRAND.tagline}`, template: `%s | ${BRAND.name}` },
  description: BRAND.description,
};

export const viewport: Viewport = { themeColor: "#0b0b12" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-4">
          <nav className="flex items-center justify-between py-4">
            <Link href="/" className="text-2xl font-black tracking-tight">
              {BRAND.name}
              <span className="text-[var(--accent)]">.</span>
            </Link>
            <div className="flex gap-4 text-sm font-semibold text-white/80">
              <Link href="/">Play</Link>
              <Link href="/leaderboard">Leaderboard</Link>
            </div>
          </nav>
          <main className="flex-1 pb-10">{children}</main>
          <footer className="space-y-2 border-t border-white/10 py-6 text-xs text-white/50">
            <p>{BRAND.disclaimer}</p>
            <p className="flex gap-4">
              <Link href="/terms">Terms</Link>
              <Link href="/privacy">Privacy</Link>
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}
