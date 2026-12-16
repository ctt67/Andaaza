import Link from "next/link";
import { siteUrl } from "@/lib/env";

// Structured data search engines read: breadcrumbs and FAQs.
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function Breadcrumbs({ items }: { items: { name: string; path: string }[] }) {
  return (
    <>
      <nav className="flex flex-wrap gap-x-2 text-sm font-semibold text-muted" aria-label="Breadcrumb">
        {items.map((it, i) => (
          <span key={it.path} className="flex gap-2">
            {i > 0 && <span aria-hidden>/</span>}
            {i < items.length - 1 ? (
              <Link prefetch={false} href={it.path} className="underline underline-offset-4 hover:text-ink">
                {it.name}
              </Link>
            ) : (
              <span>{it.name}</span>
            )}
          </span>
        ))}
      </nav>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: items.map((it, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: it.name,
            item: `${siteUrl()}${it.path}`,
          })),
        }}
      />
    </>
  );
}

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.02em]">Questions fans ask</h2>
      <div className="space-y-2">
        {items.map((it) => (
          <details key={it.q} className="rounded-[18px] bg-violet-2 px-4 py-3">
            <summary className="cursor-pointer font-display text-lg font-bold">{it.q}</summary>
            <p className="pt-2 text-[0.95rem] leading-relaxed text-muted">{it.a}</p>
          </details>
        ))}
      </div>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: items.map((it) => ({
            "@type": "Question",
            name: it.q,
            acceptedAnswer: { "@type": "Answer", text: it.a },
          })),
        }}
      />
    </section>
  );
}

type Has = { winner: boolean; eviction: boolean; contestants: boolean };

export function SeasonLinks({ slug, name, current, has }: { slug: string; name: string; current?: string; has?: Has }) {
  const h = has ?? { winner: true, eviction: true, contestants: true };
  const links = [
    { href: `/${slug}`, label: `${name} predictions`, show: true },
    { href: `/${slug}/winner`, label: `Who will win ${name}?`, show: h.winner },
    { href: `/${slug}/eviction`, label: "This week's eviction", show: h.eviction },
    { href: `/${slug}/contestants`, label: `${name} contestants`, show: h.contestants },
  ].filter((l) => l.show && l.href !== current);
  return (
    <nav className="space-y-2" aria-label={`More on ${name}`}>
      <h2 className="font-display text-xl font-bold">More on {name}</h2>
      <ul className="flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link prefetch={false} href={l.href} className="inline-flex rounded-full bg-violet-2 px-3.5 py-2 text-sm font-bold hover:bg-violet-3">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Disclaimer({ name }: { name: string }) {
  return (
    <p className="text-xs leading-relaxed text-muted">
      A fan prediction game, not the official {name} vote. Official voting happens on the show&apos;s streaming app.
      Andaaza is fan made and not affiliated with the show, channel or producers.
    </p>
  );
}

export function Cta({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link prefetch={false}
      href={href}
      className="inline-flex rounded-full bg-rani px-5 py-3 font-display text-lg font-extrabold text-white hover:brightness-110"
    >
      {children}
    </Link>
  );
}
