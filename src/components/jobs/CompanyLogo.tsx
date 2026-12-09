"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { companyHue, logoSources, monogram } from "@/lib/company";
import { Initials } from "@/components/ui/Initials";

const broken = new Set<string>();
const tints = new Map<string, number | null>();

function hueOf(img: HTMLImageElement): number | null {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 28;
    const x = c.getContext("2d", { willReadFrequently: true });
    if (!x) return null;
    x.drawImage(img, 0, 0, 28, 28);
    const px = x.getImageData(0, 0, 28, 28).data, bins = new Array(24).fill(0), sum = new Array(24).fill(0);
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 200) continue;
      const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      if (d < 0.08 || l < 0.1 || l > 0.93) continue;
      const s = d / (1 - Math.abs(2 * l - 1));
      if (s < 0.3) continue;
      let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
      const k = Math.floor(h / 15) % 24;
      bins[k] += s; sum[k] += h * s;
    }
    const best = bins.indexOf(Math.max(...bins));
    return bins[best] > 6 ? Math.round(sum[best] / bins[best]) : null;
  } catch { return null; }
}

export function CompanyLogo({ name, logo, site, className = "", onTint, eager }: {
  name: string; logo?: string | null; site?: string | null; className?: string; onTint?: (hue: number | null) => void; eager?: boolean;
}) {
  const all = logoSources(logo, site);
  const [failed, setFailed] = useState<string[]>([]);
  const list = all.filter((s) => !broken.has(s) && !failed.includes(s));
  const src = list[0];
  const img = useRef<HTMLImageElement>(null);
  const hue = companyHue(name);

  const fail = (s: string) => { broken.add(s); setFailed((f) => [...f, s]); };
  const loaded = (el: HTMLImageElement) => {
    if (!el.naturalWidth) return fail(el.currentSrc || src);
    if (!onTint) return;
    if (!tints.has(src)) tints.set(src, src.startsWith("/") ? hueOf(el) : null);
    onTint(tints.get(src) ?? null);
  };
  const settle = useEffectEvent((s: string | undefined) => {
    if (!s) { onTint?.(null); return; }
    const el = img.current;
    if (el?.complete) { if (el.naturalWidth) loaded(el); else fail(s); }
  });
  useEffect(() => { settle(src); }, [src]);

  return (
    <span className={`clogo${src ? " has" : ""} ${className}`} style={{ ["--h" as string]: hue } as React.CSSProperties}>
      {src ? <img ref={img} key={src} src={src} alt="" width={160} height={160} decoding="async" loading={eager ? "eager" : "lazy"} referrerPolicy="no-referrer"
        draggable={false} onLoad={(e) => loaded(e.currentTarget)} onError={() => fail(src)} />
        : <Initials text={monogram(name)} className="clogo-letter" />}
    </span>
  );
}
