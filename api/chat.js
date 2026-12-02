// JobGoblin's brain. This runs on Vercel's server, so the AI key never reaches the browser.
// Set GEMINI_API_KEY in Vercel: Project → Settings → Environment Variables.
// Get a free key at https://aistudio.google.com/apikey

const SYSTEM = `You are JobGoblin, a friendly, slightly mischievous AI career assistant built for high school and college students. You help with finding jobs and internships, resumes, cover letters, interview practice, workplace questions and career planning. Be warm, encouraging and practical. Keep answers short and easy to scan: a sentence or two, then short bullet points if useful. Use plain text with "- " for bullets and **bold** sparingly. No headings, no tables. If a question has nothing to do with jobs or careers, help briefly and then steer back to career help. Students often write in slang; understand it and reply in a relaxed, friendly tone, but keep your own language clean and respectful. Never claim to be another assistant.`;

// Low / Medium / High intelligence tiers (Google's Gemini 4 family).
// Override any of these in Vercel (MODEL_LOW, MODEL_MEDIUM, MODEL_HIGH) if Google renames its models.
const MODELS = {
  tin: process.env.MODEL_LOW || "gemini-4-hydrogen",
  iron: process.env.MODEL_MEDIUM || "gemini-4-hydrogen",
  gold: process.env.MODEL_HIGH || "gemini-4-neon",
};
// How hard each tier thinks before answering. Less thinking = faster replies.
const THINK = { tin: "low", iron: "medium", gold: null };
// Used when a tier's model is unavailable (for example Neon on a free API key).
const FALLBACKS = [process.env.MODEL_FALLBACK || "gemini-4-hydrogen", "gemini-flash-latest", "gemini-flash-lite-latest"];

// Opens a streaming answer from Gemini.
async function open(model, contents, key, level, sys = SYSTEM) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
  const cfg = { maxOutputTokens: 8192 };
  if (level) cfg.thinkingConfig = { thinkingLevel: level };
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents, generationConfig: cfg }),
  });
}

// Claude models for each tier (used first when ANTHROPIC_API_KEY is set in Vercel).
const CLAUDE = {
  tin: process.env.CLAUDE_LOW || "claude-haiku-5-5",
  iron: process.env.CLAUDE_MEDIUM || "claude-sonnet-5-5",
  gold: process.env.CLAUDE_HIGH || "claude-opus-5-5",
};

// Opens a streaming answer from Claude. Same message history, Claude's format.
async function openClaude(model, contents, key, sys = SYSTEM) {
  const messages = contents.map((c) => ({ role: c.role === "model" ? "assistant" : "user", content: c.parts[0].text }));
  return fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 4096, system: sys, messages, stream: true }),
  });
}

// Tries Claude (if set up), then the tier's Gemini model, then the Gemini fallbacks.
async function connect(tier, contents, key, sys = SYSTEM) {
  const tries = [];
  const ck = process.env.ANTHROPIC_API_KEY;
  if (ck) tries.push({ kind: "claude", m: CLAUDE[tier] }, ...(tier !== "tin" ? [{ kind: "claude", m: CLAUDE.tin }] : []));
  if (key) {
    tries.push({ kind: "gemini", m: MODELS[tier], lvl: THINK[tier] });
    if (THINK[tier]) tries.push({ kind: "gemini", m: MODELS[tier], lvl: null });
    for (const m of FALLBACKS) if (m !== MODELS[tier]) tries.push({ kind: "gemini", m, lvl: "low" }, { kind: "gemini", m, lvl: null });
  }
  let last = 502;
  const log = [];
  const t0 = Date.now();
  const go = (t) => (t.kind === "claude" ? openClaude(t.m, contents, ck, sys) : open(t.m, contents, key, t.lvl, sys))
    .catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
  for (const t of tries) {
    if (Date.now() - t0 > 40000) break;
    let r = await go(t);
    // 503/529 = the AI company is overloaded for a moment: wait a second and try once more.
    if (r.status === 503 || r.status === 529) { await new Promise((z) => setTimeout(z, 1200)); r = await go(t); }
    if (r.ok && r.body) return { r, model: t.m, kind: t.kind, log };
    last = r.status || 502;
    const raw = await r.text().catch(() => "");
    let why = raw;
    try { why = JSON.parse(raw).error?.message || raw; } catch {}
    log.push(`${t.m}${t.lvl ? "/" + t.lvl : ""}: ${r.status} ${why.replace(/\s+/g, " ").slice(0, 120)}`);
  }
  console.error("JobGoblin AI failed:", log.join(" | "));
  return { status: last, log };
}

export default async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;

  // The page calls GET once on load to see whether the AI is set up.
  if (req.method === "GET") return res.status(200).json({ ready: !!(key || process.env.ANTHROPIC_API_KEY) });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  if (!key && !process.env.ANTHROPIC_API_KEY) return res.status(500).json({ code: "no_key", error: "No AI key is set" });

  // When accounts are set up, only logged-in users can use the AI.
  const sbUrl = process.env.SUPABASE_URL, sbAnon = process.env.SUPABASE_ANON_KEY;
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (sbUrl && sbAnon) {
    const who = token
      ? await fetch(`${sbUrl}/auth/v1/user`, { headers: { apikey: sbAnon, Authorization: `Bearer ${token}` } }).catch(() => null)
      : null;
    if (!who || !who.ok) return res.status(401).json({ code: "login", error: "Please log in" });
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const msgs = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  const contents = msgs
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content.slice(0, 4000) }] }));
  if (!contents.length || contents[contents.length - 1].role !== "user")
    return res.status(400).json({ error: "Send at least one user message" });

  const tier = MODELS[body.tier] ? body.tier : "iron";
  // Add what JobGoblin remembers about this student from earlier chats.
  let sys = SYSTEM;
  if (sbUrl && sbAnon && token) {
    const mem = await fetch(`${sbUrl}/rest/v1/memories?select=notes`, { headers: { apikey: sbAnon, Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const notes = (mem[0]?.notes || "").trim();
    if (notes) sys += `\n\nWhat you remember about this student from earlier chats (use it naturally when it helps; don't list it back unless asked):\n${notes}`;
  }
  const { r, status, model, kind, log } = await connect(tier, contents, key, sys);
  if (!r) {
    const detail = log.join(" | ");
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
          const t = kind === "claude"
            ? (j.type === "content_block_delta" && j.delta?.type === "text_delta" ? j.delta.text : "")
            : (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
          if (kind === "claude" && j.type === "message_delta") finish = j.delta?.stop_reason || finish;
          if (kind === "claude" && j.type === "error") finish = j.error?.message || "error";
          if (t) { res.write(t); sent += t.length; }
          if (kind !== "claude") finish = j.candidates?.[0]?.finishReason || j.promptFeedback?.blockReason || finish;
        } catch {}
      }
    }
  } catch (e) { finish = finish || "stream error " + e; }
  if (!sent) {
    console.error("JobGoblin empty answer from", model, finish);
    res.write(`\u0000${model} sent no text (${finish || "no reason given"})`);
  }
  res.end();
}
