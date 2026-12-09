"use client";
import { useEffect, useEffectEvent, useLayoutEffect } from "react";

export function showPop(el: HTMLElement | null) {
  if (!el) return;
  try { if (typeof el.showPopover === "function" && !el.matches(":popover-open")) el.showPopover(); } catch {}
}
export function hidePop(el: HTMLElement | null) {
  if (!el) return;
  try { if (typeof el.hidePopover === "function" && el.matches(":popover-open")) el.hidePopover(); } catch {}
}

function place(anchor: HTMLElement, pop: HTMLElement, { gap = 6, match = true, align = "start" }: { gap?: number; match?: boolean; align?: "start" | "center" } = {}) {
  const a = anchor.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, m = 8;
  pop.style.position = "fixed";
  pop.style.margin = "0";
  if (match) pop.style.minWidth = `${Math.round(a.width)}px`;
  pop.style.maxWidth = `${vw - m * 2}px`;
  const below = vh - a.bottom - gap - m, above = a.top - gap - m;
  const h = pop.scrollHeight;
  const up = h > below && above > below;
  pop.style.maxHeight = `${Math.max(120, Math.floor(up ? above : below))}px`;
  const w = pop.offsetWidth;
  let left = align === "center" ? a.left + a.width / 2 - w / 2 : a.left;
  left = Math.min(Math.max(m, left), vw - m - w);
  pop.style.left = `${Math.round(left)}px`;
  if (up) { pop.style.top = "auto"; pop.style.bottom = `${Math.round(vh - a.top + gap)}px`; }
  else { pop.style.bottom = "auto"; pop.style.top = `${Math.round(a.bottom + gap)}px`; }
  pop.dataset.side = up ? "top" : "bottom";
}

export function usePopover(open: boolean, anchor: React.RefObject<HTMLElement | null>, pop: React.RefObject<HTMLElement | null>, close: () => void, opts?: Parameters<typeof place>[2]) {
  const placeNow = useEffectEvent(() => { if (anchor.current && pop.current) place(anchor.current, pop.current, opts); });
  useLayoutEffect(() => {
    const p = pop.current, a = anchor.current;
    if (!p || !a) return;
    if (!open) { hidePop(p); return; }
    showPop(p);
    placeNow();
    const re = () => placeNow();
    window.addEventListener("resize", re);
    window.addEventListener("scroll", re, true);
    return () => { window.removeEventListener("resize", re); window.removeEventListener("scroll", re, true); };
  }, [open, anchor, pop]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchor.current?.contains(t) || pop.current?.contains(t)) return;
      close();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [open, anchor, pop, close]);
}
