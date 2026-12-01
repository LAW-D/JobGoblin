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

async function ask(model, contents, key) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents,
      generationConfig: { maxOutputTokens: 4096 },
    }),
  });
  const j = await r.json().catch(() => ({}));
  const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
  return { status: r.status, text };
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

  try {
    const model = MODELS[body.tier] || MODELS.iron;
    let out = await ask(model, contents, key);
    // A busy model or an empty answer: try the same model once more.
    if (!out.text && out.status !== 429) out = await ask(model, contents, key);
    // If the chosen tier is busy or not on the free plan, fall back to the Medium model once.
    if (!out.text && model !== MODELS.iron) out = await ask(MODELS.iron, contents, key);
    if (out.status === 429) return res.status(429).json({ code: "rate_limited", error: "Too many requests" });
    if (!out.text) return res.status(502).json({ error: "The AI did not answer" });
    return res.status(200).json({ text: out.text });
  } catch (e) {
    return res.status(500).json({ error: "Could not reach the AI" });
  }
}
