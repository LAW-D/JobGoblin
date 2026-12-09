import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/server/http";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const everywhere = new URL(req.url).searchParams.get("scope") === "global";
  const sb = await serverClient();
  if (sb) await sb.auth.signOut({ scope: everywhere ? "global" : "local" }).catch(() => {});
  return NextResponse.json({ ok: true });
}
