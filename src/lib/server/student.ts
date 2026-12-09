import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { serverClient } from "@/lib/supabase/server";
import { json, sameOrigin } from "./http";

interface Student { sb: SupabaseClient; user: User }

export async function requireStudent(req: Request): Promise<Student | Response> {
  if (!sameOrigin(req)) return json({ error: "Not allowed" }, 403);
  const sb = await serverClient();
  if (!sb) return json({ error: "Accounts are not set up" }, 503);
  const { data, error } = await sb.auth.getUser();
  if (error) {
    const status = (error as { status?: number }).status ?? 0;
    if (status === 429 || status >= 500 || status === 0) return json({ code: "busy", error: "JobGoblin can't check your login right now. Try again in a moment." }, 503);
  }
  if (!data?.user) return json({ code: "login", error: "Please log in again" }, 401);
  return { sb, user: data.user };
}

type CreditKind = "tin" | "iron" | "gold" | "memory" | "file";
interface Limit { code: "paywall" | "upsell" | "limit"; error: string; resetAt?: string; plan: string }

export async function spendCredit(sb: SupabaseClient, kind: CreditKind): Promise<Limit | null> {
  const paused: Limit = { code: "limit", plan: "free", error: "Usage limits aren't set up yet, so JobGoblin is paused for safety." };
  const { data, error } = await sb.rpc("use_credit", { k: kind });
  const d = data as { ok?: boolean; which?: string; plan?: string; limit?: number; resetAt?: string } | null;
  if (error || !d || typeof d.ok !== "boolean") return paused;
  if (d.ok) return null;
  const plan = ["free", "plus", "pro"].includes(d.plan || "") ? (d.plan as string) : "free", L = d.limit, resetAt = d.resetAt || undefined;
  switch (d.which) {
    case "memory": return { code: "limit", plan, error: "Memory limit reached" };
    case "fileday": return { code: "paywall", plan, resetAt, error: `You've imported ${L} files today, the free plan's limit.` };
    case "file": return { code: "limit", plan, resetAt, error: `You've uploaded ${L} files in the last hour. Take a short break and try again.` };
    case "chat5h": return { code: "paywall", plan, resetAt, error: `You've used your ${L} free messages for now.` };
    case "gold5h": return { code: plan === "free" ? "paywall" : plan === "plus" ? "upsell" : "limit", plan, resetAt, error: `You've used your ${L} Gold messages for now. Tin and Iron are still available.` };
    case "day": return { code: plan === "free" ? "paywall" : "limit", plan, resetAt, error: plan === "free" ? `You've used today's ${L} free messages with Gobby.` : "You've hit today's fair-use limit. Come back tomorrow!" };
    default: return paused;
  }
}

export async function profileNote(sb: SupabaseClient): Promise<string> {
  const { data } = await sb.from("profiles").select("stage,looking_for,interests,careers,goals,skills").maybeSingle();
  const p = data as Record<string, unknown> | null;
  if (!p) return "";
  const STAGE: Record<string, string> = { high_school: "in high school", college: "in college", graduated: "graduated", other: "not in school" };
  const list = (a: unknown) => (Array.isArray(a) ? a.filter(Boolean).slice(0, 20).join(", ").slice(0, 400) : "");
  return [
    p.stage && `School: ${STAGE[p.stage as string] || p.stage}`,
    list(p.looking_for) && `Looking for: ${list(p.looking_for)}`,
    list(p.interests) && `Interests: ${list(p.interests)}`,
    list(p.careers) && `Careers they're considering: ${list(p.careers)}`,
    list(p.goals) && `What matters to them right now: ${list(p.goals)}`,
    list(p.skills) && `Skills: ${list(p.skills)}`,
  ].filter(Boolean).join("\n");
}
