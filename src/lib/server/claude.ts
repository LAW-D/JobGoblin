import "server-only";
import { scrub } from "./http";

const API = () => (process.env.JOBGOBLIN_AI_BASE_URL || "https://api.anthropic.com").replace(/\/$/, "");
export const MODELS = {
  tin: process.env.CLAUDE_LOW || "claude-haiku-5-5",
  iron: process.env.CLAUDE_MEDIUM || "claude-sonnet-5-5",
  gold: process.env.CLAUDE_HIGH || "claude-opus-5-5",
} as const;
export type ModelTier = keyof typeof MODELS;

export class AiError extends Error {
  constructor(message: string, public status = 502, public code?: string, public detail?: string) { super(message); }
}
export const hasKey = () => Boolean(process.env.ANTHROPIC_API_KEY);

const headers = () => ({ "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY || "", "anthropic-version": "2023-06-01" });
const busy = (s: number) => [500, 503, 529].includes(s);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface ClaudeReply { content?: { type: string; text?: string; name?: string; input?: Record<string, unknown> }[]; stop_reason?: string }

type ToolChoice = { type?: string; name?: string } | undefined;
type SystemText = string | { type: "text"; text: string }[] | undefined;

export const forcesTools = (model: string) => /haiku/i.test(model);

export function steerTools(body: Record<string, unknown>, always = false): { body: Record<string, unknown>; want: string | null } {
  const tc = body.tool_choice as ToolChoice;
  if (!tc || (tc.type !== "tool" && tc.type !== "any") || (!always && forcesTools(String(body.model || "")))) return { body, want: null };
  const want = tc.type === "tool" && tc.name ? tc.name : "*";
  const ask = want === "*" ? "Answer only by calling one of your tools, once. Don't answer in text." : `Answer only by calling the ${want} tool, once. Don't answer in text.`;
  const sys = body.system as SystemText;
  const system = Array.isArray(sys) ? [...sys, { type: "text", text: ask }] : [sys, ask].filter(Boolean).join("\n\n");
  const quick = /sonnet-5-5/i.test(String(body.model || "")) ? { thinking: { type: "between_tools" } } : {};
  return { body: { ...body, ...quick, tool_choice: { type: "auto" }, system }, want };
}

async function send(body: Record<string, unknown>): Promise<ClaudeReply> {
  let r: Response | null = null;
  for (let i = 0; i < 2; i++) {
    r = await fetch(`${API()}/v1/messages`, { method: "POST", headers: headers(), body: JSON.stringify(body) }).catch(() => null);
    if (!r || !busy(r.status)) break;
    await wait(1200);
  }
  if (!r || !r.ok) {
    const raw = r ? await r.text().catch(() => "") : "network error";
    let why = raw; try { why = JSON.parse(raw).error?.message || raw; } catch {}
    console.error("JobGoblin AI failed:", body.model, r?.status, scrub(why).slice(0, 200));
    throw new AiError("The AI did not answer", r?.status === 429 ? 429 : 502, r?.status === 400 ? "ai_request" : undefined, scrub(`${r?.status ?? 0} ${why}`).slice(0, 200));
  }
  return r.json();
}

export async function claude(input: Record<string, unknown>): Promise<ClaudeReply> {
  if (!hasKey()) throw new AiError("ANTHROPIC_API_KEY is not set", 500, "no_key");
  let { body, want } = steerTools(input);
  let j: ClaudeReply;
  try { j = await send(body); }
  catch (e) {
    const refused = e instanceof AiError && e.code === "ai_request" && /tool_choice/i.test(e.detail || "");
    if (!refused || want) throw e;
    ({ body, want } = steerTools(input, true));
    if (!want) throw e;
    j = await send(body);
  }
  const called = (r: ClaudeReply) => (r.content || []).some((c) => c.type === "tool_use" && (want === "*" || c.name === want));
  if (want && !called(j) && j.stop_reason !== "max_tokens" && j.stop_reason !== "refusal") j = await send(body);
  return j;
}

type SystemBlock = { type: "text"; text: string; cache_control?: { type: "ephemeral" } };
type Block = { type: "text"; text: string; cache_control?: { type: "ephemeral" } };
type ChatTurn = { role: "user" | "assistant"; content: string | Block[] };

export function cachedSystem(parts: string[]): SystemBlock[] {
  const kept = parts.filter((p) => p.trim());
  return kept.map((text, i) => (i < 2 || i === kept.length - 1 ? { type: "text", text, cache_control: { type: "ephemeral" } } : { type: "text", text }));
}
export function cachedTurns(list: { role: "user" | "assistant"; content: string }[]): ChatTurn[] {
  return list.map((m, i) => (i === list.length - 1 ? { role: m.role, content: [{ type: "text", text: m.content, cache_control: { type: "ephemeral" } }] } : m));
}

export async function openStream(tier: ModelTier, messages: unknown[], system: string | SystemBlock[], signal?: AbortSignal): Promise<{ res: Response; model: string } | { status: number; log: string[] }> {
  const tries = [MODELS[tier], ...(tier !== "tin" ? [MODELS.tin] : [])];
  const log: string[] = [];
  let last = 502;
  for (const model of tries) {
    const go = () => fetch(`${API()}/v1/messages`, { method: "POST", headers: headers(), signal, body: JSON.stringify({ model, max_tokens: 4096, system, messages, stream: true }) }).catch(() => null);
    let r = await go();
    if (r && busy(r.status)) { await wait(1200); r = await go(); }
    if (r && r.ok && r.body) return { res: r, model };
    last = r?.status || 502;
    const raw = r ? await r.text().catch(() => "") : "network error";
    let why = raw; try { why = JSON.parse(raw).error?.message || raw; } catch {}
    log.push(`${model}: ${last} ${why.replace(/\s+/g, " ").slice(0, 120)}`);
    if (last === 401 || last === 403) break;
  }
  console.error("JobGoblin AI failed:", scrub(log.join(" | ")));
  return { status: last, log };
}

export async function readStream(body: ReadableStream<Uint8Array>, onText: (t: string) => void): Promise<string> {
  const reader = body.getReader(), dec = new TextDecoder();
  let buf = "", finish = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        try {
          const j = JSON.parse(line.slice(5));
          if (j.type === "content_block_delta" && j.delta?.type === "text_delta" && j.delta.text) onText(j.delta.text);
          if (j.type === "message_delta") finish = j.delta?.stop_reason || finish;
          if (j.type === "error") finish = j.error?.message || "error";
        } catch {}
      }
    }
  } catch (e) { finish ||= "stream error " + e; }
  return finish;
}

export const todayLong = () => new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
