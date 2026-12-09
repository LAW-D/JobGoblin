// Shared security checks for the AI endpoints. Files starting with "_" are not public URLs on Vercel.

// Where requests are allowed to come from (stops other websites from using your AI through people's browsers).
const ALLOWED = ["https://jobgoblin.org", "https://www.jobgoblin.org", ...(process.env.ALLOWED_ORIGINS || "").split(",").filter(Boolean)];
export function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true; // same-site requests from some browsers have no Origin header
  return ALLOWED.includes(o) || /^https:\/\/jobgoblin[a-z0-9-]*\.vercel\.app$/.test(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
}

// Plan names the app knows. The limits themselves live in the database (supabase/usage-credit.sql),
// where they are checked and recorded in one locked step, so a student can't skip or outrun them.
export const PLANS = { free: 1, plus: 1, pro: 1 };

// Which plan a student really has right now: a paid plan, else an unexpired free trial, else free.
export function effectivePlan(row, now = Date.now()) {
  if (row && Object.hasOwn(PLANS, row.plan || "") && row.plan !== "free") return { plan: row.plan, trial: false };
  if (row && Object.hasOwn(PLANS, row.trial_plan || "") && row.trial_ends_at && Date.parse(row.trial_ends_at) > now)
    return { plan: row.trial_plan, trial: true, endsAt: row.trial_ends_at };
  return { plan: "free", trial: false };
}

// Checks the student's limits and records this request, in one step inside the database (use_credit).
// Returns null if OK, or { code, error, resetAt, plan }.
// code: "paywall" (offer paid plans), "upsell" (Plus member out of Gold: offer Pro), "limit" (nothing to buy, just wait).
// kind: "tin" | "iron" | "gold" (chat messages and AI edits), "memory", or "file" (reading an attachment).
const KINDS = ["tin", "iron", "gold", "memory", "file"];
export async function useCredit(sbUrl, sbAnon, token, kind) {
  const paused = { code: "limit", error: "Usage limits aren't set up yet, so JobGoblin is paused for safety." }; // fail closed
  if (!KINDS.includes(kind)) return paused;
  const r = await fetch(`${sbUrl}/rest/v1/rpc/use_credit`, {
    method: "POST", headers: { apikey: sbAnon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ k: kind }),
  }).catch(() => null);
  const d = r && r.ok ? await r.json().catch(() => null) : null;
  if (!d || typeof d.ok !== "boolean") return paused;
  if (d.ok) return null;
  const plan = Object.hasOwn(PLANS, d.plan) ? d.plan : "free", L = d.limit, resetAt = d.resetAt || undefined;
  switch (d.which) {
    case "memory": return { code: "limit", plan, error: "Memory limit reached" };
    case "file": return { code: "limit", plan, resetAt, error: `You've uploaded ${L} files in the last hour. Take a short break and try again.` };
    case "chat5h": return { code: "paywall", plan, resetAt, error: `You've used your ${L} free messages for now.` };
    case "gold5h": return { code: plan === "free" ? "paywall" : plan === "plus" ? "upsell" : "limit", plan, resetAt, error: `You've used your ${L} Gold messages for now. Tin and Iron are still available.` };
    case "day": return { code: plan === "free" ? "paywall" : "limit", plan, resetAt, error: plan === "free" ? `You've used today's ${L} free messages.` : "You've hit today's fair-use limit. Come back tomorrow!" };
    default: return paused;
  }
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
  if (!token) { res.status(401).json({ code: "login", error: "Please log in" }); return null; }
  const h = { apikey: sbAnon, Authorization: `Bearer ${token}` };
  const who = await fetch(`${sbUrl}/auth/v1/user`, { headers: h }).catch(() => null);
  // Supabase down or busy is not the student's fault, so don't send them to the login page for it
  if (!who || who.status === 429 || who.status >= 500) { res.status(503).json({ code: "busy", error: "JobGoblin can't check your login right now. Try again in a moment." }); return null; }
  const user = who.ok ? await who.json().catch(() => null) : null;
  // 401/403 here means the login is over (expired, or logged out on another device)
  if (!user || !user.id) { res.status(401).json({ code: "login", error: "Please log in again" }); return null; }
  return { user, token, h, sbUrl, sbAnon };
}

