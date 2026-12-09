"use client";
import type { Turn } from "../AppContext";
import type { AiErrorData } from "../plans";
import { reloadTo } from "@/lib/format";

export interface LiveTurn extends Turn {
  error?: { data: AiErrorData; status: number };
  consumed?: boolean;
  regen?: boolean;
  used?: string;
  stopped?: boolean;
  stop: () => void;
}

export function startTurn(live: Map<string, Turn>, o: { conv: string | null; q: string; tier: string; regenerate?: boolean; onDone: (t: LiveTurn) => void }): LiveTurn {
  const ctl = new AbortController();
  const T: LiveTurn = { conv: o.conv, q: o.q, acc: "", done: false, tier: o.tier, regen: !!o.regenerate, listeners: new Set(), stop: () => { if (!T.done) { T.stopped = true; ctl.abort(); } } };
  const key = o.conv || "new";
  live.set(key, T);
  const notify = () => T.listeners.forEach((f) => f());
  (async () => {
    try {
      const body = JSON.stringify(o.regenerate ? { tier: o.tier, conversationId: o.conv, regenerate: true } : { tier: o.tier, message: o.q, conversationId: o.conv });
      const send = () => fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctl.signal });
      let r = await send();
      if (!r.ok && ![400, 401, 402, 403, 413, 429].includes(r.status)) { await new Promise((z) => setTimeout(z, 800)); r = await send(); }
      if (!r.ok || !(r.headers.get("content-type") || "").startsWith("text/plain") || !r.body) {
        const data = await r.json().catch(() => ({}));
        if (r.status === 401) { reloadTo(`/login?next=${encodeURIComponent(location.pathname)}`); return; }
        throw Object.assign(new Error("failed"), { status: r.status, data });
      }
      T.used = r.headers.get("x-gobby-tier") || o.tier;
      notify();
      const rd = r.body.getReader(), dec = new TextDecoder();
      for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        T.acc += dec.decode(value, { stream: true });
        if (T.acc.trim() && !T.acc.startsWith("\u0000")) notify();
      }
      if (T.acc.startsWith("\u0000") || !T.acc.trim()) throw Object.assign(new Error("empty"), { status: 502, data: { error: "Gobby didn't answer that time. Try sending it again." } });
      T.acc = T.acc.trim();
    } catch (e) {
      if (T.stopped) { T.acc = T.acc.startsWith("\u0000") ? "" : T.acc.trim(); }
      else {
        const err = e as { status?: number; data?: AiErrorData };
        T.error = { status: err.status ?? 0, data: err.data || { error: "No connection. Check your internet and try again." } };
      }
    } finally {
      T.done = true; notify(); o.onDone(T);
      setTimeout(() => { if (live.get(key) === T) live.delete(key); }, 60_000);
    }
  })();
  return T;
}
