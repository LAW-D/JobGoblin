"use client";
import { useCallback, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { usePopover } from "@/components/ui/popover";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (s: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => {
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
};
const DOW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function monthGrid(d: Date) {
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const start = addDays(first, -first.getDay());
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));
}

export function DateField({ value, onChange, id, placeholder = "Pick a date", clearable = true }: {
  value: string; onChange: (v: string) => void; id?: string; placeholder?: string; clearable?: boolean;
}) {
  const auto = useId(), dlgId = `${auto}-dlg`, headId = `${auto}-head`, valId = `${auto}-val`;
  const btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null), grid = useRef<HTMLTableElement>(null);
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<Date>(() => parseIso(value) ?? new Date());
  const close = useCallback(() => setOpen(false), []);
  usePopover(open, btn, pop, close, { match: false });

  const sel = parseIso(value), today = new Date();
  const same = (a: Date | null, b: Date) => !!a && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const focusDay = (d: Date) => {
    setFocus(d);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-d="${iso(d)}"]`)?.focus());
  };
  const openIt = () => { const d = parseIso(value) ?? new Date(); setOpen(true); focusDay(d); };
  const shut = () => { setOpen(false); btn.current?.focus(); };
  const pick = (d: Date) => { onChange(iso(d)); shut(); };

  const key = (e: React.KeyboardEvent) => {
    const k = e.key;
    let n: Date | null = null;
    if (k === "ArrowLeft") n = addDays(focus, -1);
    else if (k === "ArrowRight") n = addDays(focus, 1);
    else if (k === "ArrowUp") n = addDays(focus, -7);
    else if (k === "ArrowDown") n = addDays(focus, 7);
    else if (k === "Home") n = addDays(focus, -focus.getDay());
    else if (k === "End") n = addDays(focus, 6 - focus.getDay());
    else if (k === "PageUp") n = addMonths(focus, e.shiftKey ? -12 : -1);
    else if (k === "PageDown") n = addMonths(focus, e.shiftKey ? 12 : 1);
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(focus); return; }
    if (n) { e.preventDefault(); focusDay(n); }
  };
  const label = sel ? sel.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "";

  return (
    <span className={`datef${open ? " open" : ""}`} onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
      <button
        ref={btn} id={id} type="button" className="sel-btn" aria-haspopup="dialog" aria-expanded={open} aria-controls={dlgId} aria-describedby={valId}
        onClick={(e) => { e.preventDefault(); if (open) setOpen(false); else openIt(); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); openIt(); } }}
      >
        <Icon name="calendar" size={16} className="sel-ico" />
        <span id={valId} className={sel ? "sel-val" : "sel-val ph"}>{sel ? label : placeholder}</span>
      </button>
      <div
        ref={pop} id={dlgId} role="dialog" aria-modal="false" aria-labelledby={headId} popover="manual" className="cal"
        onClick={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut(); } }}
      >
        <div className="cal-head">
          <button type="button" className="iconbtn" onClick={() => focusDay(addMonths(focus, -1))}><Icon name="back" /><span className="vh">Previous month</span></button>
          <b id={headId} aria-live="polite">{focus.toLocaleDateString([], { month: "long", year: "numeric" })}</b>
          <button type="button" className="iconbtn" onClick={() => focusDay(addMonths(focus, 1))}><Icon name="chevron" /><span className="vh">Next month</span></button>
        </div>
        <table ref={grid} role="grid" aria-labelledby={headId} onKeyDown={key}>
          <thead><tr>{DOW.map((d, i) => <th key={d} scope="col" abbr={DOW_LONG[i]}>{d}</th>)}</tr></thead>
          <tbody>
            {monthGrid(focus).map((w, wi) => (
              <tr key={wi}>
                {w.map((d) => {
                  const out = d.getMonth() !== focus.getMonth(), on = same(sel, d), cur = same(focus, d);
                  return (
                    <td key={iso(d)} role="gridcell" aria-selected={on || undefined}>
                      <button
                        type="button" data-d={iso(d)} tabIndex={cur ? 0 : -1}
                        className={`cal-day${out ? " is-out" : ""}${on ? " is-on" : ""}${same(today, d) ? " is-today" : ""}`}
                        aria-label={d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                        aria-current={same(today, d) ? "date" : undefined}
                        onClick={() => pick(d)}
                      >{d.getDate()}</button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="cal-foot">
          <button type="button" className="btn quiet sm" onClick={() => pick(new Date())}>Today</button>
          {clearable && sel && <button type="button" className="btn quiet sm" onClick={() => { onChange(""); shut(); }}>Clear</button>}
        </div>
      </div>
    </span>
  );
}
