import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import Link from "next/link";
import NavPlay from "@/components/NavPlay";
import SocialIcons from "@/components/SocialIcons";
import { SHOW_FACTS } from "@/lib/show-facts";
import InAppSheet from "@/components/InAppSheet";
import Tracker from "@/components/Tracker";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { siteUrl } from "@/lib/env";

const bricolage = localFont({
  src: "../fonts/bricolage.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
});

const figtree = localFont({
  src: "../fonts/figtree.woff2",
  variable: "--font-figtree",
  weight: "300 900",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${BRAND.name}: ${BRAND.tagline}`, template: `%s | ${BRAND.name}` },
  description: BRAND.description,
  // Google Search Console: paste the content value of their HTML tag into GOOGLE_SITE_VERIFICATION in Vercel.
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
};

export const viewport: Viewport = { themeColor: "#241552" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${figtree.variable}`}>
      <body className="min-h-dvh antialiased">
        {/* Tells Google the site name to show above results, instead of the bare domain. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "Andaaza",
              alternateName: ["andaaza.in", "Andaaza Bigg Boss predictions"],
              url: `${siteUrl()}/`,
            }),
          }}
        />
        <div className="mx-auto flex min-h-dvh max-w-[34rem] flex-col px-5">
          <nav className="flex items-center justify-between pb-2 pt-5">
            <Link
              href="/"
              className="font-display text-[1.65rem] font-extrabold leading-none tracking-[-0.03em]"
            >
              Andaaza<span className="text-marigold">.</span>
            </Link>
            <div className="-mr-1 flex items-center text-sm font-semibold">
              <NavPlay />
              <Link
                href="/leaderboard"
                className="rounded-full px-2.5 py-1.5 text-muted hover:text-ink"
              >
                Leaderboard
              </Link>
              <Link href="/me" className="rounded-full px-2.5 py-1.5 text-muted hover:text-ink">
                Me
              </Link>
              <span className="ml-1">
                <SocialIcons />
              </span>
            </div>
          </nav>
          <main className="flex-1 pb-12 pt-4">{children}</main>
          <footer className="space-y-3 border-t border-white/10 py-7 text-xs leading-relaxed text-muted">
            <nav aria-label="Shows" className="flex flex-wrap gap-x-4 gap-y-1 font-semibold">
              {SHOW_FACTS.filter((f) => f.live).map((f) => (
                <Link key={f.slug} href={`/${f.slug}`} className="hover:text-ink">
                  {f.name} predictions
                </Link>
              ))}
            </nav>
            <a
              href={BRAND.whatsappChannel}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2 text-sm font-bold text-[#0b2e17]"
            >
              Get results on WhatsApp
            </a>
            <p className="font-display text-base font-extrabold text-ink">Free to play. No money, no betting.</p>
            <p className="text-[13px] text-ink/90">
              Brand deals, sponsorships, show requests ya kuch bhi:{" "}
              <a href={`mailto:${BRAND.email}`} className="font-bold text-marigold underline underline-offset-4">
                {BRAND.email}
              </a>
            </p>
            <p className="max-w-[46ch]">{BRAND.disclaimer}</p>
            <p className="flex gap-5 font-semibold">
              <Link href="/how-to-play" className="hover:text-ink">
                How to play
              </Link>
              <Link href="/terms" className="hover:text-ink">
                Terms
              </Link>
              <Link href="/privacy" className="hover:text-ink">
                Privacy
              </Link>
            </p>
          </footer>
        </div>
        <Tracker />
        <InAppSheet />
        <Analytics />
      </body>
    </html>
  );
}
