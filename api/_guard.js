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
export const PLANS = {
  free: { chat5h: n("FREE_5H", 25), gold5h: n("FREE_GOLD_5H", 5), day: n("FREE_DAY", 60) },
  plus: { chat5h: Infinity, gold5h: n("PLUS_GOLD_5H", 20), day: n("PAID_DAY", 1000) }, // unlimited Tin & Iron
  pro: { chat5h: Infinity, gold5h: n("PRO_GOLD_5H", 60), day: n("PAID_DAY", 1000) },   // unlimited Tin & Iron
};
const MEMORY_HOUR = n("LIMIT_MEMORY_HOUR", 40);
const FILE_HOUR = n("LIMIT_FILES_HOUR", 20); // attachments and uploaded resumes the AI reads
const FIVE_H = 5 * 36e5;
const oldest = (rows) => Math.min(...rows.map((x) => Date.parse(x.created_at)));

// Which plan a student really has right now: a paid plan, else an unexpired free trial, else free.
export function effectivePlan(row, now = Date.now()) {
  if (row && PLANS[row.plan] && row.plan !== "free") return { plan: row.plan, trial: false };
  if (row && PLANS[row.trial_plan] && row.trial_ends_at && Date.parse(row.trial_ends_at) > now)
    return { plan: row.trial_plan, trial: true, endsAt: row.trial_ends_at };
  return { plan: "free", trial: false };
}

// Checks the student's limits, then records this request.
// Returns null if OK, or { code, error, resetAt, plan }.
// code: "paywall" (offer paid plans), "upsell" (Plus member out of Gold: offer Pro), "limit" (nothing to buy, just wait).
// kind: "tin" | "iron" | "gold" (chat messages and AI edits), "memory", or "file" (reading an attachment).
export async function useCredit(sbUrl, sbAnon, token, kind) {
  const h = { apikey: sbAnon, Authorization: `Bearer ${token}` };
  const paused = { code: "limit", error: "Usage limits aren't set up yet, so JobGoblin is paused for safety." }; // fail closed
  const since = new Date(Date.now() - 864e5).toISOString();
  const [r, p] = await Promise.all([
    fetch(`${sbUrl}/rest/v1/ai_usage?select=kind,created_at&created_at=gte.${since}&order=created_at.desc&limit=2000`, { headers: h }).catch(() => null),
    fetch(`${sbUrl}/rest/v1/plans?select=*`, { headers: h }).catch(() => null),
  ]);
  if (!r || !r.ok || !p || !p.ok) return paused;
  const rows = await r.json();
  const { plan } = effectivePlan((await p.json())[0]);
  const L = PLANS[plan];
  const now = Date.now();

  if (kind === "memory") {
    if (rows.filter((x) => x.kind === "memory" && Date.parse(x.created_at) > now - 36e5).length >= MEMORY_HOUR) return { code: "limit", plan, error: "Memory limit reached" };
  } else if (kind === "file") {
    const files = rows.filter((x) => x.kind === "file" && Date.parse(x.created_at) > now - 36e5);
    if (files.length >= FILE_HOUR)
      return { code: "limit", plan, resetAt: new Date(oldest(files) + 36e5).toISOString(), error: `You've uploaded ${FILE_HOUR} files in the last hour. Take a short break and try again.` };
  } else {
    const chat = rows.filter((x) => x.kind !== "memory" && x.kind !== "file");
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

// Reads the JSON body, refusing anything bigger than max characters.
export function parseBody(req, max = 100000) {
  if (typeof req.body === "string") { if (req.body.length > max) return null; try { return JSON.parse(req.body || "{}"); } catch { return null; } }
  const b = req.body || {};
  try { if (JSON.stringify(b).length > max) return null; } catch { return null; }
  return b;
}

// Checks the request comes from JobGoblin and from a logged-in student.
// Returns { user, token, h, sbUrl, sbAnon }, or sends the error itself and returns null.
export async function student(req, res) {
  if (req.method !== "POST" && req.method !== "GET") { res.status(405).json({ error: "Use POST" }); return null; }
  if (!originOk(req)) { res.status(403).json({ error: "Not allowed" }); return null; }
  const sbUrl = process.env.SUPABASE_URL, sbAnon = process.env.SUPABASE_ANON_KEY;
  if (!sbUrl || !sbAnon) { res.status(503).json({ error: "Accounts are not set up" }); return null; }
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const h = { apikey: sbAnon, Authorization: `Bearer ${token}` };
  const who = token ? await fetch(`${sbUrl}/auth/v1/user`, { headers: h }).catch(() => null) : null;
  const user = who && who.ok ? await who.json().catch(() => null) : null;
  if (!user || !user.id) { res.status(401).json({ code: "login", error: "Please log in" }); return null; }
  return { user, token, h, sbUrl, sbAnon };
}

// Database access with the secret key, for the few things students must never be able to change themselves.
export async function adminDb(path, { method = "GET", body, prefer = "return=representation", headers = {} } = {}) {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || !process.env.SUPABASE_URL) throw Object.assign(new Error("SUPABASE_SECRET_KEY is not set in Vercel"), { status: 503 });
  const h = { apikey: key, "Content-Type": "application/json", Prefer: prefer, ...headers };
  if (!key.startsWith("sb_secret_")) h.Authorization = `Bearer ${key}`; // older service_role keys also need this header
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`database ${r.status}: ${scrub(text).slice(0, 200)}`), { status: 500 });
  return { data: text ? JSON.parse(text) : null, range: r.headers.get("content-range") };
}

