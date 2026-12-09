import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const err = url.searchParams.get("error_code") || url.searchParams.get("error");
  if (err) return NextResponse.redirect(new URL(/otp|expired|link/i.test(err) ? "/login?mode=expired" : "/login?notice=provider", url.origin));
  const sb = await serverClient();
  if (sb && code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL(`/login?mode=expired`, url.origin));
}
