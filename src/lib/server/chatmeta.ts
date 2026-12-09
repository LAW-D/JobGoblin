import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claude, MODELS } from "./claude";
import { CHAT_LABEL_RULES, DIGEST_RULES } from "./prompts";
import { spendCredit } from "./student";
import { noEmDash } from "@/lib/format";

type Line = { role: "user" | "assistant"; content: string };
const transcript = (list: Line[], max: number) =>
  list.map((m) => `${m.role === "user" ? "Student" : "Gobby"}: ${m.content}`).join("\n\n").slice(-max);

export async function labelChat(sb: SupabaseClient, convId: string, list: Line[], keepTitle: boolean): Promise<void> {
  if (await spendCredit(sb, "memory")) return;
  let input: { title?: unknown; summary?: unknown; keywords?: unknown } | undefined;
  try {
    const j = await claude({
      model: MODELS.tin, max_tokens: 300, system: CHAT_LABEL_RULES,
      tools: [{ name: "label_chat", description: "Save the chat's title, summary and search tags.", input_schema: { type: "object", properties: { title: { type: "string" }, summary: { type: "string" }, keywords: { type: "array", items: { type: "string" } } }, required: ["title", "summary", "keywords"] } }],
      tool_choice: { type: "tool", name: "label_chat" },
      messages: [{ role: "user", content: `<transcript>\n${transcript(list.slice(-14), 12_000).replace(/<\/?transcript>/gi, "")}\n</transcript>` }],
    });
    input = j.content?.find((c) => c.type === "tool_use")?.input;
  } catch { return; }
  if (!input) return;
  const clean = (v: unknown, n: number) => (typeof v === "string" ? noEmDash(v).replace(/\s+/g, " ").replace(/^["'\s]+|["'.\s]+$/g, "").slice(0, n) : "");
  const title = clean(input.title, 60), summary = clean(input.summary, 240);
  const keywords = Array.isArray(input.keywords)
    ? [...new Set(input.keywords.filter((k): k is string => typeof k === "string").map((k) => k.trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 10)
    : [];
  const patch: Record<string, unknown> = { summary, keywords };
  if (title && !keepTitle) patch.title = title;
  const { error } = await sb.from("conversations").update(patch).eq("id", convId);
  if (error && patch.title) await sb.from("conversations").update({ title: patch.title }).eq("id", convId);
}

export async function digestOld(sb: SupabaseClient, prev: string, old: Line[]): Promise<string> {
  if (!old.length || (await spendCredit(sb, "memory"))) return prev;
  try {
    const j = await claude({
      model: MODELS.tin, max_tokens: 900, system: DIGEST_RULES,
      tools: [{ name: "write_digest", description: "Save the updated notes.", input_schema: { type: "object", properties: { notes: { type: "string" } }, required: ["notes"] } }],
      tool_choice: { type: "tool", name: "write_digest" },
      messages: [{ role: "user", content: `Previous notes:\n${prev || "(none yet)"}\n\n<transcript>\n${transcript(old, 120_000).replace(/<\/?transcript>/gi, "")}\n</transcript>` }],
    });
    const notes = j.content?.find((c) => c.type === "tool_use")?.input?.notes;
    return typeof notes === "string" && notes.trim() ? noEmDash(notes.trim()).slice(0, 4000) : prev;
  } catch { return prev; }
}
