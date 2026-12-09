import { describe, expect, it } from "vitest";
import { autoTier, resolveTier } from "@/lib/chat/auto";
import { DIGEST_AT, KEEP_RECENT, splitForDigest, tidyHistory } from "@/lib/chat/history";

describe("Auto model choice", () => {
  it("keeps small talk on Tin", () => {
    for (const t of ["hi", "thanks!", "ok", "Good morning", "What time do banks open?"]) expect(autoTier(t)).toBe("tin");
  });
  it("uses Iron for real work", () => {
    expect(autoTier("Can you rewrite my resume summary?")).toBe("iron");
    expect(autoTier("How do I negotiate pay for my first job")).toBe("iron");
    expect(autoTier("Is this okay? Should I send it?")).toBe("iron");
    expect(autoTier("a".repeat(300))).toBe("iron");
    expect(autoTier("look at this", 1)).toBe("iron");
  });
  it("never picks Gold by itself, but respects a chosen tier", () => {
    expect(autoTier("Prove that my career plan is optimal in every edge case, step by step")).not.toBe("gold");
    expect(resolveTier("gold", "hi")).toBe("gold");
    expect(resolveTier("auto", "hi")).toBe("tin");
    expect(resolveTier(undefined, "hi")).toBe("tin");
    expect(resolveTier("nonsense", "rewrite my resume")).toBe("iron");
  });
});

const msg = (id: number, role: "user" | "assistant", n: number) => ({ id, role, content: "x".repeat(n) });

describe("Long-chat digest split", () => {
  it("leaves short chats alone", () => {
    const list = [msg(1, "user", 100), msg(2, "assistant", 200)];
    expect(splitForDigest(list)).toEqual({ old: [], recent: list, covered: 0 });
  });
  it("condenses the oldest part of a long chat and keeps the newest in full", () => {
    const list = Array.from({ length: 40 }, (_, i) => msg(i + 1, i % 2 ? "assistant" : "user", 4000));
    const { old, recent, covered } = splitForDigest(list);
    expect(old.length + recent.length).toBe(40);
    expect(recent.reduce((s, m) => s + m.content.length, 0)).toBeLessThanOrEqual(KEEP_RECENT);
    expect(recent[0].role).toBe("user");
    expect(covered).toBe(old[old.length - 1].id);
    expect(list.reduce((s, m) => s + m.content.length, 0)).toBeGreaterThan(DIGEST_AT);
  });
  it("never sends what the digest already covers", () => {
    const list = Array.from({ length: 10 }, (_, i) => msg(i + 1, i % 2 ? "assistant" : "user", 100));
    const { old, recent, covered } = splitForDigest(list, 4);
    expect(old).toEqual([]);
    expect(recent.map((m) => m.id)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(covered).toBe(4);
  });
  it("always keeps the newest message even when it is huge", () => {
    const list = [msg(1, "user", 50_000), msg(2, "assistant", 50_000), msg(3, "user", 50_000)];
    const { recent } = splitForDigest(list);
    expect(recent.map((m) => m.id)).toEqual([3]);
  });
  it("tidyHistory still merges repeated speakers", () => {
    expect(tidyHistory([{ role: "user", content: "a" }, { role: "user", content: "b" }])).toEqual([{ role: "user", content: "a\n\nb" }]);
  });
});

import { plainText, searchChats } from "@/lib/chat/text";
describe("Chat search", () => {
  const list = [
    { id: "1", title: "Barista interview practice", summary: "Mock interview for a coffee shop job.", keywords: ["barista", "interview"] },
    { id: "2", title: "Asking for a reference", summary: "How to ask a teacher.", keywords: ["reference", "teacher"] },
    { id: "3", title: "Coffee shop resume", summary: "Resume bullets.", keywords: ["resume"] },
  ];
  it("matches every word, across title, tags and summary", () => {
    expect(searchChats(list, "coffee interview").map((c) => c.id)).toEqual(["1"]);
    expect(searchChats(list, "teacher").map((c) => c.id)).toEqual(["2"]);
  });
  it("ranks title matches first", () => expect(searchChats(list, "coffee").map((c) => c.id)).toEqual(["3", "1"]));
  it("returns everything for an empty search", () => expect(searchChats(list, "  ")).toHaveLength(3));
});
describe("Copy as text", () => {
  it("strips Markdown", () => {
    expect(plainText("**Tip:** use `numbers`\n- one\n- two\n[site](https://a.org)")).toBe("Tip: use numbers\n• one\n• two\nsite (https://a.org)");
  });
});
