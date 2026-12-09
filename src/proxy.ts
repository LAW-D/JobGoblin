import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL, accountsEnabled } from "@/lib/supabase/env";

function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  const supabase = SUPABASE_URL ? new URL(SUPABASE_URL) : null;
  const connect = ["'self'", ...(supabase ? [supabase.origin, `wss://${supabase.host}`] : [])];
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID ? " https://cdn.brandfetch.io" : ""}`,
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev || SUPABASE_URL.startsWith("http:") ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const PROTECTED = /^\/(app|invite)(\/|$)/;

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const forward = () => {
    const headers = new Headers(request.headers);
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", csp);
    return NextResponse.next({ request: { headers } });
  };
  let response = forward();
  const path = request.nextUrl.pathname;

  if (accountsEnabled() && (PROTECTED.test(path) || path === "/login")) {
    const sb = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = forward();
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await sb.auth.getClaims();
    const signedIn = Boolean(data?.claims?.sub);
    const redirect = (to: URL) => {
      const r = NextResponse.redirect(to);
      response.cookies.getAll().forEach((c) => r.cookies.set(c));
      r.headers.set("Content-Security-Policy", csp);
      return r;
    };
    if (!signedIn && PROTECTED.test(path)) {
      const to = new URL("/login", request.url);
      to.searchParams.set("next", path + request.nextUrl.search);
      return redirect(to);
    }
    if (signedIn && path === "/login" && !request.nextUrl.searchParams.has("mode")) {
      const next = request.nextUrl.searchParams.get("next");
      return redirect(new URL(next && next.startsWith("/") && !next.startsWith("//") ? next : "/app", request.url));
    }
  }
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|auth|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|brand/|fonts/|robots.txt|sitemap.xml|manifest.webmanifest).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }],
    },
  ],
};
