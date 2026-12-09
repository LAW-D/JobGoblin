import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { find, label, miles, nearest, splitQuery, suggest, type Place } from "@/lib/geo";
import { noEmDash } from "@/lib/format";

const all: Place[] = JSON.parse(readFileSync(new URL("../../public/geo/places.json", import.meta.url), "utf8")).places;

describe("places for the city picker", () => {
  it("reads the ways students type a city", () => {
    expect(splitQuery("Austin, TX")).toEqual({ city: "austin", state: "TX" });
    expect(splitQuery("austin texas")).toEqual({ city: "austin", state: "TX" });
    expect(splitQuery("New York, New York")).toEqual({ city: "new york", state: "NY" });
    expect(splitQuery("Saint Louis")).toEqual({ city: "st louis", state: "" });
  });
  it("suggests the biggest matching places first", () => {
    expect(label(suggest(all, "aus")[0])).toBe("Austin, TX");
    expect(suggest(all, "springfield, il").map(label)).toContain("Springfield, IL");
    expect(suggest(all, "a")).toEqual([]);
  });
  it("finds a saved place and the nearest city to a location", () => {
    expect(find(all, "Miami, FL")?.[1]).toBe("FL");
    expect(find(all, "Atlantis")).toBeNull();
    expect(label(nearest(all, 30.27, -97.74)!)).toBe("Austin, TX");
    expect(nearest(all, 48.85, 2.35)).toBeNull();
    expect(Math.round(miles([30.27, -97.74], [29.42, -98.49]))).toBe(74);
  });
});

describe("house style", () => {
  it("turns em dashes into commas", () => {
    const d = "\u2014";
    expect(noEmDash(`Fast ${d} and free`)).toBe("Fast, and free");
    expect(noEmDash(`Fast${d}free`)).toBe("Fast, free");
    expect(noEmDash(`${d} a bullet`)).toBe("a bullet");
    expect(noEmDash("Jun 2025 – Present")).toBe("Jun 2025 – Present");
  });
});
