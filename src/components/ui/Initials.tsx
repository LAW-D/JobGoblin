"use client";
import { useEffect, useRef, useState } from "react";

type Fit = { dx: number; dy: number };
type Ink = Pick<TextMetrics, "actualBoundingBoxLeft" | "actualBoundingBoxRight" | "actualBoundingBoxAscent" | "actualBoundingBoxDescent">;

export function inkOffset(m: Ink, px = 100): Fit {
  return {
    dx: -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2 / px,
    dy: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 / px,
  };
}

const SVG_STYLE = { display: "block", width: "100%", height: "100%", overflow: "visible" } as const;
const cache = new Map<string, Fit>();
let ctx: CanvasRenderingContext2D | null | undefined;

function measure(font: string, text: string): Fit | null {
  const key = font + "|" + text;
  const hit = cache.get(key);
  if (hit) return hit;
  if (ctx === undefined) ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.font = font;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(text);
  if (!m.actualBoundingBoxAscent && !m.actualBoundingBoxRight) return null;
  const fit = inkOffset(m, 100);
  cache.set(key, fit);
  return fit;
}

export function Initials({ text, className, label }: { text: string; className?: string; label?: string }) {
  const ref = useRef<SVGTextElement>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    const cs = getComputedStyle(el);
    const font = `${cs.fontStyle} ${cs.fontWeight} 100px ${cs.fontFamily}`;
    const run = () => { if (live) { const f = measure(font, text); if (f) setFit(f); } };
    const fonts = document.fonts;
    if (fonts) {
      fonts.load(font, text).then(run, run);
      fonts.ready.then(run, () => {});
    } else Promise.resolve().then(run);
    return () => { live = false; };
  }, [text]);
  return (
    <span className={`ini ${className ?? ""}`} aria-label={label} aria-hidden={label ? undefined : true} role={label ? "img" : undefined}>
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" style={SVG_STYLE}>
        <text
          ref={ref}
          x="50"
          y="50"
          dx={fit ? `${fit.dx.toFixed(4)}em` : undefined}
          dy={fit ? `${fit.dy.toFixed(4)}em` : "0.35em"}
          textAnchor={fit ? "start" : "middle"}
        >{text}</text>
      </svg>
    </span>
  );
}

export const initialsOf = (name: string, email = "") =>
  (name.trim() ? name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") : email[0] || "?").toUpperCase();
