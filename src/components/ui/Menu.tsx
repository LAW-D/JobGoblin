"use client";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";

interface MenuItem { label: string; icon: IconName; onSelect?: () => void; href?: string; danger?: boolean }

export function RowMenu({ label, items, trigger }: { label: string; items: (MenuItem | false | null | undefined)[]; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const out = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", out);
    return () => document.removeEventListener("click", out);
  }, [open]);
  const keys = (e: React.KeyboardEvent) => {
    const it = [...(wrap.current?.querySelectorAll<HTMLElement>("[role=menuitem]") || [])], i = it.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { setOpen(false); btn.current?.focus(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); it[(i + (e.key === "ArrowDown" ? 1 : -1) + it.length) % it.length]?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
  const list = items.filter(Boolean) as MenuItem[];
  return (
    <div className="menuwrap" ref={wrap} onKeyDown={open ? keys : undefined}>
      <button ref={btn} className={trigger ? "btn sm primary" : "iconbtn"} aria-haspopup="menu" aria-expanded={open} aria-label={trigger ? undefined : label} onClick={() => setOpen(!open)}>
        {trigger || <Icon name="dots" />}
      </button>
      {open && (
        <div className="pop" role="menu" aria-label={label}>
          {list.map((m) => m.href
            ? <a key={m.label} role="menuitem" href={m.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><Icon name={m.icon} />{m.label}</a>
            : <button key={m.label} role="menuitem" className={m.danger ? "danger" : undefined} onClick={() => { setOpen(false); m.onSelect?.(); }}><Icon name={m.icon} />{m.label}</button>)}
        </div>
      )}
    </div>
  );
}
