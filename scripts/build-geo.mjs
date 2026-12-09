import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const cities = require("all-the-cities");
const out = new URL("../public/geo/", import.meta.url);
mkdirSync(out, { recursive: true });

const seen = new Map();
for (const c of cities) {
  if (c.country !== "US" || c.population < 2500 || !/^[A-Z]{2}$/.test(c.adminCode)) continue;
  const key = `${c.name.toLowerCase()}|${c.adminCode}`;
  if ((seen.get(key)?.[4] || 0) >= c.population) continue;
  const [lon, lat] = c.loc.coordinates;
  seen.set(key, [c.name, c.adminCode, +lat.toFixed(3), +lon.toFixed(3), c.population]);
}
const places = [...seen.values()].sort((a, b) => b[4] - a[4]);
writeFileSync(new URL("places.json", out), JSON.stringify({ v: 1, source: "GeoNames (CC BY 4.0)", places }));
copyFileSync(require.resolve("us-atlas/states-10m.json"), new URL("states.json", out));
console.log(`${places.length} places written`);
