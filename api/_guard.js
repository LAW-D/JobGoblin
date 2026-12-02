// Shared security checks for the AI endpoints. Files starting with "_" are not public URLs on Vercel.

// Where requests are allowed to come from (stops other websites from using your AI through people's browsers).
const ALLOWED = ["https://jobgoblin.org", "https://www.jobgoblin.org", ...(process.env.ALLOWED_ORIGINS || "").split(",").filter(Boolean)];
export function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true; // same-site requests from some browsers have no Origin header
  return ALLOWED.includes(o) || /^https:\/\/jobgoblin[a-z0-9-]*\.vercel\.app$/.test(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
}

// Limits per rolling 5-hour window (like Claude's own limits), plus a daily fair-use cap.
// All checks happen here on the server, so nothing a student changes in their browser can skip them.
// Change any number in Vercel, e.g. FREE_5H=30 or PRO_GOLD_5H=80.
const n = (k, d) => (process.env[k] ? +process.env[k] : d);
const PLANS = {
  free: { chat5h: n("FREE_5H", 25), gold5h: n("FREE_GOLD_5H", 5), day: n("FREE_DAY", 60) },
  plus: { chat5h: Infinity, gold5h: n("PLUS_GOLD_5H", 20), day: n("PAID_DAY", 1000) }, // unlimited Tin & Iron
  pro: { chat5h: Infinity, gold5h: n("PRO_GOLD_5H", 60), day: n("PAID_DAY", 1000) },   // unlimited Tin & Iron
};
const MEMORY_HOUR = n("LIMIT_MEMORY_HOUR", 40);
const FIVE_H = 5 * 36e5;
const oldest = (rows) => Math.min(...rows.map((x) => Date.parse(x.created_at)));

// Checks the student's limits, then records this request.
// Returns null if OK, or { code, error, resetAt, plan }.
// code: "paywall" (offer paid plans), "upsell" (Plus member out of Gold: offer Pro), "limit" (nothing to buy, just wait).
export async function useCredit(sbUrl, sbAnon, token, kind) {
  const h = { apikey: sbAnon, Authorization: `Bearer ${token}` };
  const paused = { code: "limit", error: "Usage limits aren't set up yet, so JobGoblin is paused for safety." }; // fail closed
  const since = new Date(Date.now() - 864e5).toISOString();
  const [r, p] = await Promise.all([
    fetch(`${sbUrl}/rest/v1/ai_usage?select=kind,created_at&created_at=gte.${since}&order=created_at.desc&limit=2000`, { headers: h }).catch(() => null),
    fetch(`${sbUrl}/rest/v1/plans?select=plan`, { headers: h }).catch(() => null),
  ]);
  if (!r || !r.ok || !p || !p.ok) return paused;
  const rows = await r.json();
  const planName = (await p.json())[0]?.plan;
  const plan = PLANS[planName] ? planName : "free";
  const L = PLANS[plan];
  const now = Date.now();

  if (kind === "memory") {
    if (rows.filter((x) => x.kind === "memory" && Date.parse(x.created_at) > now - 36e5).length >= MEMORY_HOUR) return { code: "limit", plan, error: "Memory limit reached" };
  } else {
    const chat = rows.filter((x) => x.kind !== "memory");
    const in5h = chat.filter((x) => Date.parse(x.created_at) > now - FIVE_H);
    const gold5h = in5h.filter((x) => x.kind === "gold");
    const reset = (list) => new Date(oldest(list) + FIVE_H).toISOString();
    if (in5h.length >= L.chat5h)
      return { code: "paywall", plan, resetAt: reset(in5h), error: `You've used your ${L.chat5h} free messages for now.` };
    if (kind === "gold" && gold5h.length >= L.gold5h) {
      const msg = `You've used your ${L.gold5h} Gold messages for now. Tin and Iron are still available.`;
      return { code: plan === "free" ? "paywall" : plan === "plus" ? "upsell" : "limit", plan, resetAt: reset(gold5h), error: msg };
    }
    if (chat.length >= L.day)
      return { code: plan === "free" ? "paywall" : "limit", plan, resetAt: new Date(oldest(chat) + 864e5).toISOString(),
        error: plan === "free" ? `You've used today's ${L.day} free messages.` : "You've hit today's fair-use limit. Come back tomorrow!" };
  }
  const w = await fetch(`${sbUrl}/rest/v1/ai_usage`, {
    method: "POST", headers: { ...h, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ kind }),
  }).catch(() => null);
  if (!w || !w.ok) return paused;
  return null;
}

// Never let anything that looks like a secret key reach the browser, even inside an error message.
export function scrub(s) {
  return String(s).replace(/sk-ant-[A-Za-z0-9_-]+/g, "[hidden]").replace(/(sk|rk)_(live|test)_[A-Za-z0-9]+/g, "[hidden]").replace(/whsec_[A-Za-z0-9]+/g, "[hidden]").replace(/sb_secret_[A-Za-z0-9_-]+/g, "[hidden]").replace(/AIza[0-9A-Za-z_-]{20,}/g, "[hidden]").replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[hidden]");
}

export function parseBody(req) {
  if (typeof req.body === "string") { if (req.body.length > 100000) return null; try { return JSON.parse(req.body || "{}"); } catch { return null; } }
  return req.body || {};
}
