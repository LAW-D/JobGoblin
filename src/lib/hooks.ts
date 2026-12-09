"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { greeting } from "./format";

const noop = () => () => {};

export const useGreeting = () => useSyncExternalStore(noop, () => greeting(), () => "Hello");

export function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => { const m = matchMedia("(prefers-reduced-motion: reduce)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true,
  );
}

const EVT = "jg-storage";
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
export function useLocalStorage<T extends string>(key: string, fallback: T, allowed?: readonly T[]): [T, (v: T | null) => void] {
  const value = useSyncExternalStore(
    (cb) => { window.addEventListener(EVT, cb); window.addEventListener("storage", cb); return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); }; },
    () => read(key),
    () => null,
  );
  const set = useCallback((v: T | null) => {
    try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch {}
    window.dispatchEvent(new Event(EVT));
  }, [key]);
  const ok = value !== null && (!allowed || allowed.includes(value as T));
  return [ok ? (value as T) : fallback, set];
}

export function useEdgeFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edge, setEdge] = useState("");
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const f = () => setEdge(`${el.scrollLeft > 2 ? " fl" : ""}${el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? " fr" : ""}`);
    f(); el.addEventListener("scroll", f, { passive: true });
    const ro = new ResizeObserver(f); ro.observe(el);
    return () => { el.removeEventListener("scroll", f); ro.disconnect(); };
  }, []);
  return [ref, "edgefade" + edge] as const;
}
