"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalize, type Letter, type Resume } from "@/lib/documents/shape";
import type { DocKind } from "@/lib/types";

export async function createDocument(sb: SupabaseClient, me: { name: string; email: string }, kind: DocKind,
  o: { title?: string; content?: Resume | Letter | unknown; job_id?: string | null; note?: string } = {}): Promise<string | null> {
  const c = normalize(kind, o.content || {}, { name: me.name, email: me.email });
  const { data, error } = await sb.from("documents").insert({ kind, title: (o.title || (kind === "resume" ? "My resume" : "Cover letter")).slice(0, 120), content: c, job_id: o.job_id || null }).select("id").single();
  if (error || !data) return null;
  await sb.from("document_versions").insert({ document_id: data.id, content: c, note: o.note || "Started" });
  return data.id as string;
}

export const pendingAsk = {
  set(id: string, text: string) { try { sessionStorage.setItem("jg-ask:" + id, text); } catch {} },
  take(id: string) { try { const t = sessionStorage.getItem("jg-ask:" + id); sessionStorage.removeItem("jg-ask:" + id); return t; } catch { return null; } },
};
