import { claude, MODELS, AiError } from "@/lib/server/claude";
import { json, readJson } from "@/lib/server/http";
import { EXTRACT_ASK } from "@/lib/server/prompts";
import { requireStudent, spendCredit } from "@/lib/server/student";

export const maxDuration = 60;
const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];

export async function POST(req: Request) {
  const who = await requireStudent(req);
  if (who instanceof Response) return who;
  const body = await readJson<{ type?: string; data?: string }>(req, 4_400_000);
  if (!body) return json({ error: "That file is too big. Try one under 3 MB." }, 413);
  const type = String(body.type || ""), data = typeof body.data === "string" ? body.data : "";
  if (!TYPES.includes(type) || !data || !/^[A-Za-z0-9+/=]+$/.test(data)) return json({ error: "Gobby can read PDFs, Word files, text files and photos." }, 400);

  const limited = await spendCredit(who.sb, "file");
  if (limited) return json(limited, 429);
  const block = type === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: type, data } }
    : { type: "image", source: { type: "base64", media_type: type, data } };
  try {
    const j = await claude({ model: MODELS.tin, max_tokens: 8000, messages: [{ role: "user", content: [block, { type: "text", text: EXTRACT_ASK }] }] });
    const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
    if (!text || /^NO_TEXT\.?$/.test(text)) return json({ error: "Gobby couldn't find any text in that file." }, 422);
    return json({ text: text.slice(0, 30000) });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("failed");
    return json({ code: err.code, error: "Gobby couldn't read that file. Try again, or paste the text instead.", detail: err.detail }, [429, 500].includes(err.status) ? err.status : 502);
  }
}
