import http from "node:http";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { seed } from "./seed.mjs";

const PORT = +(process.env.MOCK_PORT || 54321);
const db = seed();
if (process.env.MOCK_PLAN) db.plans[0].plan = process.env.MOCK_PLAN;
if (process.env.MOCK_NEW) db.profiles[0].onboarded_at = null;
const USER = db.user;
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);
const token = () => `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ sub: USER.id, role: "authenticated", aud: "authenticated", exp: now() + 3600, iat: now(), email: USER.email, aal: "aal1", amr: [{ method: "password", timestamp: now() }], session_id: "s1" })}.c2ln`;
const session = () => ({ access_token: token(), token_type: "bearer", expires_in: 3600, expires_at: now() + 3600, refresh_token: "refresh-" + randomUUID(), user: USER });

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS", "Access-Control-Expose-Headers": "Content-Range, X-Supabase-Api-Version" };
const send = (res, status, body, headers = {}) => { res.writeHead(status, { "Content-Type": "application/json", ...cors, ...headers }); res.end(body === undefined ? "" : JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { r(s ? JSON.parse(s) : {}); } catch { r({}); } }); });

function parse(v) { if (v === "null") return null; if (v === "true") return true; if (v === "false") return false; return v; }
function filterRows(rows, params) {
  let out = rows.filter((r) => r.user_id === undefined || r.user_id === USER.id);
  for (const [k, raw] of params) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
    const neg = raw.startsWith("not."), v = neg ? raw.slice(4) : raw;
    const [op, ...rest] = v.split("."); const val = rest.join(".");
    const test = (r) => {
      const x = r[k];
      switch (op) {
        case "eq": return String(x) === val;
        case "neq": return String(x) !== val;
        case "gt": return x > (isNaN(+val) ? val : +val);
        case "gte": return x >= (isNaN(+val) ? val : +val);
        case "lt": return x < (isNaN(+val) ? val : +val);
        case "is": return val === "null" ? x === null || x === undefined : x === parse(val);
        case "in": return val.replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(x));
        default: return true;
      }
    };
    out = out.filter((r) => (neg ? !test(r) : test(r)));
  }
  const order = params.get("order");
  if (order) for (const o of order.split(",").reverse()) { const [col, dir] = o.split("."); out.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === "desc" ? -1 : 1)); }
  const off = +(params.get("offset") || 0), lim = params.get("limit");
  return out.slice(off, lim ? off + +lim : undefined);
}
const pick = (rows, sel) => (!sel || sel === "*" ? rows : rows.map((r) => Object.fromEntries(sel.split(",").map((c) => c.trim()).filter(Boolean).map((c) => [c, r[c]]))));
const defaults = (table, row) => ({
  ...(table !== "plans" && table !== "profiles" && table !== "memories" ? { id: table === "messages" || table === "document_versions" ? ++db.seq : randomUUID() } : {}),
  ...(["jobs", "documents", "conversations", "messages", "document_versions", "applications", "profiles", "memories"].includes(table) ? { user_id: USER.id } : {}),
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...row,
});

