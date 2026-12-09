"use client";
import { useRef } from "react";

type Opt<T extends string> = { id: T; label: string; swatch?: string };

export function Radios<T extends string>({ value, onChange, options, labelledBy, className, swatches }: { value: T; onChange: (v: T) => void; options: readonly Opt<T>[]; labelledBy: string; className: string; swatches?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const pick = (i: number) => {
    const n = options.length, o = options[(i + n) % n];
    onChange(o.id);
    box.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[(i + n) % n]?.focus();
  };
  return (
    <div ref={box} className={className} role="radiogroup" aria-labelledby={labelledBy}
      onKeyDown={(e) => {
        const at = options.findIndex((o) => o.id === value);
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (step) { e.preventDefault(); pick(at + step); }
        else if (e.key === "Home") { e.preventDefault(); pick(0); }
        else if (e.key === "End") { e.preventDefault(); pick(options.length - 1); }
      }}>
      {options.map((o) => {
        const on = o.id === value;
        return swatches
          ? <button key={o.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className="swatch" style={{ ["--sw" as string]: o.swatch } as React.CSSProperties} aria-label={o.label} title={o.label} onClick={() => onChange(o.id)} />
          : <button key={o.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => onChange(o.id)}>{o.label}</button>;
      })}
    </div>
  );
}
