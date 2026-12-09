import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const forcedRefusal = { type: "error", error: { type: "invalid_request_error", message: "tool_choice: type \"tool\" and \"any\" are not supported for this model." } };
const toolReply = (name: string) => ({ content: [{ type: "tool_use", name, input: { items: ["a"] } }], stop_reason: "tool_use" });
const textReply = { content: [{ type: "text", text: "Sure, here you go." }], stop_reason: "end_turn" };

function fakeApi(replies: ((body: Record<string, unknown>) => { status: number; json: unknown })[]) {
  const seen: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    seen.push(body);
    const r = replies[Math.min(seen.length - 1, replies.length - 1)](body);
    return new Response(JSON.stringify(r.json), { status: r.status });
  }));
  return seen;
}

describe("AI calls that need a tool answer", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

  it("never sends a forced tool_choice to Sonnet 5.5 or Opus 5.5", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    const { claude } = await import("@/lib/server/claude");
    for (const model of ["claude-sonnet-5-5", "claude-opus-5-5"]) {
      const seen = fakeApi([(b) => ((b.tool_choice as { type: string }).type === "auto" ? { status: 200, json: toolReply("suggest_steps") } : { status: 400, json: forcedRefusal })]);
      const j = await claude({ model, max_tokens: 800, system: "Rules.", tools: [{ name: "suggest_steps" }], tool_choice: { type: "tool", name: "suggest_steps" }, messages: [] });
      expect(j.content?.[0].name).toBe("suggest_steps");
      expect(seen).toHaveLength(1);
      expect(seen[0].tool_choice).toEqual({ type: "auto" });
      expect(String(seen[0].system)).toContain("suggest_steps tool");
    }
  });

  it("turns off up-front thinking on Sonnet 5.5 the supported way", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    const { steerTools } = await import("@/lib/server/claude");
    expect(steerTools({ model: "claude-sonnet-5-5", tool_choice: { type: "tool", name: "x" } }).body.thinking).toEqual({ type: "between_tools" });
    expect(steerTools({ model: "claude-opus-5-5", tool_choice: { type: "tool", name: "x" } }).body.thinking).toBeUndefined();
  });

  it("keeps the forced form for Haiku, which accepts it", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    const { claude } = await import("@/lib/server/claude");
    const seen = fakeApi([() => ({ status: 200, json: toolReply("label_chat") })]);
    await claude({ model: "claude-haiku-5-5", tools: [{ name: "label_chat" }], tool_choice: { type: "tool", name: "label_chat" }, messages: [] });
    expect(seen[0].tool_choice).toEqual({ type: "tool", name: "label_chat" });
  });

  it("asks once more when the model answers in text instead of calling the tool", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    const { claude } = await import("@/lib/server/claude");
    const seen = fakeApi([() => ({ status: 200, json: textReply }), () => ({ status: 200, json: toolReply("application_pack") })]);
    const j = await claude({ model: "claude-sonnet-5-5", tools: [{ name: "application_pack" }], tool_choice: { type: "tool", name: "application_pack" }, messages: [] });
    expect(seen).toHaveLength(2);
    expect(j.content?.[0].name).toBe("application_pack");
  });

  it("falls back to steering when any model refuses a forced tool_choice", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { claude } = await import("@/lib/server/claude");
    const seen = fakeApi([() => ({ status: 400, json: forcedRefusal }), () => ({ status: 200, json: toolReply("label_chat") })]);
    const j = await claude({ model: "claude-haiku-6", tools: [{ name: "label_chat" }], tool_choice: { type: "tool", name: "label_chat" }, messages: [] });
    expect(seen.map((b) => (b.tool_choice as { type: string }).type)).toEqual(["tool", "auto"]);
    expect(j.content?.[0].name).toBe("label_chat");
  });
});