const day = { start: 0, used: 0 };
const cap = () => { const p = process.env.MOCK_PLAN || db.plans[0].plan; return process.env.MOCK_CARDS ? Number(process.env.MOCK_CARDS) : p === "pro" ? null : p === "plus" ? 150 : 25; };
const allowance = () => {
  const c = cap(); if (c == null) return { plan: "pro", limit: null, left: null, resetAt: null };
  const live = day.used > 0 && Date.now() - day.start < 864e5;
  return { limit: c, left: live ? Math.max(c - day.used, 0) : c, resetAt: live ? new Date(day.start + 864e5).toISOString() : null };
};
function rpc(name, body) {
  switch (name) {
    case "use_credit": return { ok: true, plan: process.env.MOCK_PLAN || db.plans[0].plan };
    case "my_allowance": {
      const plan = process.env.MOCK_PLAN || db.plans[0].plan, week = db.job_swipes.filter((s) => Date.now() - Date.parse(s.at) < 7 * 864e5);
      return { plan, cards: allowance(), messages: plan === "free" ? { limit: 20, left: 17, resetAt: null } : null, week: { swiped: week.length + 23, saved: week.filter((s) => s.liked).length + 6 } };
    }
    case "owner_settings": return process.env.MOCK_OWNER ? { owner: true, trialOn: true, trialDays: 7, trialPlan: "pro", trialSince: "2026-11-01T15:00:00Z", twoFactor: true, accounts: 1284, setUp: 1021, onTrial: 86, paying: 143 } : { owner: false };
    case "admin_status": return { admin: "none" };
    case "owner_pending": return { admins: [], requests: [] };
    case "claim_trial": {
      if (process.env.MOCK_TRIAL !== "1" || db.plans[0]?.trial_ends_at || (db.plans[0]?.plan || "free") !== "free") return { granted: false };
      const endsAt = new Date(Date.now() + 7 * 864e5).toISOString();
      db.plans[0] = { ...(db.plans[0] || { user_id: USER.id, plan: "free" }), trial_plan: "pro", trial_ends_at: endsAt };
      return { granted: true, plan: "pro", days: 7, endsAt };
    }
    case "trial_offer": return process.env.MOCK_TRIAL === "1" && !db.plans[0]?.trial_ends_at && (db.plans[0]?.plan || "free") === "free" ? { available: true, plan: "pro", days: 7 } : { available: false };
    case "job_feed": { const seen = new Set(db.job_swipes.map((s) => s.listing_id)), a = allowance(); return { needsLocation: false, location: db.profiles[0].location, allowance: a, jobs: db.listings.filter((l) => !seen.has(l.id)).slice(0, Math.min(body.lim || 20, a.left ?? 40)) }; }
    case "swipe_job": {
      if (db.job_swipes.some((s) => s.listing_id === body.listing)) return { saved: false, jobId: null, allowance: allowance() };
      const c = cap();
      if (c != null) {
        if (!day.used || Date.now() - day.start >= 864e5) { day.start = Date.now(); day.used = 0; }
        if (day.used >= c) return { saved: false, out: true, allowance: allowance() };
        day.used++;
      }
      db.job_swipes.push({ listing_id: body.listing, liked: body.liked, at: new Date().toISOString() });
      if (!body.liked) return { saved: false, jobId: null, allowance: allowance() };
      const l = db.listings.find((x) => x.id === body.listing);
      const job = defaults("jobs", { title: l.title, company: l.company, location: l.location, url: l.applyUrl, status: "saved", notes: "Saved from Discover", posting: l.description, next_date: null, logo_url: l.logo || "", company_site: l.site || "" });
      db.jobs.push(job); return { saved: true, jobId: job.id, allowance: allowance() };
    }
    case "unswipe_job": { const n = db.job_swipes.length; db.job_swipes = db.job_swipes.filter((s) => s.listing_id !== body.listing); const undone = n !== db.job_swipes.length; if (undone && day.used) day.used--; const had = db.jobs.length; if (undone && body.job) db.jobs = db.jobs.filter((j) => j.id !== body.job); return { undone, jobRemoved: had !== db.jobs.length, allowance: allowance() }; }
    case "start_application": {
      const plan = process.env.MOCK_PLAN || db.plans[0].plan, auto = !!body.by_autopilot, old = db.applications.find((a) => a.job_id === body.job);
      if (plan === "free" || (auto && plan !== "pro")) return { ok: false, why: plan === "free" ? "plan" : "pro", plan };
      if (old && old.status !== "failed") return { ok: false, why: "exists", id: old.id, status: old.status, plan };
      if (auto && db.applications.filter((a) => a.auto && Date.now() - Date.parse(a.created_at) < 864e5).length >= 3) return { ok: false, why: "autocap", limit: 3, plan };
      const app = old || defaults("applications", { job_id: body.job, auto, resume_doc: null, letter_doc: null, answers: [], apply_email: "" });
      app.status = "preparing"; if (!old) db.applications.push(app);
      return { ok: true, id: app.id, plan };
    }
    case "delete_my_account": return { ok: true };
    case "truncate_conversation": { const n = db.messages.length; db.messages = db.messages.filter((m) => !(m.conversation_id === body.conv && m.id > body.after_id)); return n - db.messages.length; }
    case "branch_conversation": {
      const src = db.conversations.find((c) => c.id === body.src); if (!src) return null;
      const c = defaults("conversations", { title: src.title.slice(0, 50) + " (branch)", summary: src.summary || "", keywords: src.keywords || [], renamed: true }); db.conversations.unshift(c);
      for (const m of db.messages.filter((x) => x.conversation_id === body.src && x.id <= body.upto)) db.messages.push({ ...m, id: ++db.seq, conversation_id: c.id });
      return c.id;
    }
    default: return null;
  }
}

