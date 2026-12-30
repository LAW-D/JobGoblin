"use client";
import { listChats } from "@/lib/chat/db";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { browserClient } from "@/lib/supabase/client";
import { effectivePlan } from "@/lib/plans";
import type { AdminStatus, Conversation, EffectivePlan, OwnerSettings, Pending, PlanRow, Profile, PublicConfig } from "@/lib/types";
import { reloadTo } from "@/lib/format";

interface Me { id: string; email: string; name: string }
interface MiniJob { id: string; title: string; company: string; status: string; logo_url?: string; company_site?: string }
export interface Initial {
  me: Me;
  profile: Profile | null | undefined;
  plan: Partial<PlanRow> | null;
  owner: OwnerSettings | null;
  admin: AdminStatus | null;
  pending: Pending;
  chats: Conversation[];
  config: PublicConfig;
  savedCount: number;
  recent: MiniJob[];
  hasResume: boolean;
  due: number;
}
interface Toast { id: number; text: string; action?: string; onAction?: () => void; key?: string }
interface Ask { title: string; body?: string; confirm?: string; danger?: boolean; input?: { label: string; value: string } }
type ApiResult<T> = { ok: boolean; status: number; data: T & { error?: string; code?: string; resetAt?: string } };

export interface Turn { conv: string | null; q: string; acc: string; done: boolean; tier: string; listeners: Set<() => void> }

interface Ctx extends Omit<Initial, "plan"> {
  sb: SupabaseClient;
  plan: EffectivePlan;
  setProfile: (p: Profile | null) => void;
  saveProfile: (patch: Partial<Profile>) => Promise<boolean>;
  loadPlan: () => Promise<void>;
  setOwner: (o: OwnerSettings | null) => void; setAdmin: (a: AdminStatus | null) => void; setPending: (p: Pending) => void;
  reloadOwner: () => Promise<void>;
  setChats: React.Dispatch<React.SetStateAction<Conversation[]>>; loadChats: () => Promise<void>;
  toasts: Toast[]; toast: (text: string, o?: { action?: string; onAction?: () => void; ms?: number; key?: string }) => void; dismiss: (id: number) => void;
  ask: (a: Ask) => Promise<string | boolean | null>; asking: (Ask & { resolve: (v: string | boolean | null) => void }) | null;
  api: <T = Record<string, unknown>>(path: string, body?: unknown) => Promise<ApiResult<T>>;
  dialog: string | null; openDialog: (name: string | null, arg?: unknown) => void; dialogArg: unknown;
  live: Map<string, Turn>;
  firstName: string;
  matches: number; setMatches: React.Dispatch<React.SetStateAction<number>>;
  setRecent: React.Dispatch<React.SetStateAction<MiniJob[]>>;
  setHasResume: (v: boolean) => void;
  due: number; setDue: (n: number) => void;
  busyApps: Set<string>; setBusyApps: React.Dispatch<React.SetStateAction<Set<string>>>;
}
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error("useApp outside AppProvider"); return c; };

export function AppProvider({ initial, children }: { initial: Initial; children: React.ReactNode }) {
  const sb = browserClient()!;
  const [profile, setProfile] = useState(initial.profile);
  const [planRow, setPlanRow] = useState(initial.plan);
  const [owner, setOwner] = useState(initial.owner);
  const [admin, setAdmin] = useState(initial.admin);
  const [pending, setPending] = useState(initial.pending);
  const [chats, setChats] = useState(initial.chats);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [asking, setAsking] = useState<Ctx["asking"]>(null);
  const [dialog, setDialog] = useState<string | null>(null);
  const [dialogArg, setDialogArg] = useState<unknown>(null);
  const [matches, setMatches] = useState(initial.savedCount);
  const [recent, setRecent] = useState(initial.recent);
  const [hasResume, setHasResume] = useState(initial.hasResume);
  const [due, setDue] = useState(initial.due);
  const [busyApps, setBusyApps] = useState<Set<string>>(new Set());
  const [live] = useState(() => new Map<string, Turn>());
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback<Ctx["toast"]>((text, o = {}) => {
    const id = ++seq.current;
    setToasts((t) => [...t.filter((x) => !o.key || x.key !== o.key).slice(-2), { id, text, action: o.action, onAction: o.onAction, key: o.key }]);
    setTimeout(() => dismiss(id), o.ms || (o.action ? 8000 : 4500));
  }, [dismiss]);
  const ask = useCallback<Ctx["ask"]>((a) => new Promise((resolve) => setAsking({ ...a, resolve: (v) => { setAsking(null); resolve(v); } })), []);

  const api = useCallback(async <T,>(path: string, body?: unknown): Promise<ApiResult<T>> => {
    try {
      const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      let data = {} as ApiResult<T>["data"];
      try { data = await r.json(); } catch {}
      if (r.status === 401) reloadTo(`/login?next=${encodeURIComponent(location.pathname)}`);
      return { ok: r.ok, status: r.status, data };
    } catch { return { ok: false, status: 0, data: { error: "No connection. Check your internet and try again." } as ApiResult<T>["data"] }; }
  }, []);

  const saveProfile = useCallback(async (patch: Partial<Profile>) => {
    const { data, error } = await sb.from("profiles").upsert({ user_id: initial.me.id, ...patch, updated_at: new Date().toISOString() }).select("*").single();
    if (error) { toast(["PGRST204", "42703"].includes(error.code) ? "That needs a quick database update. Ask the site owner to run supabase/all-in-one.sql." : "Couldn't save that. Try again."); return false; }
    setProfile(data as Profile); return true;
  }, [sb, initial.me.id, toast]);
  const loadPlan = useCallback(async () => { const { data, error } = await sb.from("plans").select("*").maybeSingle(); if (!error) setPlanRow(data); }, [sb]);
  const loadChats = useCallback(async () => {
    const list = await listChats(sb);
    if (list) setChats(list);
  }, [sb]);
  const reloadOwner = useCallback(async () => {
    const [o, a] = await Promise.all([sb.rpc("owner_settings"), sb.rpc("admin_status")]);
    const isOwner = !o.error && o.data?.owner ? (o.data as OwnerSettings) : null;
    setOwner(isOwner);
    setAdmin(!isOwner && !a.error && ["pending", "approved"].includes(a.data?.admin) ? (a.data as AdminStatus) : null);
    if (isOwner) { const p = await sb.rpc("owner_pending"); if (!p.error && p.data) setPending(p.data as Pending); }
  }, [sb]);
  const openDialog = useCallback((name: string | null, arg?: unknown) => { setDialogArg(arg ?? null); setDialog(name); }, []);

  const value = useMemo<Ctx>(() => ({
    ...initial, sb, profile, plan: effectivePlan(planRow), owner, admin, pending, chats,
    setProfile, saveProfile, loadPlan, setOwner, setAdmin, setPending, reloadOwner, setChats, loadChats,
    toasts, toast, dismiss, ask, asking, api, dialog, openDialog, dialogArg, live,
    firstName: initial.me.name.split(" ")[0] || "", matches, setMatches, recent, setRecent, hasResume, setHasResume, due, setDue, busyApps, setBusyApps,
  }), [matches, recent, hasResume, due, busyApps, initial, sb, profile, planRow, owner, admin, pending, chats, saveProfile, loadPlan, reloadOwner, loadChats, toasts, toast, dismiss, ask, asking, api, dialog, openDialog, dialogArg, live]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
