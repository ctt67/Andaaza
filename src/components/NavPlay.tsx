"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// "Play" goes to the homepage, so it's hidden there (it would do nothing).
export default function NavPlay() {
  if (usePathname() === "/") return null;
  return (
    <Link href="/" className="rounded-full px-3 py-1.5 text-muted hover:text-ink">
      Play
    </Link>
  );
}