// Site owners: emails listed in OWNER_EMAILS in Vercel (comma-separated), and only once that email is confirmed.
export function isOwner(user) {
  const list = (process.env.OWNER_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  return !!(user && user.email && user.email_confirmed_at && list.includes(user.email.toLowerCase()));
}

// One call to Claude without streaming. Returns the parsed response, or throws with a status.
export async function claude(body) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw Object.assign(new Error("ANTHROPIC_API_KEY is not set"), { status: 500, code: "no_key" });
  let r;
  for (let i = 0; i < 2; i++) {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    if (![500, 503, 529].includes(r.status)) break; // busy for a moment: wait and try once more
    await new Promise((z) => setTimeout(z, 1200));
  }
  if (!r.ok) {
    const raw = await r.text().catch(() => "");
    let why = raw; try { why = JSON.parse(raw).error?.message || raw; } catch {}
    console.error("JobGoblin AI failed:", body.model, r.status, scrub(why).slice(0, 200));
    throw Object.assign(new Error("The AI did not answer"), { status: r.status === 429 ? 429 : 502, detail: scrub(`${r.status} ${why}`).slice(0, 200) });
  }
  return r.json();
}

export const MODELS = {
  tin: process.env.CLAUDE_LOW || "claude-haiku-5-5",
  iron: process.env.CLAUDE_MEDIUM || "claude-sonnet-5-5",
  gold: process.env.CLAUDE_HIGH || "claude-opus-5-5",
};

// The student's setup answers as a few plain lines, for the AI's background.
export async function profileNote(sbUrl, h) {
  const rows = await fetch(`${sbUrl}/rest/v1/profiles?select=stage,looking_for,interests,careers,goals,skills`, { headers: h })
    .then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const p = rows[0];
  if (!p) return "";
  const STAGE = { high_school: "in high school", college: "in college", graduated: "graduated", other: "not in school" };
  const list = (a) => (Array.isArray(a) ? a.filter(Boolean).slice(0, 20).join(", ").slice(0, 400) : "");
  return [
    p.stage && `School: ${STAGE[p.stage] || p.stage}`,
    list(p.looking_for) && `Looking for: ${list(p.looking_for)}`,
    list(p.interests) && `Interests: ${list(p.interests)}`,
    list(p.careers) && `Careers they're considering: ${list(p.careers)}`,
    list(p.goals) && `What matters to them right now: ${list(p.goals)}`,
    list(p.skills) && `Skills: ${list(p.skills)}`,
  ].filter(Boolean).join("\n");
}
