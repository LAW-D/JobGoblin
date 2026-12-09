export type Place = [name: string, state: string, lat: number, lon: number, pop: number];

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine",
  MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};
const BY_NAME = Object.fromEntries(Object.entries(STATE_NAMES).map(([k, v]) => [v.toLowerCase(), k]));

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^(saint|st\.?)\s+/, "st ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export const label = (p: Place) => `${p[0]}, ${p[1]}`;

export function splitQuery(q: string): { city: string; state: string } {
  const raw = q.trim();
  const comma = raw.lastIndexOf(",");
  if (comma > 0) {
    const st = raw.slice(comma + 1).trim();
    const code = st.length === 2 ? st.toUpperCase() : BY_NAME[st.toLowerCase()] || "";
    if (code && STATE_NAMES[code]) return { city: fold(raw.slice(0, comma)), state: code };
  }
  const words = raw.split(/\s+/);
  for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
    const tail = words.slice(-n).join(" ");
    const code = n === 1 && tail.length === 2 && STATE_NAMES[tail.toUpperCase()] ? tail.toUpperCase() : BY_NAME[tail.toLowerCase()];
    if (code) return { city: fold(words.slice(0, -n).join(" ")), state: code };
  }
  return { city: fold(raw), state: "" };
}

export function suggest(all: Place[], q: string, n = 6): Place[] {
  const { city, state } = splitQuery(q);
  if (city.length < 2) return [];
  const starts: Place[] = [], words: Place[] = [];
  for (const p of all) {
    if (state && p[1] !== state) continue;
    const f = fold(p[0]);
    if (f.startsWith(city)) starts.push(p); else if (f.includes(" " + city)) words.push(p);
    if (starts.length >= n) break;
  }
  return [...starts, ...words].slice(0, n);
}

export function find(all: Place[], text: string): Place | null {
  const { city, state } = splitQuery(text);
  if (!city) return null;
  return all.find((p) => fold(p[0]) === city && (!state || p[1] === state)) || null;
}

export function miles(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

export function nearest(all: Place[], lat: number, lon: number): Place | null {
  let best: Place | null = null, score = Infinity;
  for (const p of all) {
    const d = miles([lat, lon], [p[2], p[3]]);
    if (d > 60) continue;
    const s = d - Math.log10(p[4]) * 2;
    if (s < score) { score = s; best = p; }
  }
  return best;
}

let cache: Promise<Place[]> | null = null;
export function loadPlaces(): Promise<Place[]> {
  cache ??= fetch("/geo/places.json").then((r) => (r.ok ? r.json() : { places: [] })).then((d) => d.places as Place[]).catch(() => { cache = null; return []; });
  return cache;
}