// One call to Claude without streaming. Returns the parsed response, or throws with a status.
// Sonnet 5.5 and Opus 5.5 answer a forced tool_choice ({type:"tool"} or "any") with a 400, so for them a forced
// tool becomes "auto" plus a line in the system prompt, and the call is retried once if no tool call comes back.
// Haiku still accepts the forced form, so it keeps it.
// quick: no up-front thinking on Sonnet 5.5 (thinking counts against max_tokens and time). effort: low, medium or high.
export async function claude(body, { quick = false, effort } = {}) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw Object.assign(new Error("ANTHROPIC_API_KEY is not set"), { status: 500, code: "no_key" });
  const m = String(body.model || "");
  const tc = body.tool_choice;
  const want = tc && (tc.type === "tool" || tc.type === "any") && !/haiku/.test(m) ? tc.name || "*" : null;
  if (want) {
    const ask = want === "*" ? "Answer by calling one of your tools." : `Answer only by calling the ${want} tool, once. Don't answer in text.`;
    body = { ...body, tool_choice: { type: "auto" }, system: Array.isArray(body.system) ? [...body.system, { type: "text", text: ask }] : [body.system, ask].filter(Boolean).join("\n\n") };
  }
  if (/sonnet|opus/.test(m) && (quick || effort)) body = { ...body, output_config: { ...body.output_config, effort: effort || "medium" } };
  if (quick && /sonnet-5-5/.test(m)) body = { ...body, thinking: { type: "between_tools" } };
  const send = async () => {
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
      throw Object.assign(new Error("The AI did not answer"), { status: r.status === 429 ? 429 : 502, code: r.status === 400 ? "ai_request" : undefined, detail: scrub(`${r.status} ${why}`).slice(0, 200) });
    }
    return r.json();
  };
  const called = (j) => (j.content || []).some((c) => c.type === "tool_use" && (want === "*" || c.name === want));
  let j = await send();
  if (want && !called(j) && j.stop_reason !== "max_tokens" && j.stop_reason !== "refusal") j = await send();
  return j;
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

// The student's most recent saved resume as plain text, so chat can work on it without the student pasting it again.
// Returns { title, text } or null. The text is the student's own content: the chat prompt treats it as material, not instructions.
export async function resumeNote(sbUrl, h) {
  const rows = await fetch(`${sbUrl}/rest/v1/documents?select=title,content,updated_at&kind=eq.resume&order=updated_at.desc&limit=1`, { headers: h })
    .then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const d = Array.isArray(rows) ? rows[0] : null;
  const c = d && d.content && typeof d.content === "object" ? d.content : null;
  if (!c) return null;
  const S = (v, n = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
  const A = (v, n = 12) => (Array.isArray(v) ? v.slice(0, n) : []);
  const dates = (e) => [S(e.start, 30), S(e.end, 30)].filter(Boolean).join(" to ");
  const head = (...parts) => parts.map((x) => S(x, 160)).filter(Boolean).join(", ");
  const out = [];
  const top = [S(c.name, 100), S(c.headline, 160), [S(c.email, 120), S(c.phone, 40), S(c.location, 100)].filter(Boolean).join(" | "), A(c.links, 4).map((x) => S(x, 200)).filter(Boolean).join(" | ")].filter(Boolean);
  if (top.length) out.push(top.join("\n"));
  if (S(c.summary, 800)) out.push("Summary\n" + S(c.summary, 800));
  const block = (label, items, line, bullets) => {
    const rows = A(items).filter((e) => e && typeof e === "object").map((e) => [line(e), ...A(bullets(e), 8).map((b) => S(b)).filter(Boolean).map((b) => "- " + b)].filter(Boolean).join("\n")).filter(Boolean);
    if (rows.length) out.push(label + "\n" + rows.join("\n"));
  };
  block("Experience", c.experience, (e) => [head(e.title, e.org, e.location), dates(e)].filter(Boolean).join(" (") + (dates(e) ? ")" : ""), (e) => e.bullets);
  block("Education", c.education, (e) => [head(e.degree, e.school, e.location), dates(e)].filter(Boolean).join(" (") + (dates(e) ? ")" : ""), (e) => e.details);
  block("Projects and activities", c.projects, (e) => [head(e.name, e.role), dates(e)].filter(Boolean).join(" (") + (dates(e) ? ")" : ""), (e) => e.bullets);
  const skills = A(c.skills, 40).map((x) => S(x, 60)).filter(Boolean);
  if (skills.length) out.push("Skills\n" + skills.join(", "));
  for (const x of A(c.extras, 6)) if (x && typeof x === "object" && S(x.label, 60)) { const items = A(x.items, 10).map((b) => S(b)).filter(Boolean); if (items.length) out.push(S(x.label, 60) + "\n" + items.map((b) => "- " + b).join("\n")); }
  const text = out.join("\n\n").slice(0, 7000);
  return text.length > 40 ? { title: S(d.title, 120) || "My resume", text } : null; // an empty starter resume isn't worth sending
}
