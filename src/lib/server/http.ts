import "server-only";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

const PROD = ["https://jobgoblin.org", "https://www.jobgoblin.org"];
const extra = () => (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);

export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  const self = new URL(req.url).origin;
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  return origin === self || (!!host && origin === `${proto}://${host}`) || PROD.includes(origin) || extra().includes(origin)
    || (process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
}

export async function readJson<T = Record<string, unknown>>(req: Request, max = 100_000): Promise<T | null> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > max) return null;
  const text = await req.text().catch(() => null);
  if (text === null || text.length > max) return null;
  try { const v = JSON.parse(text || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? (v as T) : null; } catch { return null; }
}

export function scrub(s: unknown): string {
  return String(s)
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "[hidden]").replace(/(sk|rk)_(live|test)_[A-Za-z0-9]+/g, "[hidden]")
    .replace(/whsec_[A-Za-z0-9]+/g, "[hidden]").replace(/sb_secret_[A-Za-z0-9_-]+/g, "[hidden]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[hidden]").replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[hidden]");
}
