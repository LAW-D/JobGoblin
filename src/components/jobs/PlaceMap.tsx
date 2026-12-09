"use client";
import { useEffect, useState } from "react";
import type { Place } from "@/lib/geo";

type Geo = { paths: { d: string; key: string }[]; ring: string; dots: { x: number; y: number; name: string; big: boolean; label: boolean; anchor: "start" | "end" }[]; center: [number, number] };
const W = 400, H = 220, RING_MILES = 25;

let statesCache: Promise<GeoJSON.FeatureCollection> | null = null;
async function states() {
  statesCache ??= Promise.all([fetch("/geo/states.json").then((r) => r.json()), import("topojson-client")])
    .then(([topo, tj]) => tj.feature(topo, topo.objects.states) as unknown as GeoJSON.FeatureCollection)
    .catch((e) => { statesCache = null; throw e; });
  return statesCache;
}

async function draw(place: Place, all: Place[]): Promise<Geo> {
  const [fc, d3] = await Promise.all([states(), import("d3-geo")]);
  const [, , lat, lon] = place;
  const dLat = 0.55, dLon = (dLat / Math.cos((lat * Math.PI) / 180)) * (W / H);
  const box: GeoJSON.Feature = { type: "Feature", properties: {}, geometry: { type: "MultiPoint", coordinates: [[lon - dLon, lat - dLat], [lon + dLon, lat + dLat]] } };
  const proj = d3.geoMercator().fitExtent([[0, 0], [W, H]], box);
  const path = d3.geoPath(proj);
  const paths = fc.features.map((f, i) => ({ d: path(f) || "", key: String(f.id ?? i) })).filter((p) => p.d);
  const ring = path(d3.geoCircle().center([lon, lat]).radius(RING_MILES / 69.05)()) || "";
  const center = proj([lon, lat]) as [number, number];
  const near = all.filter((p) => p !== place && Math.abs(p[2] - lat) < dLat && Math.abs(p[3] - lon) < dLon).slice(0, 14);
  const placed: { x: number; y: number }[] = [];
  const dots = near.map((p, i) => {
    const [x, y] = proj([p[3], p[2]]) as [number, number];
    const clearOfPin = Math.abs(x - center[0]) > 64 || y - center[1] > 14 || center[1] - y > 44;
    const far = clearOfPin && placed.every((q) => Math.abs(q.x - x) > 80 || Math.abs(q.y - y) > 16);
    const label = i < 6 && far && x > 20 && x < W - 20 && y > 14 && y < H - 8;
    if (label) placed.push({ x, y });
    return { x, y, name: p[0], big: p[4] > 100000, label, anchor: (x > W * 0.7 ? "end" : "start") as "start" | "end" };
  });
  return { paths, ring, dots, center };
}

export function PlaceMap({ place, all, className = "" }: { place: Place | null; all: Place[]; className?: string }) {
  const [geo, setGeo] = useState<{ key: string; g: Geo } | null>(null);
  const [failed, setFailed] = useState(false);
  const key = place ? `${place[0]}|${place[1]}` : "";
  useEffect(() => {
    if (!place) return;
    let live = true;
    draw(place, all).then((g) => { if (live) { setGeo({ key, g }); setFailed(false); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [key, place, all]);

  if (!place) return <div className={`pmap empty ${className}`}><span>Pick a US city to see it on the map.</span></div>;
  if (failed) return <div className={`pmap empty ${className}`}><span>The map couldn&apos;t load. Your city is still saved.</span></div>;
  const g = geo?.key === key ? geo.g : null;
  return (
    <figure className={`pmap ${className}`} aria-label={`Map of the area around ${place[0]}, ${place[1]}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" role="img" aria-hidden="true">
        <rect className="pm-water" width={W} height={H} />
        {g && <>
          <g className="pm-land">{g.paths.map((p) => <path key={p.key} d={p.d} />)}</g>
          <path className="pm-ring" d={g.ring} />
          <g className="pm-towns">
            {g.dots.map((d) => <circle key={d.name + d.x} cx={d.x} cy={d.y} r={d.big ? 3.4 : 2.4} />)}
            {g.dots.filter((d) => d.label).map((d) => <text key={d.name + d.x} x={d.x + (d.anchor === "end" ? -7 : 7)} y={d.y + 4} textAnchor={d.anchor}>{d.name}</text>)}
          </g>
          <g className="pm-pin" transform={`translate(${g.center[0]} ${g.center[1]})`}>
            <circle className="pm-pulse" r="14" />
            <path d="M0 0c-7-9-11-14-11-19a11 11 0 0 1 22 0c0 5-4 10-11 19z" transform="translate(0 -2)" />
            <circle cy="-21" r="4.2" className="pm-pin-dot" />
          </g>
        </>}
      </svg>
      <figcaption>Jobs in and around {place[0]}, plus remote jobs</figcaption>
    </figure>
  );
}
