import type { Tier } from "@/lib/types";

const WORK = [
  "resume", "cover letter", "letter", "rewrite", "tailor", "review", "feedback", "improve", "edit my", "fix my", "proofread",
  "interview", "practice", "mock", "salary", "negotiat", "offer", "compare", "pros and cons", "should i", "plan", "strategy",
  "step by step", "explain", "why", "how do i", "write", "draft", "email", "linkedin", "portfolio", "career", "major",
];
const QUICK = /^(hi|hey|hello|yo|sup|thanks|thank you|ty|ok|okay|cool|nice|great|got it|lol|bye|good (morning|afternoon|evening|night))\b[\s!.?]*$/i;

export function autoTier(text: string, files = 0): Tier {
  const t = text.trim();
  if (!t) return files ? "iron" : "tin";
  if (files > 0) return "iron";
  if (QUICK.test(t)) return "tin";
  if (t.length > 280) return "iron";
  if ((t.match(/\?/g) || []).length >= 2) return "iron";
  const low = t.toLowerCase();
  if (WORK.some((w) => low.includes(w))) return "iron";
  return t.length < 90 ? "tin" : "iron";
}

export function resolveTier(choice: string | undefined, text: string, files = 0): Tier {
  if (choice === "tin" || choice === "iron" || choice === "gold") return choice;
  return autoTier(text, files);
}
