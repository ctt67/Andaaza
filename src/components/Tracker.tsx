"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { firstSource, track, visitSource } from "@/lib/client-actions";

// Records a page view on every route change, and "signin_done" when Google sends someone back.
export default function Tracker() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || last.current === pathname) return;
    const isFirst = last.current === null;
    last.current = pathname;

    let isNew = false;
    try {
      isNew = !localStorage.getItem("andaaza_src");
    } catch {
      // Storage blocked.
    }
    firstSource();
    track("page_view", {
      path: pathname.slice(0, 120),
      via: isFirst ? visitSource() : "inside",
      new: isNew,
      mobile: window.matchMedia("(max-width: 767px)").matches,
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get("signed_in") === "1") {
      track("signin_done", { path: pathname.slice(0, 120) });
      params.delete("signed_in");
      const q = params.toString();
      window.history.replaceState(null, "", `${pathname}${q ? `?${q}` : ""}${window.location.hash}`);
    }
  }, [pathname]);

  return null;
}
