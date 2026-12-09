import type { Conversation } from "@/lib/types";

export function searchChats(list: Conversation[], q: string): Conversation[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const scored = list.map((c) => {
    const title = c.title.toLowerCase(), tags = (c.keywords || []).join(" ").toLowerCase(), sum = (c.summary || "").toLowerCase();
    let score = 0;
    for (const w of words) {
      const s = (title.includes(w) ? 3 : 0) + (tags.includes(w) ? 2 : 0) + (sum.includes(w) ? 1 : 0);
      if (!s) return { c, score: 0 };
      score += s;
    }
    return { c, score };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.c);
}

export function plainText(md: string) {
  return md
    .replace(/```[a-z]*\n?([\s\S]*?)```/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1 ($2)")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .trim();
}

