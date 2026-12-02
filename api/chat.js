// JobGoblin's brain. This runs on Vercel's server, so the AI key never reaches the browser.
// Set GEMINI_API_KEY in Vercel: Project → Settings → Environment Variables.
// Get a free key at https://aistudio.google.com/apikey

const SYSTEM = `You are JobGoblin, a friendly, slightly mischievous AI career assistant built for high school and college students. You help with finding jobs and internships, resumes, cover letters, interview practice, workplace questions and career planning. Be warm, encouraging and practical. Keep answers short and easy to scan: a sentence or two, then short bullet points if useful. Use plain text with "- " for bullets and **bold** sparingly. No headings, no tables. If a question has nothing to do with jobs or careers, help briefly and then steer back to career help. Students often write in slang; understand it and reply in a relaxed, friendly tone, but keep your own language clean and respectful. Never claim to be another assistant.`;

// Low / Medium / High intelligence tiers. Override any of these in Vercel if Google renames its models.
const MODELS = {
  tin: process.env.MODEL_LOW || "gemini-flash-lite-latest",
  iron: process.env.MODEL_MEDIUM || "gemini-flash-latest",
  gold: process.env.MODEL_HIGH || "gemini-pro-latest",
};

// Opens a streaming answer from Gemini. "fast" asks the model to think less, so replies start sooner.
async function open(model, contents, key, fast) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
  const cfg = { maxOutputTokens: 4096 };
  if (fast) cfg.thinkingConfig = { thinkingLevel: "low" };
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents, generationConfig: cfg }),
  });
}

// Tries the model (and a fallback) until Gemini accepts the request. Returns the open stream or the last status.
async function connect(model, contents, key, fast) {
  const tries = [[model, fast], [model, false]];
  if (model !== MODELS.iron) tries.push([MODELS.iron, true], [MODELS.iron, false]);
  let last = 502;
  for (const [m, f] of tries) {
    const r = await open(m, contents, key, f).catch(() => null);
    if (r && r.ok && r.body) return { r };
    last = r ? r.status : 502;
    if (last === 429) break;
  }
  return { status: last };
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
  const { r, status } = await connect(MODELS[tier], contents, key, tier !== "gold");
  if (!r) {
    if (status === 429) return res.status(429).json({ code: "rate_limited", error: "Too many requests" });
    return res.status(502).json({ error: "The AI did not answer" });
  }

  // Send the answer to the browser word by word as Gemini writes it.
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = "";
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
          if (t) res.write(t);
        } catch {}
      }
    }
  } catch {}
  res.end();
}