const REPLY = "Great question! Here's how to stand out for a **barista** job:\n- Mention any time you handled a rush calmly, like a school event or a busy shift\n- Show you're friendly and reliable: being on time matters a lot in food service\n- Ask what drinks are most popular so you can practice before your first day\n\nWant to practice a few interview questions?";
const HELLO = "Hey! I'm Gobby. I can help you find a job, polish your resume, or practice for an interview. What are you working on?";
const NOPE = "That one's outside what I do here, since I'm all about jobs and careers. Want me to show you jobs that use math, or how to put tutoring on your resume?";
const lastAsk = (body) => {
  const m = [...(body.messages || [])].reverse().find((x) => x.role === "user");
  const c = m?.content;
  const text = typeof c === "string" ? c : (c || []).map((b) => b.text || "").join(" ");
  return text.replace(/<attachment[\s\S]*?<\/attachment>/g, " ");
};
const OFF = /\b(homework|worksheet|quiz|solve|equation|algebra|calculus|geometry|integral|derivative|essay|poem|story|chemistry|physics|biology|trivia|capital of|who won|translate|riddle|joke)\b|\d\s*[x×*/^+-]\s*\d.*=|\bx\s*=|=\s*\?/i;
const WORK = /\b(jobs?|resume|cover letter|interview|career|internship|hire|hiring|shift|boss|manager|paycheck|wage|salary|apply|application|work)\b/i;
function answerFor(body) {
  const q = lastAsk(body).trim();
  if (/^(hi|hey|hello|yo|sup|hiya|good (morning|afternoon|evening))\b[\s!.?]*$/i.test(q)) return HELLO;
  if (OFF.test(q) && !(WORK.test(q) && !/homework|essay|solve|equation/i.test(q))) return NOPE;
  return REPLY;
}
function claude(body, res) {
  if (body.stream) {
    res.writeHead(200, { "Content-Type": "text/event-stream", ...cors });
    const words = answerFor(body).split(/(\s+)/); let i = 0;
    res.write(`event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { id: "m1" } })}\n\n`);
    const t = setInterval(() => {
      if (i >= words.length) { res.write(`data: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" } })}\n\n`); res.end(); clearInterval(t); return; }
      res.write(`data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: words.slice(i, i + 4).join("") } })}\n\n`); i += 4;
    }, +(process.env.MOCK_SLOW || 25));
    res.on("close", () => clearInterval(t));
    return;
  }
  const forced = body.tool_choice?.type === "tool" || body.tool_choice?.type === "any";
  if (forced && /(sonnet|opus)-5-5|fable|mythos/i.test(String(body.model || ""))) return send(res, 400, { type: "error", error: { type: "invalid_request_error", message: "tool_choice: type \"tool\" and \"any\" are not supported for this model." } });
  if (body.thinking && body.thinking.type !== "between_tools" && body.thinking.type !== "adaptive") return send(res, 400, { type: "error", error: { type: "invalid_request_error", message: "Unsupported thinking type." } });
  const tool = body.tools?.[0];
  if (tool?.name === "label_chat") return send(res, 200, { content: [{ type: "tool_use", name: tool.name, input: { title: "Standing out for barista jobs", summary: "Tips for standing out when applying to barista jobs, and an offer to practice interview questions.", keywords: ["barista", "interview", "coffee", "first job"] } }] });
  if (tool?.name === "write_digest") return send(res, 200, { content: [{ type: "tool_use", name: tool.name, input: { notes: "- Wants a barista job\n- Practiced interview answers" } }] });
  if (tool?.name === "suggest_steps") return send(res, 200, { content: [{ type: "tool_use", name: tool.name, input: { items: ["Ask Ms. Rivera to be a reference", "Practice the 'tell me about yourself' answer", "Apply to two weekend barista jobs"] } }] });
  if (tool?.name === "application_pack") return send(res, 200, { content: [{ type: "tool_use", name: tool.name, input: { resume: {}, letter: { greeting: "Dear Hiring Manager,", paragraphs: ["I'd love to join your team. I'm friendly, reliable and quick to learn."], closing: "Sincerely," }, answers: [{ question: "Why do you want to work here?", answer: "I like helping people, and your team looks like a great place to learn." }] } }] });
  if (tool?.name === "update_resume") return send(res, 200, { content: [{ type: "text", text: "I made your bullets start with strong verbs and added numbers where you gave them." }, { type: "tool_use", name: tool.name, input: { note: "Stronger bullets", summary: "Friendly, reliable junior with two years of customer service at school events and a family café." } }] });
  return send(res, 200, { content: [{ type: "text", text: "- Wants a part-time barista job in Austin\n- Junior at Lakeside High" }] });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`), path = url.pathname;
  if (req.method === "OPTIONS") return send(res, 204);
  if (/^\/logos\/[a-z-]+\.png$/.test(path)) {
    const png = await readFile(new URL("." + path, import.meta.url)).catch(() => null);
    if (!png) return send(res, 404, { message: "no logo" });
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "max-age=3600" }); return res.end(png);
  }
  if (path === "/v1/messages") return claude(await readBody(req), res);
  if (path === "/auth/v1/settings") return send(res, 200, { external: { email: true, google: true, azure: true } });
  if (path === "/auth/v1/authorize") {
    const back = new URL(url.searchParams.get("redirect_to") || "http://localhost:3000/auth/callback");
    back.searchParams.set("code", randomUUID());
    res.writeHead(302, { Location: back.toString(), ...cors }); return res.end();
  }
  if (path.startsWith("/auth/v1/token")) { await readBody(req); return send(res, 200, session()); }
  if (path === "/auth/v1/user") { if (req.method === "PUT") await readBody(req); return send(res, 200, USER); }
  if (path === "/auth/v1/logout") return send(res, 204);
  if (path === "/auth/v1/signup") { await readBody(req); return send(res, 200, { ...USER, identities: [{}] }); }
  if (path === "/auth/v1/recover" || path === "/auth/v1/resend") return send(res, 200, {});
  if (path.startsWith("/functions/v1/")) { await readBody(req); return send(res, 200, path.endsWith("jobs-refresh") ? { connected: true, fetched: 0 } : { connected: true, test: true, monthly: 142857, subscribers: { total: 143, plus: 81, pro: 62, other: 0 }, last30: { gross: 151200, fees: 8400, refunds: 0, net: 142800 } }); }
  const m = path.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/);
  if (!m) return send(res, 404, { message: "not found" });
  if (m[1]) { const r = rpc(m[2], await readBody(req)); return r === null ? send(res, 404, { message: `no function ${m[2]}` }) : send(res, 200, r); }
  const table = m[2], rows = db[table];
  if (!rows) return send(res, 404, { code: "42P01", message: `relation ${table} does not exist` });
  const single = (req.headers.accept || "").includes("vnd.pgrst.object");
  const prefer = req.headers.prefer || "";
  if (req.method === "GET" || req.method === "HEAD") {
    const out = pick(filterRows(rows, url.searchParams), url.searchParams.get("select"));
    const all = filterRows(rows, new URLSearchParams([...url.searchParams].filter(([k]) => !["limit", "offset"].includes(k))));
    const hdr = prefer.includes("count") ? { "Content-Range": `0-${Math.max(0, out.length - 1)}/${all.length}` } : {};
    if (req.method === "HEAD") { res.writeHead(200, { ...cors, ...hdr }); return res.end(); }
    if (single) return out.length === 1 ? send(res, 200, out[0]) : send(res, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `Results contain ${out.length} rows` });
    return send(res, 200, out, hdr);
  }
  const body = req.method === "DELETE" ? null : await readBody(req);
  let changed = [];
  if (req.method === "POST") {
    const list = (Array.isArray(body) ? body : [body]).map((r) => defaults(table, r));
    const key = url.searchParams.get("on_conflict");
    for (const r of list) {
      const i = key ? rows.findIndex((x) => x[key] === r[key]) : table === "profiles" || table === "memories" ? rows.findIndex((x) => x.user_id === r.user_id) : -1;
      if (i >= 0) { rows[i] = { ...rows[i], ...r }; changed.push(rows[i]); } else { rows.push(r); changed.push(r); }
    }
  } else if (req.method === "PATCH") {
    changed = filterRows(rows, url.searchParams); changed.forEach((r) => Object.assign(r, body));
  } else if (req.method === "DELETE") {
    changed = filterRows(rows, url.searchParams); db[table] = rows.filter((r) => !changed.includes(r));
    if (table === "conversations") db.messages = db.messages.filter((x) => !changed.some((c) => c.id === x.conversation_id));
  }
  if (!prefer.includes("return=representation") && !url.searchParams.get("select")) return send(res, 201);
  const out = pick(changed, url.searchParams.get("select"));
  return single ? send(res, 200, out[0]) : send(res, 200, out);
}).listen(PORT, () => console.log(`mock Supabase + Claude on http://localhost:${PORT}`));
