"use client";
import { useEffect } from "react";
import { hidePop, showPop } from "@/components/ui/popover";

const DELAY = 450;

function adopt(el: HTMLElement) {
  const t = el.getAttribute("title");
  if (t == null) return el.dataset.tip || null;
  el.removeAttribute("title");
  if (!t.trim()) return null;
  el.dataset.tip = t;
  const named = el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby") || (el.textContent || "").trim().length > 0 || el.querySelector("img[alt]:not([alt=''])");
  if (!named) el.setAttribute("aria-label", t);
  else if (!el.hasAttribute("aria-description") && el.getAttribute("aria-label") !== t && !(el.textContent || "").includes(t)) el.setAttribute("aria-description", t);
  return t;
}

function place(tip: HTMLElement, a: HTMLElement) {
  const r = a.getBoundingClientRect(), vw = document.documentElement.clientWidth, m = 8, gap = 8;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let top = r.top - h - gap;
  if (top < m) top = r.bottom + gap;
  const left = Math.min(Math.max(m, r.left + r.width / 2 - w / 2), vw - w - m);
  tip.style.top = `${Math.round(top)}px`;
  tip.style.left = `${Math.round(left)}px`;
}

export function Polish() {
  useEffect(() => {
    const el = document.createElement("div");
    el.className = "tip";
    el.setAttribute("role", "tooltip");
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("popover", "manual");
    let timer = 0, cur: HTMLElement | null = null, host: HTMLElement | null = null;

    const mount = (a: HTMLElement) => {
      const dlg = a.closest("dialog[open]") as HTMLElement | null;
      const want = dlg || document.body;
      if (host !== want) { want.appendChild(el); host = want; }
    };
    const show = (a: HTMLElement, now: boolean) => {
      const text = adopt(a);
      clearTimeout(timer);
      if (!text) return;
      cur = a;
      timer = window.setTimeout(() => {
        if (cur !== a || !a.isConnected) return;
        mount(a);
        el.textContent = text;
        showPop(el);
        el.classList.add("show");
        place(el, a);
      }, now ? 0 : DELAY);
    };
    const hide = () => { clearTimeout(timer); cur = null; el.classList.remove("show"); hidePop(el); };
    const target = (e: Event) => (e.target as Element | null)?.closest?.("[title],[data-tip]") as HTMLElement | null;

    const over = (e: PointerEvent) => { if (e.pointerType === "touch") return; const a = target(e); if (a && a !== cur) show(a, false); else if (!a && cur) hide(); };
    const out = (e: PointerEvent) => { if (cur && !cur.contains(e.relatedTarget as Node | null)) hide(); };
    const focus = (e: FocusEvent) => { const a = target(e); if (a && (e.target as Element).matches(":focus-visible")) show(a, true); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && cur) hide(); };
    const down = () => hide();

    document.addEventListener("pointerover", over, true);
    document.addEventListener("pointerout", out, true);
    document.addEventListener("focusin", focus, true);
    document.addEventListener("focusout", hide, true);
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("scroll", hide, true);

    const grows = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");
    const grow = (e: Event) => {
      const t = e.target as HTMLTextAreaElement;
      if (grows || t.tagName !== "TEXTAREA" || t.style.height && t.dataset.grow !== "1") return;
      t.dataset.grow = "1";
      t.style.height = "auto";
      t.style.height = `${t.scrollHeight + 2}px`;
    };
    document.addEventListener("input", grow, true);

    return () => {
      clearTimeout(timer);
      el.remove();
      document.removeEventListener("pointerover", over, true);
      document.removeEventListener("pointerout", out, true);
      document.removeEventListener("focusin", focus, true);
      document.removeEventListener("focusout", hide, true);
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("scroll", hide, true);
      document.removeEventListener("input", grow, true);
    };
  }, []);
  return null;
}
