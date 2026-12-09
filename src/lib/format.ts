export const greeting = (h = new Date().getHours()) => (h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");

export function ago(iso: string, now = Date.now()): string {
  const s = (now - Date.parse(iso)) / 1e3, m = Math.round(s / 60), h = Math.round(s / 3600);
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${m} minute${m === 1 ? "" : "s"} ago`;
  if (s < 86400) return `${h} hour${h === 1 ? "" : "s"} ago`;
  if (s < 172800) return "yesterday";
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}

export function postedAgo(iso: string, now = Date.now()): string {
  const days = Math.floor((now - Date.parse(iso)) / 864e5);
  if (!Number.isFinite(days) || days < 0) return "";
  if (days === 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  return days < 30 ? `Posted ${days} days ago` : "Posted over a month ago";
}

export function clock(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + (d.toDateString() !== new Date().toDateString() ? " tomorrow" : "");
}
export const shortDay = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
export const dateOnly = (d: string) => new Date(d + "T12:00:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
export const when = (d: string) => new Date(d).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const money = (cents: number) => ((+cents || 0) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export const safeUrl = (u: string | null | undefined, httpsOnly = false) => (u && (httpsOnly ? /^https:\/\//i : /^https?:\/\//i).test(u) ? u : "");
export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const shortId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random())).replace(/-/g, "").slice(0, 10);

export function reloadTo(path: string) { window.location.href = path; }

export const noEmDash = (s: string) => s.replace(/^[ \t]*\u2014[ \t]*/gm, "").replace(/[ \t]*\u2014[ \t]*(?=\S)/g, ", ").replace(/[ \t]*\u2014/g, "");
