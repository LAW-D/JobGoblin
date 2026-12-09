import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatMessage, Conversation } from "@/lib/types";

const missing = (e: { code?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204" || e.code === "PGRST200");

export async function listChats(sb: SupabaseClient): Promise<Conversation[] | null> {
  const full = await sb.from("conversations").select("id,title,summary,keywords").order("updated_at", { ascending: false }).limit(50);
  if (!full.error) return full.data as Conversation[];
  if (!missing(full.error)) return null;
  const basic = await sb.from("conversations").select("id,title").order("updated_at", { ascending: false }).limit(50);
  return basic.error ? null : (basic.data as Conversation[]);
}

export async function chatMessages(sb: SupabaseClient, id: string): Promise<ChatMessage[] | null> {
  const q = (cols: string) => sb.from("messages").select(cols).eq("conversation_id", id).order("id");
  let r = await q("id,role,content,created_at,tier,stopped");
  if (missing(r.error)) r = await q("id,role,content,created_at");
  return r.error ? null : (r.data as unknown as ChatMessage[]);
}

export async function truncateAfter(sb: SupabaseClient, conv: string, afterId: number): Promise<boolean> {
  const r = await sb.rpc("truncate_conversation", { conv, after_id: afterId });
  if (!r.error) return true;
  const d = await sb.from("messages").delete().eq("conversation_id", conv).gt("id", afterId);
  return !d.error;
}
