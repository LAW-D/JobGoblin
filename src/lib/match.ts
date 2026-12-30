import { LIMITS } from "./plans";
import type { Application, Job, Listing, Profile } from "./types";

export interface Reason { label: string; kind: "career" | "interest" | "skill" | "type" | "place" | "pay" | "fit" }

const INTEREST_WORDS: Record<string, string[]> = {
  "Tech and computers": ["tech", "it ", "computer", "software", "help desk", "web", "data", "developer", "digital"],
  Healthcare: ["health", "medical", "clinic", "hospital", "patient", "nurse", "pharmacy", "dental", "care"],
  "Art and design": ["design", "art", "graphic", "creative", "photo", "studio"],
  "Business and money": ["business", "finance", "account", "bank", "sales", "office", "admin"],
  "Retail and customer service": ["retail", "cashier", "customer", "store", "sales associate", "shop"],
  "Food and restaurants": ["barista", "coffee", "cafe", "café", "restaurant", "cook", "server", "food", "kitchen", "bakery", "host"],
  "Sports and fitness": ["sport", "fitness", "gym", "coach", "lifeguard", "athletic", "recreation"],
  "Kids and teaching": ["tutor", "teach", "camp", "child", "kids", "school", "counselor", "nanny"],
  "Building and trades": ["construction", "electric", "plumb", "carpent", "weld", "hvac", "maintenance", "warehouse"],
  Science: ["lab", "science", "research", "engineer"],
  "Writing and media": ["writ", "media", "content", "social media", "editor", "video", "journal"],
  "Music and performing": ["music", "theater", "theatre", "performer", "sound", "stage"],
  Animals: ["animal", "pet", "vet", "dog", "kennel", "zoo"],
  "Outdoors and nature": ["park", "outdoor", "garden", "landscap", "nature", "trail"],
  "Law and government": ["law", "legal", "government", "city of", "public", "federal", "police", "fire"],
  "Cars and mechanics": ["auto", "car ", "mechanic", "tire", "vehicle"],
  "Travel and hospitality": ["hotel", "travel", "hospitality", "front desk", "event", "resort"],
  "Helping people": ["volunteer", "community", "nonprofit", "support", "care", "library"],
};
const TYPE_FROM_GOAL: Record<string, string> = { "Part-time job": "part", "Summer job": "summer", Internship: "intern", "Full-time job": "full" };
const norm = (s: string) => ` ${s.toLowerCase().replace(/\s+/g, " ")} `;

export function matchReasons(j: Listing, p: Partial<Profile> | null | undefined): Reason[] {
  if (!p) return [];
  const title = norm(j.title), all = norm(`${j.title} ${j.company} ${j.description}`), type = j.type.toLowerCase();
  const out: Reason[] = [];
  const add = (r: Reason) => { if (!out.some((x) => x.label.toLowerCase() === r.label.toLowerCase())) out.push(r); };
  for (const c of p.careers || []) if (c.length > 2 && title.includes(c.toLowerCase())) add({ label: c, kind: "career" });
  for (const g of p.looking_for || []) { const t = TYPE_FROM_GOAL[g]; if (t && (type.includes(t) || title.includes(t))) add({ label: g.replace(/ job$/, ""), kind: "type" }); }
  for (const i of p.interests || []) if ((INTEREST_WORDS[i] || []).some((w) => all.includes(w))) add({ label: i, kind: "interest" });
  for (const s of p.skills || []) if (s.length > 2 && all.includes(s.toLowerCase())) add({ label: s, kind: "skill" });
  const city = (p.location || "").split(",")[0].trim().toLowerCase();
  const said = (t: string) => out.some((r) => { const a = r.label.toLowerCase(), b = t.toLowerCase(); return a.includes(b) || b.includes(a) || a.split(/\W+/)[0] === b.split(/\W+/)[0]; });
  for (const t of Array.isArray(j.why) ? j.why : []) if (typeof t === "string" && t.trim() && !said(t)) add({ label: t.trim().slice(0, 30), kind: "fit" });
  if (j.remote) add({ label: "Remote", kind: "place" });
  else if (city && j.location.toLowerCase().includes(city)) add({ label: "Near you", kind: "place" });
  return out.slice(0, 6);
}

export const isStrongMatch = (reasons: Reason[]) => reasons.filter((r) => r.kind !== "place" && r.kind !== "fit").length >= 2;

/** How many more jobs Autopilot may prepare today. start_application() enforces the same limits. */
export function autopilotLeft(apps: Pick<Application, "auto" | "created_at">[], now = Date.now()): number {
  const today = apps.filter((a) => now - Date.parse(a.created_at) < 864e5);
  return Math.max(0, Math.min(LIMITS.pro.autopilot - today.filter((a) => a.auto).length, LIMITS.pro.apps - today.length));
}

/** The feed's best jobs, one per company, skipping companies already in the student's list. `fit` (0 to 100) comes from job_feed() and counts level and experience. */
export function autopilotPicks(feed: Listing[], mine: Pick<Job, "company">[], left: number): Listing[] {
  // "GRAEF", "Graef USA" and "Graef-USA, Inc." are one company. "Miami HEAT" and "Miami Nautique" are two.
  const name = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^the /, "") + " ";
  const taken = mine.map((j) => name(j.company));
  return feed.filter((l) => {
    const n = name(l.company);
    if ((l.fit ?? 0) < 50 || taken.some((t) => t.startsWith(n) || n.startsWith(t))) return false;
    taken.push(n); return true;
  }).slice(0, left);
}

export { companyHue } from "./company";
