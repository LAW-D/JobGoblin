import { cleanDomain, isSourceLogo } from "@/lib/company";
import { MIME, sniff } from "@/lib/server/image";
import { serverClient } from "@/lib/supabase/server";

const MAX_BYTES = 200_000;
const FAVICON_HOSTS = /^(www\.google\.com|t[0-3]\.gstatic\.com)$/;
type Logo = { body: Uint8Array<ArrayBuffer>; type: string };
const cache = new Map<string, { v: Logo | null; at: number }>();
const remember = (k: string, v: Logo | null) => {
  if (cache.size >= 500) cache.delete(cache.keys().next().value!);
  cache.set(k, { v, at: Date.now() });
};

const miss = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, max-age=86400" } });
const image = (v: Logo) => new Response(v.body, {
  headers: {
    "Content-Type": v.type,
    "Cache-Control": "private, max-age=604800, immutable",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  },
});

async function grab(url: string, allowed: (u: URL) => boolean, hops = 0): Promise<Uint8Array<ArrayBuffer> | null> {
  const r = await fetch(url, { redirect: "manual", headers: { Accept: "image/webp,image/png,image/*;q=0.8" }, signal: AbortSignal.timeout(6000), cache: "no-store" }).catch(() => null);
  if (!r) return null;
  if (r.status >= 300 && r.status < 400) {
    const to = r.headers.get("location");
    if (!to || hops >= 3) return null;
    const next = new URL(to, url);
    return allowed(next) ? grab(next.href, allowed, hops + 1) : null;
  }
  if (!r.ok || !r.body || Number(r.headers.get("content-length") || 0) > MAX_BYTES) return null;
  const reader = r.body.getReader(), parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function GET(req: Request) {
  const sb = await serverClient();
  const { data } = sb ? await sb.auth.getClaims() : { data: null };
  if (!data?.claims?.sub) return new Response(null, { status: 401 });

  const q = new URL(req.url).searchParams;
  const u = q.get("u"), d = cleanDomain(q.get("d"));
  let key: string, src: string, allowed: (x: URL) => boolean, minSize: number;
  if (u && isSourceLogo(u)) { key = "u:" + u; src = u; allowed = (x) => isSourceLogo(x.href); minSize = 24; }
  else if (d && !u) {
    key = "d:" + d; src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(d)}&sz=128`;
    allowed = (x) => x.protocol === "https:" && FAVICON_HOSTS.test(x.hostname);
    minSize = 64;
  } else return new Response(null, { status: 400 });

  const hit = cache.get(key);
  if (hit && (hit.v || Date.now() - hit.at < 3600_000)) return hit.v ? image(hit.v) : miss();
  const body = await grab(src, allowed);
  const info = body && sniff(body);
  const ok = body && info && info.width >= minSize && info.height >= minSize && info.width <= 4096 && info.height <= 4096;
  const v: Logo | null = ok ? { body: body!, type: MIME[info!.kind] } : null;
  remember(key, v);
  return v ? image(v) : miss();
}
