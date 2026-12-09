import { useId } from "react";
import type { Scene } from "@/lib/company";

const W = (o: number) => ({ fill: "#fff", fillOpacity: o });

function Cafe() {
  return <>
    <g className="k1" opacity=".55">{[300, 372, 438].map((x) => <rect key={x} x={x - 1} y="0" width="2" height="44" />)}</g>
    {[300, 372, 438].map((x) => <g key={x}><path className="k4" d={`M${x - 17} 60a17 17 0 0 1 34 0z`} /><circle cx={x} cy="68" r="22" className="gold" opacity=".22" /></g>)}
    <rect x="236" y="80" width="236" height="5" rx="2" className="k3" opacity=".7" />
    {[248, 268, 292, 452].map((x, i) => <rect key={x} x={x} y={80 - [18, 24, 14, 20][i]} width={[14, 18, 12, 14][i]} height={[18, 24, 14, 20][i]} rx="3" className={i % 2 ? "k4" : "k3"} opacity=".8" />)}
    <rect x="322" y="98" width="96" height="58" rx="10" className="k2" />
    <rect x="322" y="98" width="96" height="14" rx="7" className="k3" />
    <rect x="338" y="120" width="18" height="10" rx="3" className="k1" /><rect x="384" y="120" width="18" height="10" rx="3" className="k1" />
    <rect x="341" y="138" width="12" height="14" rx="2" style={W(.92)} /><rect x="387" y="138" width="12" height="14" rx="2" style={W(.92)} />
    <path d="M347 92c-6-8 6-12 0-20M393 92c-6-8 6-12 0-20" stroke="#fff" strokeOpacity=".5" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <rect x="170" y="34" width="60" height="70" rx="6" className="k1" opacity=".85" />
    {[48, 60, 72, 84].map((y, i) => <rect key={y} x="180" y={y} width={[40, 30, 36, 24][i]} height="4" rx="2" style={W(.4)} />)}
    <rect x="0" y="156" width="480" height="44" className="k1" /><rect x="0" y="152" width="480" height="6" className="k3" />
    <rect x="440" y="138" width="16" height="16" rx="3" style={W(.9)} /><path d="M456 142h4a4 4 0 0 1 0 8h-4" stroke="#fff" strokeOpacity=".9" strokeWidth="2.5" fill="none" />
  </>;
}
function Shop() {
  const shelf = (y: number, items: [number, number, number, string][]) => <g>
    {items.map(([x, w, h, c], i) => <rect key={i} x={x} y={y - h} width={w} height={h} rx="3" className={c} />)}
    <rect x="236" y={y} width="236" height="6" rx="2" className="k1" />
  </g>;
  return <>
    <rect x="236" y="10" width="236" height="190" className="k2" opacity=".55" />
    {shelf(58, [[248, 22, 30, "k4"], [274, 22, 24, "k3"], [300, 16, 34, "gold"], [322, 30, 20, "k4"], [360, 22, 30, "k3"], [388, 18, 26, "k4"], [414, 26, 34, "gold"], [446, 18, 22, "k3"]])}
    {shelf(108, [[246, 30, 26, "k3"], [282, 18, 34, "k4"], [306, 24, 22, "gold"], [338, 18, 30, "k4"], [362, 30, 24, "k3"], [398, 20, 34, "k4"], [424, 18, 26, "k3"], [448, 18, 30, "gold"]])}
    {shelf(158, [[250, 36, 34, "k4"], [292, 28, 26, "k3"], [326, 36, 38, "gold"], [368, 26, 30, "k4"], [400, 34, 26, "k3"], [440, 26, 36, "k4"]])}
    <path d="M176 112h44l-5 58h-34z" className="k4" /><path d="M186 112v-8a12 12 0 0 1 24 0v8" stroke="currentColor" className="k4s" strokeWidth="4" fill="none" />
    <g transform="rotate(-8 196 40)"><rect x="166" y="26" width="62" height="30" rx="8" className="gold" /><circle cx="176" cy="41" r="4" className="k1" /><rect x="186" y="37" width="34" height="8" rx="4" style={W(.75)} /></g>
    <rect x="0" y="176" width="480" height="24" className="k1" />
  </>;
}
function Tech() {
  return <>
    <g style={W(.14)}>{Array.from({ length: 6 }, (_, r) => Array.from({ length: 10 }, (_, c) => <circle key={r * 10 + c} cx={150 + c * 34} cy={18 + r * 30} r="1.6" />))}</g>
    <rect x="252" y="30" width="176" height="114" rx="12" className="k1" />
    <rect x="262" y="40" width="156" height="94" rx="6" className="k2" />
    {[[274, 54, 60, "gold"], [342, 54, 40, "k4"], [286, 70, 80, "k3"], [286, 86, 52, "k4"], [346, 86, 44, "gold"], [286, 102, 70, "k3"], [274, 118, 36, "k4"]].map(([x, y, w, c], i) =>
      <rect key={i} x={x as number} y={y as number} width={w as number} height="7" rx="3.5" className={c as string} />)}
    <rect x="330" y="144" width="20" height="18" className="k1" /><rect x="304" y="160" width="72" height="7" rx="3.5" className="k1" />
    <path d="M200 74l-16 16 16 16M226 74l16 16-16 16" stroke="#fff" strokeOpacity=".45" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M444 166h28l-4 22h-20z" className="k3" />
    <g className="k4">{[[458, 150, -30], [446, 140, -60], [466, 138, 20], [456, 128, -10]].map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx="7" ry="16" transform={`rotate(${r} ${x} ${y})`} />)}</g>
    <rect x="0" y="182" width="480" height="18" className="k1" />
  </>;
}
function Health() {
  return <>
    <circle cx="360" cy="92" r="74" className="k2" /><circle cx="360" cy="92" r="56" className="k3" opacity=".35" />
    <rect x="344" y="52" width="32" height="80" rx="9" style={W(.95)} /><rect x="320" y="76" width="80" height="32" rx="9" style={W(.95)} />
    <path d="M150 168h120l12-26 16 48 14-60 14 52 10-14h144" stroke="currentColor" className="k4s" strokeWidth="5" fill="none" strokeLinejoin="round" strokeLinecap="round" />
    <g transform="rotate(35 452 40)"><rect x="436" y="30" width="34" height="16" rx="8" className="gold" /><rect x="453" y="30" width="17" height="16" rx="0" className="k4" /><rect x="436" y="30" width="34" height="16" rx="8" fill="none" stroke="#fff" strokeOpacity=".3" /></g>
    {[[230, 40], [270, 120], [452, 150], [214, 100]].map(([x, y], i) => <path key={i} d={`M${x - 6} ${y}h12M${x} ${y - 6}v12`} stroke="#fff" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />)}
  </>;
}
function School() {
  const books: [number, number, number, string][] = [[0, 14, 52, "k4"], [16, 10, 46, "gold"], [28, 16, 56, "k3"], [46, 12, 44, "k4"], [60, 18, 52, "k1"], [80, 10, 40, "gold"], [92, 14, 54, "k3"], [108, 20, 48, "k4"], [130, 12, 56, "k3"], [144, 14, 44, "gold"], [160, 16, 50, "k4"], [178, 12, 46, "k1"], [192, 16, 54, "k3"]];
  return <>
    <rect x="252" y="16" width="220" height="164" rx="6" className="k1" opacity=".7" />
    {[76, 146].map((base, r) => <g key={base}>
      {books.map(([x, w, h, c], i) => (r === 1 && i % 5 === 2) ? <rect key={i} x={262 + x} y={base - h + 8} width={w} height={h - 8} rx="2" className={c} transform={`rotate(-12 ${262 + x} ${base})`} /> : <rect key={i} x={262 + x} y={base - h} width={w} height={h} rx="2" className={c} />)}
      <rect x="256" y={base} width="212" height="6" className="k3" />
    </g>)}
    <g transform="rotate(-30 190 120)"><rect x="140" y="112" width="96" height="14" rx="3" className="gold" /><path d="M236 112l18 7-18 7z" className="k4" /><rect x="132" y="112" width="12" height="14" rx="3" className="k4" /></g>
    <circle cx="200" cy="52" r="16" className="k3" /><path d="M200 36c2-8 8-10 12-10" stroke="#fff" strokeOpacity=".6" strokeWidth="3" fill="none" strokeLinecap="round" />
    <rect x="0" y="184" width="480" height="16" className="k1" />
  </>;
}
function Outdoors() {
  const tree = (x: number, y: number, s: number) => <path key={x} d={`M${x} ${y - 46 * s}l${16 * s} ${30 * s}h${-7 * s}l${12 * s} ${20 * s}h${-42 * s}l${12 * s} ${-20 * s}h${-7 * s}z`} className="k1" />;
  return <>
    <circle cx="392" cy="58" r="40" className="gold" opacity=".25" /><circle cx="392" cy="58" r="26" className="gold" />
    <path d="M120 150c60-50 110-60 170-30s110 10 190-40v120H120z" className="k3" opacity=".55" />
    <path d="M0 168c90-36 170-40 250-14s150 12 230-22v68H0z" className="k2" />
    {tree(286, 156, 1)}{tree(318, 150, .8)}{tree(436, 132, 1.1)}{tree(462, 130, .75)}
    <rect x="0" y="176" width="480" height="24" className="k4" opacity=".55" />
    <path d="M180 186q12-6 24 0t24 0t24 0M300 192q12-6 24 0t24 0t24 0t24 0" stroke="#fff" strokeOpacity=".7" strokeWidth="3" fill="none" strokeLinecap="round" />
  </>;
}
function Office() {
  return <>
    <rect x="262" y="14" width="200" height="124" rx="6" className="k4" opacity=".3" />
    <g className="k1" opacity=".6"><rect x="360" y="14" width="5" height="124" /><rect x="262" y="74" width="200" height="5" /></g>
    {[[278, 92, 20, 46], [302, 62, 24, 76], [330, 100, 18, 38], [372, 84, 22, 54], [398, 50, 26, 88], [428, 96, 20, 42]].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} className="k2" opacity=".55" />)}
    <rect x="170" y="30" width="56" height="58" rx="6" style={W(.9)} /><rect x="170" y="30" width="56" height="14" rx="6" className="gold" />
    <g className="k2" opacity=".55">{[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => <rect key={r * 4 + c} x={178 + c * 11} y={52 + r * 11} width="7" height="7" rx="1.5" />))}</g>
    <rect x="236" y="150" width="244" height="8" rx="3" className="k3" />
    <path d="M300 150l6-26h56l6 26z" className="k1" /><rect x="296" y="148" width="76" height="4" rx="2" className="k4" />
    <path d="M440 150v-20h22v20z" className="gold" />
    <g className="k4">{[[446, 116, -25], [456, 112, 15], [451, 104, 0]].map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx="6" ry="14" transform={`rotate(${r} ${x} ${y})`} />)}</g>
    <rect x="0" y="182" width="480" height="18" className="k1" />
  </>;
}
function Warehouse() {
  const box = (x: number, y: number, w: number, h: number, c: string) => <g key={`${x}-${y}`}><rect x={x} y={y - h} width={w} height={h} rx="2" className={c} /><rect x={x + w / 2 - 3} y={y - h} width="6" height={h} style={W(.35)} /></g>;
  return <>
    {[250, 356, 462].map((x) => <rect key={x} x={x} y="14" width="8" height="164" className="k1" />)}
    {[64, 120].map((y) => <rect key={y} x="250" y={y} width="220" height="7" className="gold" />)}
    {[box(262, 64, 38, 30, "k4"), box(304, 64, 40, 40, "k3"), box(366, 64, 44, 32, "k3"), box(414, 64, 40, 44, "k4"),
      box(262, 120, 44, 36, "k3"), box(310, 120, 36, 28, "k4"), box(368, 120, 38, 40, "k4"), box(410, 120, 46, 30, "k3")]}
    <rect x="128" y="104" width="84" height="56" rx="6" className="k4" /><path d="M212 120h26l16 20v20h-42z" className="k3" />
    <rect x="222" y="126" width="16" height="12" rx="2" className="k1" opacity=".6" />
    {[150, 230].map((x) => <g key={x}><circle cx={x} cy="166" r="12" className="k1" /><circle cx={x} cy="166" r="5" style={W(.7)} /></g>)}
    <rect x="0" y="178" width="480" height="22" className="k1" />
    <path d="M0 190h480" stroke="currentColor" className="golds" strokeWidth="3" strokeDasharray="18 14" />
  </>;
}
function Studio() {
  return <>
    <path d="M150 150c50-70 120-90 170-40s90 30 160-30" stroke="currentColor" className="k3s" strokeWidth="26" fill="none" strokeLinecap="round" opacity=".5" />
    <path d="M330 40c60-20 130 6 130 54 0 30-30 34-48 28-14-5-24 6-18 18 6 14-18 26-46 18-46-12-72-90-18-118z" className="k4" />
    <circle cx="372" cy="68" r="11" className="gold" /><circle cx="410" cy="62" r="10" className="k1" /><circle cx="440" cy="82" r="10" className="k3" /><circle cx="356" cy="104" r="10" className="k2" />
    <g transform="rotate(38 260 70)"><rect x="200" y="64" width="100" height="10" rx="5" className="k1" /><path d="M300 62h14q16 7 0 14h-14z" className="gold" /></g>
    <rect x="206" y="128" width="62" height="44" rx="8" className="k1" /><rect x="220" y="120" width="20" height="10" rx="3" className="k1" />
    <circle cx="237" cy="150" r="14" className="k3" /><circle cx="237" cy="150" r="7" className="k1" />
    <path d="M454 136v34a8 8 0 1 1-4-7v-21l18-5v26a8 8 0 1 1-4-7v-17z" style={W(.6)} />
  </>;
}
function City() {
  const b: [number, number, number][] = [[160, 70, 34], [198, 100, 28], [230, 44, 40], [274, 86, 30], [308, 26, 44], [356, 70, 36], [396, 50, 30], [430, 90, 50]];
  return <>
    <circle cx="420" cy="44" r="22" className="gold" opacity=".85" />
    {b.map(([x, top, w], i) => <rect key={i} x={x - 18} y={top + 24} width={w} height={200} className="k2" opacity=".5" />)}
    {b.map(([x, top, w], i) => <g key={i}>
      <rect x={x} y={top + 40} width={w} height={200} className="k1" />
      {Array.from({ length: Math.floor((150 - top) / 18) }, (_, r) => Array.from({ length: Math.max(1, Math.floor((w - 8) / 12)) }, (_, c) =>
        <rect key={r * 9 + c} x={x + 6 + c * 12} y={top + 50 + r * 18} width="6" height="8" rx="1" className={(r + c + i) % 3 ? "k3" : "gold"} opacity={(r * 7 + c * 3 + i) % 4 ? .35 : .9} />))}
    </g>)}
  </>;
}

const DRAW: Record<Scene, () => React.JSX.Element> = { cafe: Cafe, shop: Shop, tech: Tech, health: Health, school: School, outdoors: Outdoors, office: Office, warehouse: Warehouse, studio: Studio, city: City };

export function Banner({ scene, className = "" }: { scene: Scene; className?: string }) {
  const id = useId().replace(/:/g, "");
  const Draw = DRAW[scene] || City;
  return (
    <svg className={`bn ${className}`} viewBox="0 0 480 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2=".6" y2="1"><stop offset="0" className="s1" /><stop offset="1" className="s2" /></linearGradient>
        <radialGradient id={`r${id}`} cx=".15" cy=".1" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="480" height="200" fill={`url(#g${id})`} />
      <rect width="480" height="200" fill={`url(#r${id})`} />
      <Draw />
    </svg>
  );
}
