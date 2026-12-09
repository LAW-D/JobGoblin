export type Msg = { role: "user" | "assistant"; content: string };
export const MAX_MESSAGE = 30_000;
const MAX_HISTORY = 120_000;

export function tidyHistory(list: Msg[]): Msg[] {
  const merged = list.filter((m) => m.content.trim()).reduce<Msg[]>((a, m) => {
    if (a.length && a[a.length - 1].role === m.role) a[a.length - 1] = { role: m.role, content: a[a.length - 1].content + "\n\n" + m.content };
    else a.push({ ...m });
    return a;
  }, []);
  while (merged.length > 1 && merged.reduce((s, m) => s + m.content.length, 0) > MAX_HISTORY) merged.shift();
  while (merged.length && merged[0].role !== "user") merged.shift();
  return merged;
}

export type IdMsg = Msg & { id?: number };
export const DIGEST_AT = 60_000;
export const KEEP_RECENT = 36_000;

export function splitForDigest<T extends IdMsg>(list: T[], digestUpto = 0): { old: T[]; recent: T[]; covered: number } {
  const total = list.reduce((s, m) => s + m.content.length, 0);
  const fresh = list.filter((m) => !m.id || m.id > digestUpto);
  if (total <= DIGEST_AT && fresh.length === list.length) return { old: [], recent: list, covered: digestUpto };
  let chars = 0, cut = fresh.length;
  while (cut > 0 && chars + fresh[cut - 1].content.length <= KEEP_RECENT) { chars += fresh[cut - 1].content.length; cut--; }
  if (cut === fresh.length) cut = fresh.length - 1;
  while (cut < fresh.length - 1 && fresh[cut].role !== "user") cut++;
  const old = total > DIGEST_AT ? fresh.slice(0, cut) : [];
  const recent = total > DIGEST_AT ? fresh.slice(cut) : fresh;
  const covered = old.length ? Math.max(digestUpto, ...old.map((m) => m.id || 0)) : digestUpto;
  return { old, recent, covered };
}
