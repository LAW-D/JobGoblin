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
async function open(model, contents, key, level) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
  const cfg = { maxOutputTokens: 8192 };
  if (level) cfg.thinkingConfig = { thinkingLevel: level };
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents, generationConfig: cfg }),
  });
}

// Tries the tier's model, then the fallbacks, until Gemini accepts the request.
async function connect(tier, contents, key) {
  const tries = THINK[tier] ? [[MODELS[tier], THINK[tier]], [MODELS[tier], null]] : [[MODELS[tier], null]];
  for (const m of FALLBACKS) if (m !== MODELS[tier]) tries.push([m, "low"], [m, null]);
  let last = 502;
  const log = [];
  const t0 = Date.now();
  for (const [m, lvl] of tries) {
    if (Date.now() - t0 > 40000) break;
    let r = await open(m, contents, key, lvl).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    // 503 = Google is overloaded for a moment: wait a second and try the same model once more.
    if (r.status === 503) {
      await new Promise((z) => setTimeout(z, 1200));
      r = await open(m, contents, key, lvl).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    }
    if (r.ok && r.body) return { r, model: m, log };
    last = r.status || 502;
    const raw = await r.text().catch(() => "");
    let why = raw;
    try { why = JSON.parse(raw).error?.message || raw; } catch {}
    log.push(`${m}${lvl ? "/" + lvl : ""}: ${r.status} ${why.replace(/\s+/g, " ").slice(0, 120)}`);
  }
  console.error("JobGoblin AI failed:", log.join(" | "));
  return { status: last, log };
}

export default async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;

  // The page calls GET once on load to see whether the AI is set up.
  if (req.method === "GET") return res.status(200).json({ ready: !!key });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  if (!key) return res.status(500).json({ code: "no_key", error: "GEMINI_API_KEY is not set" });

  // When accounts are set up, only logged-in users can use the AI.
  const sbUrl = process.env.SUPABASE_URL, sbAnon = process.env.SUPABASE_ANON_KEY;
  if (sbUrl && sbAnon) {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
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
  const { r, status, model, log } = await connect(tier, contents, key);
  if (!r) {
    const detail = log.join(" | ");
    if (status === 429) return res.status(429).json({ code: "rate_limited", error: "Too many requests", detail });
    return res.status(502).json({ error: "The AI did not answer", detail });
  }

  // Send the answer to the browser word by word as Gemini writes it.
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
          const t = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
          if (t) { res.write(t); sent += t.length; }
          finish = j.candidates?.[0]?.finishReason || j.promptFeedback?.blockReason || finish;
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
