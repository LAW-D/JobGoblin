// Updates the short notes JobGoblin keeps about each student, after each reply.
// Notes live in Supabase (table: memories). Each student can only read and change their own.

const RULES = `You keep short memory notes about a student who uses JobGoblin, an AI career coach.
Update the notes using the newest exchange. Keep only lasting facts the student said about themselves that would help future career coaching: name, school and grade or year, city, career goals, jobs or internships they want or applied to, skills, experience, availability, and preferences for how JobGoblin should help.
Never save passwords, ID or Social Security numbers, bank or card numbers, health details, or anything about other people's private lives.
Do not save the advice JobGoblin gave. Do not guess. Remove anything the student says is no longer true.
Write at most 12 short "- " bullet lines. Reply with ONLY the updated notes. If nothing should change, reply with the notes exactly as they are. If there is nothing worth remembering, reply with NONE.`;

async function summarize(prompt) {
  const ck = process.env.ANTHROPIC_API_KEY, gk = process.env.GEMINI_API_KEY;
  if (ck) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": ck, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.CLAUDE_LOW || "claude-haiku-5-5", max_tokens: 600, system: RULES, messages: [{ role: "user", content: prompt }] }),
    }).catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => null) : null;
    const t = (j?.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
    if (t) return t;
  }
  if (gk) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.MODEL_LOW || "gemini-4-hydrogen"}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": gk },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: RULES }] }, contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 1200 } }),
    }).catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => null) : null;
    const t = (j?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
    if (t) return t;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const sbUrl = process.env.SUPABASE_URL, sbAnon = process.env.SUPABASE_ANON_KEY;
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!sbUrl || !sbAnon || !token) return res.status(401).json({ error: "Please log in" });
  const h = { apikey: sbAnon, Authorization: `Bearer ${token}` };

  const who = await fetch(`${sbUrl}/auth/v1/user`, { headers: h }).catch(() => null);
  if (!who || !who.ok) return res.status(401).json({ error: "Please log in" });
  const user = await who.json();

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const ex = (Array.isArray(body.exchange) ? body.exchange : []).filter((m) => m && typeof m.content === "string").slice(-2);
  if (!ex.length) return res.status(400).json({ error: "Nothing to remember" });

  const cur = await fetch(`${sbUrl}/rest/v1/memories?select=notes`, { headers: h }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!cur) return res.status(500).json({ error: "Memory table missing. Run supabase/chats-and-memory.sql in Supabase." });
  const notes = (cur[0]?.notes || "").trim();

  const prompt = `Current notes:\n${notes || "(none yet)"}\n\nNewest exchange:\n` +
    ex.map((m) => `${m.role === "assistant" ? "JobGoblin" : "Student"}: ${m.content.slice(0, 3000)}`).join("\n\n");
  let next = await summarize(prompt);
  if (next === null) return res.status(502).json({ error: "The AI did not answer" });
  if (/^NONE\.?$/i.test(next)) next = notes;
  next = next.slice(0, 2000);
  if (next === notes) return res.status(200).json({ changed: false });

  const up = await fetch(`${sbUrl}/rest/v1/memories?on_conflict=user_id`, {
    method: "POST",
    headers: { ...h, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ user_id: user.id, notes: next, updated_at: new Date().toISOString() }),
  }).catch(() => null);
  if (!up || !up.ok) return res.status(500).json({ error: "Could not save memory" });
  return res.status(200).json({ changed: true });
}
