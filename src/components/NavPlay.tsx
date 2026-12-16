"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// "Play" goes to the homepage, so it's hidden there (it would do nothing).
export default function NavPlay() {
  if (usePathname() === "/") return null;
  return (
    <Link prefetch={false} href="/" className="hidden rounded-full px-2.5 py-1.5 text-muted hover:text-ink min-[420px]:inline">
      Play
    </Link>
  );
}
