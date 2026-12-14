"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { captureRef, firstSource, NOTRACK_KEY, reloginWithGoogle, track, visitSource } from "@/lib/client-actions";

// Records a page view on every route change, and "signin_done" when Google sends someone back.
export default function Tracker() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    // Opening the admin, or any page with ?notrack=1, marks this browser as ours; ?notrack=0 undoes it.
    try {
      const flag = new URLSearchParams(window.location.search).get("notrack");
      if (pathname?.startsWith("/admin") || flag === "1") localStorage.setItem(NOTRACK_KEY, "1");
      if (flag === "0") localStorage.removeItem(NOTRACK_KEY);
    } catch {
      // Storage blocked.
    }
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
    try {
      captureRef();
    } catch {
      // Storage blocked.
    }
    track("page_view", {
      path: pathname.slice(0, 120),
      via: isFirst ? visitSource() : "inside",
      new: isNew,
      mobile: window.matchMedia("(max-width: 767px)").matches,
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get("relogin") === "1") {
      void reloginWithGoogle();
      return;
    }
    if (params.get("signed_in") === "1") {
      track("signin_done", { path: pathname.slice(0, 120), method: params.get("method") ?? "google" });
      params.delete("signed_in");
      params.delete("method");
      const q = params.toString();
      window.history.replaceState(null, "", `${pathname}${q ? `?${q}` : ""}${window.location.hash}`);
    }
  }, [pathname]);

  return null;
}
