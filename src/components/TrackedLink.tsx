"use client";

import Link from "next/link";
import type React from "react";
import { track } from "@/lib/client-actions";

// A Link that logs an app event on tap, for server-rendered pages.
export default function TrackedLink({
  href,
  name,
  props,
  className,
  style,
  external,
  children,
}: {
  href: string;
  name: string;
  props?: Record<string, string>;
  className?: string;
  style?: React.CSSProperties;
  external?: boolean;
  children: React.ReactNode;
}) {
  const onClick = () => track(name, props ?? {});
  if (external)
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={className} style={style}>
        {children}
      </a>
    );
  return (
    <Link prefetch={false} href={href} onClick={onClick} className={className} style={style}>
      {children}
    </Link>
  );
}
