"use client";
import { useCallback, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { usePopover } from "@/components/ui/popover";

interface Option<V extends string> { value: V; label: string; hint?: string }

export function Select<V extends string>({ value, onChange, options, id, placeholder = "Choose", disabled, className, "aria-label": ariaLabel }: {
  value: V | ""; onChange: (v: V) => void; options: readonly Option<V>[]; id?: string; placeholder?: string; disabled?: boolean; className?: string; "aria-label"?: string;
}) {
  const auto = useId(), listId = `${auto}-list`;
  const btn = useRef<HTMLButtonElement>(null), list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = useRef({ s: "", t: 0 });
  const sel = options.findIndex((o) => o.value === value);
  const close = useCallback(() => setOpen(false), []);
  usePopover(open, btn, list, close);

  const show = (i: number) => {
    setActive(i); setOpen(true);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  const move = (i: number) => {
    const n = Math.max(0, Math.min(options.length - 1, i));
    setActive(n);
    list.current?.querySelector<HTMLElement>(`[data-i="${n}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const pick = (i: number) => { const o = options[i]; if (o) onChange(o.value); setOpen(false); btn.current?.focus(); };
  const find = (ch: string) => {
    const now = Date.now(), t = typed.current;
    t.s = now - t.t > 600 ? ch : t.s + ch; t.t = now;
    const from = open ? active : Math.max(sel, 0), s = t.s.toLowerCase();
    const order = [...options.keys()].map((k) => (from + (t.s.length === 1 ? 1 : 0) + k) % options.length);
    return order.find((k) => options[k].label.toLowerCase().startsWith(s)) ?? -1;
  };

  const key = (e: React.KeyboardEvent) => {
    const k = e.key, start = sel < 0 ? 0 : sel;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(k)) { e.preventDefault(); show(start); }
      else if (k === "Home") { e.preventDefault(); show(0); }
      else if (k === "End") { e.preventDefault(); show(options.length - 1); }
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const i = find(k); if (i >= 0) onChange(options[i].value); }
      return;
    }
    if (k === "ArrowDown") { e.preventDefault(); if (e.altKey) pick(active); else move(active + 1); }
    else if (k === "ArrowUp") { e.preventDefault(); if (e.altKey) pick(active); else move(active - 1); }
    else if (k === "Home") { e.preventDefault(); move(0); }
    else if (k === "End") { e.preventDefault(); move(options.length - 1); }
    else if (k === "PageDown") { e.preventDefault(); move(active + 10); }
    else if (k === "PageUp") { e.preventDefault(); move(active - 10); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(active); }
    else if (k === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (k === "Tab") { pick(active); }
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const i = find(k); if (i >= 0) move(i); }
  };

  const cur = options[sel];
  return (
    <span className={`sel${open ? " open" : ""}${className ? " " + className : ""}`}>
      <button
        ref={btn} id={id} type="button" role="combobox" className="sel-btn" disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={ariaLabel}
        aria-activedescendant={open ? `${auto}-o${active}` : undefined}
        onClick={(e) => { e.preventDefault(); if (open) setOpen(false); else show(Math.max(sel, 0)); }}
        onKeyDown={key}
      >
        <span className={cur ? "sel-val" : "sel-val ph"}>{cur ? cur.label : placeholder}</span>
        <Icon name="downc" size={16} className="sel-chev" />
      </button>
      <ul
        ref={list} id={listId} role="listbox" popover="manual" className="sel-list" tabIndex={-1} aria-label={ariaLabel}
        onClick={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
      >
        {options.map((o, i) => (
          <li
            key={o.value} id={`${auto}-o${i}`} data-i={i} role="option" aria-selected={i === sel}
            className={`sel-opt${i === active ? " is-act" : ""}${i === sel ? " is-on" : ""}`}
            onPointerMove={() => i !== active && setActive(i)}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); pick(i); }}
          >
            <span className="sel-txt">{o.label}{o.hint && <small>{o.hint}</small>}</span>
            {i === sel && <Icon name="check" size={16} className="sel-tick" />}
          </li>
        ))}
      </ul>
    </span>
  );
}
