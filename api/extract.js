import { useCredit, parseBody, student, claude, MODELS } from "./_guard.js";
// Reads a PDF or photo a student attaches in chat and returns its text, so JobGoblin can use it in the conversation.
// Word and text files are read in the browser and never come here.

const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];
const ASK = `Copy out all the text in this file exactly as written, in reading order, keeping line breaks and section headings. Do not summarize, fix, or comment on it.
If it is a photo or picture, after the text add one line starting with "Picture:" that briefly says what it shows.
If there is no readable text and nothing useful to describe, reply with NO_TEXT.`;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const who = await student(req, res);
  if (!who) return;
  const body = parseBody(req, 4400000);
  if (!body) return res.status(413).json({ error: "That file is too big. Try one under 3 MB." });
  const type = String(body.type || "");
  const data = typeof body.data === "string" ? body.data : "";
  if (!TYPES.includes(type) || !data || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 2000)))
    return res.status(400).json({ error: "JobGoblin can read PDFs, Word files, text files and photos." });

  const limited = await useCredit(who.sbUrl, who.sbAnon, who.token, "file");
  if (limited) return res.status(429).json(limited);

  const block = type === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: type, data } }
    : { type: "image", source: { type: "base64", media_type: type, data } };
  try {
    const j = await claude({ model: MODELS.tin, max_tokens: 8000, messages: [{ role: "user", content: [block, { type: "text", text: ASK }] }] });
    const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
    if (!text || /^NO_TEXT\.?$/.test(text)) return res.status(422).json({ error: "JobGoblin couldn't find any text in that file." });
    return res.status(200).json({ text: text.slice(0, 30000) });
  } catch (e) {
    return res.status(e.status || 502).json({ error: "JobGoblin couldn't read that file. Try again, or paste the text instead.", detail: e.detail });
  }
}
