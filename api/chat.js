import { originOk, useCredit, scrub, parseBody } from "./_guard.js";
// JobGoblin's brain. This runs on Vercel's server, so the AI key never reaches the browser.
// Uses Claude: set ANTHROPIC_API_KEY in Vercel (Project → Settings → Environment Variables).

const SYSTEM = `You are JobGoblin, a friendly, slightly mischievous AI career assistant built for high school and college students. You help with finding jobs and internships, resumes, cover letters, interview practice, workplace questions and career planning. Be warm, encouraging and practical. Keep answers short and easy to scan: a sentence or two, then short bullet points if useful. Use plain text with "- " for bullets and **bold** sparingly. No headings, no tables. If a question has nothing to do with jobs or careers, help briefly and then steer back to career help. Students often write in slang; understand it and reply in a relaxed, friendly tone, but keep your own language clean and respectful. Never claim to be another assistant.`;

// Claude model for each intelligence level. You can override them in Vercel with CLAUDE_LOW, CLAUDE_MEDIUM, CLAUDE_HIGH.
const MODELS = {
  tin: process.env.CLAUDE_LOW || "claude-haiku-5-5",
  iron: process.env.CLAUDE_MEDIUM || "claude-sonnet-5-5",
  gold: process.env.CLAUDE_HIGH || "claude-opus-5-5",
};

// Opens a streaming answer from Claude.
function open(model, messages, key, sys) {
  return fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 4096, system: sys, messages, stream: true }),
  });
}

// Tries the level's model; if Claude is busy or that model fails, tries once more, then falls back to Haiku.
async function connect(tier, messages, key, sys) {
  const tries = [MODELS[tier], ...(tier !== "tin" ? [MODELS.tin] : [])];
  let last = 502;
  const log = [];
  for (const m of tries) {
    const go = () => open(m, messages, key, sys).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    let r = await go();
    // 529 = Claude is overloaded for a moment, 500/503 = brief server hiccup: wait a second and try once more.
    if ([500, 503, 529].includes(r.status)) { await new Promise((z) => setTimeout(z, 1200)); r = await go(); }
    if (r.ok && r.body) return { r, model: m, log };
    last = r.status || 502;
    const raw = await r.text().catch(() => "");
    let why = raw;
    try { why = JSON.parse(raw).error?.message || raw; } catch {}
    log.push(`${m}: ${r.status} ${why.replace(/\s+/g, " ").slice(0, 120)}`);
    if (last === 401 || last === 403) break; // bad key: no point trying another model
  }
  console.error("JobGoblin AI failed:", scrub(log.join(" | ")));
  return { status: last, log };
}

export default async function handler(req, res) {
  const key = process.env.ANTHROPIC_API_KEY;

  // The page calls GET once on load to see whether the AI is set up.
  if (req.method === "GET") return res.status(200).json({ ready: !!key });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  if (!originOk(req)) return res.status(403).json({ error: "Not allowed" });
  if (!key) return res.status(500).json({ code: "no_key", error: "ANTHROPIC_API_KEY is not set" });

  // Only logged-in students can use the AI. If accounts aren't configured, the AI stays off (fail closed).
  const sbUrl = process.env.SUPABASE_URL, sbAnon = process.env.SUPABASE_ANON_KEY;
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!sbUrl || !sbAnon) return res.status(503).json({ error: "Accounts are not set up" });
  const who = token
    ? await fetch(`${sbUrl}/auth/v1/user`, { headers: { apikey: sbAnon, Authorization: `Bearer ${token}` } }).catch(() => null)
    : null;
  if (!who || !who.ok) return res.status(401).json({ code: "login", error: "Please log in" });

  const body = parseBody(req);
  if (!body) return res.status(400).json({ error: "Bad request" });
  const msgs = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  const messages = msgs
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content.slice(0, 4000) }));
  while (messages.length && messages[0].role !== "user") messages.shift(); // Claude needs the first message to be the student's
  if (!messages.length || messages[messages.length - 1].role !== "user")
    return res.status(400).json({ error: "Send at least one user message" });

  const tier = MODELS[body.tier] ? body.tier : "iron";

  // Per-student limits so nobody can burn through your API credits.
  const limited = await useCredit(sbUrl, sbAnon, token, tier);
  if (limited) return res.status(429).json(limited);

  // Add what JobGoblin remembers about this student from earlier chats.
  let sys = SYSTEM;
  {
    const mem = await fetch(`${sbUrl}/rest/v1/memories?select=notes`, { headers: { apikey: sbAnon, Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const notes = (mem[0]?.notes || "").trim();
    if (notes) sys += `\n\nWhat you remember about this student from earlier chats (use it naturally when it helps; don't list it back unless asked):\n${notes}`;
  }
  const { r, status, model, log } = await connect(tier, messages, key, sys);
  if (!r) {
    const detail = scrub(log.join(" | "));
    if (status === 429) return res.status(429).json({ code: "rate_limited", error: "Too many requests", detail });
    return res.status(502).json({ error: "The AI did not answer", detail });
  }

  // Send the answer to the browser word by word as the AI writes it.
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = "", sent = 0, finish = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        try {
          const j = JSON.parse(line.slice(5));
          const t = j.type === "content_block_delta" && j.delta?.type === "text_delta" ? j.delta.text : "";
          if (j.type === "message_delta") finish = j.delta?.stop_reason || finish;
          if (j.type === "error") finish = j.error?.message || "error";
          if (t) { res.write(t); sent += t.length; }
        } catch {}
      }
    }
  } catch (e) { finish = finish || "stream error " + e; }
  if (!sent) {
    console.error("JobGoblin empty answer from", model, finish);
    res.write(scrub(`\u0000${model} sent no text (${finish || "no reason given"})`));
  }
  res.end();
}
