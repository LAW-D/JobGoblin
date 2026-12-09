"use client";
import { Icon } from "@/components/ui/Icon";

export function NumberField({ value, onChange, min, max, step = 1, id, label }: {
  value: number; onChange: (n: number) => void; min: number; max: number; step?: number; id?: string; label?: string;
}) {
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n)));
  const set = (n: number) => onChange(clamp(n));
  return (
    <span className="numf">
      <button type="button" tabIndex={-1} aria-hidden="true" disabled={value <= min} onClick={(e) => { e.preventDefault(); set(value - step); }}><Icon name="minus" size={16} /></button>
      <input
        id={id} type="text" inputMode="numeric" role="spinbutton" aria-label={label}
        aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        value={String(value)}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, ""); if (d) onChange(Math.min(max, +d)); }}
        onBlur={() => set(value)}
        onKeyDown={(e) => {
          const k = e.key;
          if (k === "ArrowUp") { e.preventDefault(); set(value + step); }
          else if (k === "ArrowDown") { e.preventDefault(); set(value - step); }
          else if (k === "PageUp") { e.preventDefault(); set(value + step * 5); }
          else if (k === "PageDown") { e.preventDefault(); set(value - step * 5); }
          else if (k === "Home") { e.preventDefault(); set(min); }
          else if (k === "End") { e.preventDefault(); set(max); }
        }}
      />
      <button type="button" tabIndex={-1} aria-hidden="true" disabled={value >= max} onClick={(e) => { e.preventDefault(); set(value + step); }}><Icon name="plus" size={16} /></button>
    </span>
  );
}
