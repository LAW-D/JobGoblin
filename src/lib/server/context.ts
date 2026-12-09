import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function resumeNote(sb: SupabaseClient): Promise<{ title: string; text: string } | null> {
  const { data } = await sb.from("documents").select("title,content,updated_at").eq("kind", "resume").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  const c = data && data.content && typeof data.content === "object" ? (data.content as Record<string, unknown>) : null;
  if (!c) return null;
  const S = (v: unknown, n = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
  const A = (v: unknown, n = 12): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, n) : []);
  const dates = (e: Record<string, unknown>) => [S(e.start, 30), S(e.end, 30)].filter(Boolean).join(" to ");
  const head = (...parts: unknown[]) => parts.map((x) => S(x, 160)).filter(Boolean).join(", ");
  const line = (h: string, e: Record<string, unknown>) => [h, dates(e)].filter(Boolean).join(" (") + (dates(e) ? ")" : "");
  const out: string[] = [];
  const top = [S(c.name, 100), S(c.headline, 160), [S(c.email, 120), S(c.phone, 40), S(c.location, 100)].filter(Boolean).join(" | "),
    (Array.isArray(c.links) ? c.links.slice(0, 4) : []).map((x) => S(x, 200)).filter(Boolean).join(" | ")].filter(Boolean);
  if (top.length) out.push(top.join("\n"));
  if (S(c.summary, 800)) out.push("Summary\n" + S(c.summary, 800));
  const block = (label: string, items: unknown, title: (e: Record<string, unknown>) => string, bullets: (e: Record<string, unknown>) => unknown) => {
    const rows = A(items).filter((e) => e && typeof e === "object").map((e) => [title(e), ...(Array.isArray(bullets(e)) ? (bullets(e) as unknown[]).slice(0, 8) : []).map((b) => S(b)).filter(Boolean).map((b) => "- " + b)].filter(Boolean).join("\n")).filter(Boolean);
    if (rows.length) out.push(label + "\n" + rows.join("\n"));
  };
  block("Experience", c.experience, (e) => line(head(e.title, e.org, e.location), e), (e) => e.bullets);
  block("Education", c.education, (e) => line(head(e.degree, e.school, e.location), e), (e) => e.details);
  block("Projects and activities", c.projects, (e) => line(head(e.name, e.role), e), (e) => e.bullets);
  const skills = (Array.isArray(c.skills) ? c.skills.slice(0, 40) : []).map((x) => S(x, 60)).filter(Boolean);
  if (skills.length) out.push("Skills\n" + skills.join(", "));
  for (const x of A(c.extras, 6)) if (S(x.label, 60)) {
    const items = (Array.isArray(x.items) ? x.items.slice(0, 10) : []).map((b) => S(b)).filter(Boolean);
    if (items.length) out.push(S(x.label, 60) + "\n" + items.map((b) => "- " + b).join("\n"));
  }
  const text = out.join("\n\n").slice(0, 7000);
  return text.length > 40 ? { title: S(data!.title, 120) || "My resume", text } : null;
}

export async function memoryNote(sb: SupabaseClient): Promise<string> {
  const { data } = await sb.from("memories").select("notes").maybeSingle();
  return ((data?.notes as string) || "").trim();
}
