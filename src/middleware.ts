import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL, siteUrl } from "@/lib/env";

// Keeps the Supabase session cookie fresh on every request.
export async function middleware(request: NextRequest) {
  // Once the site has its own domain (NEXT_PUBLIC_SITE_URL), send visitors on the production
  // vercel.app address there, keeping the path. Preview deployments are left alone.
  const host = request.headers.get("host") ?? "";
  if (process.env.VERCEL_ENV === "production" && host.endsWith(".vercel.app") && !request.nextUrl.pathname.startsWith("/api/account/selftest")) {
    const site = new URL(siteUrl());
    const custom = site.hostname.includes(".") && !site.hostname.endsWith(".vercel.app");
    if (custom && site.hostname !== host) {
      const target = new URL(request.nextUrl.pathname + request.nextUrl.search, site.origin);
      return NextResponse.redirect(target, 308);
    }
  }

  let response = NextResponse.next({ request });
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return response;

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
