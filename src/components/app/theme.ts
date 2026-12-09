"use client";
import { useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reloadTo } from "@/lib/format";
import { isAccent, type Accent } from "@/lib/accents";

export type Theme = "auto" | "light" | "dark";
const listeners = new Set<() => void>();
const sub = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const get = (): Theme => { const t = document.documentElement.dataset.theme; return t === "light" || t === "dark" ? t : "auto"; };

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore(sub, get, () => "auto" as const);
  const set = (t: Theme) => {
    const root = document.documentElement;
    if (t === "auto") { delete root.dataset.theme; document.cookie = "jg-theme=; path=/; max-age=0; samesite=lax"; }
    else { root.dataset.theme = t; document.cookie = `jg-theme=${t}; path=/; max-age=31536000; samesite=lax`; }
    listeners.forEach((f) => f());
  };
  return [theme, set];
}

const getAccent = (): Accent => { const a = document.documentElement.dataset.accent; return isAccent(a) ? a : "green"; };

export function useAccent(): [Accent, (a: Accent) => void] {
  const accent = useSyncExternalStore(sub, getAccent, () => "green" as const);
  const set = (a: Accent) => {
    const root = document.documentElement;
    if (a === "green") { delete root.dataset.accent; document.cookie = "jg-accent=; path=/; max-age=0; samesite=lax"; }
    else { root.dataset.accent = a; document.cookie = `jg-accent=${a}; path=/; max-age=31536000; samesite=lax`; }
    listeners.forEach((f) => f());
  };
  return [accent, set];
}

export async function logOut(sb: SupabaseClient, everywhere = false) {
  await sb.auth.signOut({ scope: everywhere ? "global" : "local" }).catch(() => {});
  try { for (const k of Object.keys(localStorage)) if (/^jg-(thread|draft)/.test(k)) localStorage.removeItem(k); } catch {}
  reloadTo("/login");
}
