import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(process.cwd(), "src/styles");

describe("vendor prefixes", () => {
  it.each(readdirSync(dir).filter((f) => f.endsWith(".css")))("%s leaves prefixes to the build", (file) => {
    const css = readFileSync(join(dir, file), "utf8");
    expect(css.match(/-webkit-backdrop-filter\s*:/g) ?? [], "write backdrop-filter only; the build adds -webkit- where needed, and writing both makes it drop the standard one").toEqual([]);
  });
});
