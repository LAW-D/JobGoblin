import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claude, MODELS } from "./claude";
import { MEMORY_RULES } from "./prompts";
import { spendCredit } from "./student";

export async function updateMemory(sb: SupabaseClient, userId: string, question: string, answer: string): Promise<void> {
  if (await spendCredit(sb, "memory")) return;
  const { data, error } = await sb.from("memories").select("notes").maybeSingle();
  if (error) return;
  const notes = ((data?.notes as string) || "").trim();
  const prompt = `Current notes:\n${notes || "(none yet)"}\n\nNewest exchange:\nStudent: ${question.slice(0, 3000)}\n\nGobby: ${answer.slice(0, 3000)}`;
  let next: string;
  try {
    const j = await claude({ model: MODELS.tin, max_tokens: 600, system: MEMORY_RULES, messages: [{ role: "user", content: prompt }] });
    next = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
  } catch { return; }
  if (!next || /^NONE\.?$/i.test(next)) return;
  next = next.slice(0, 2000);
  if (next === notes) return;
  await sb.from("memories").upsert({ user_id: userId, notes: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
}
