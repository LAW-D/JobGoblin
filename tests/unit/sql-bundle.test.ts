import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SQL_ORDER, bundle } from "../../scripts/sql-bundle.mjs";

const dir = join(process.cwd(), "supabase");

describe("supabase/all-in-one.sql", () => {
  it("matches the separate files, in order (run npm run sql after changing one)", () => {
    expect(readFileSync(join(dir, "all-in-one.sql"), "utf8")).toBe(bundle(dir));
  });
  it("covers every SQL file", () => {
    const listed = new Set(SQL_ORDER.map((n) => `${n}.sql`));
    const onDisk = readdirSync(dir).filter((f) => f.endsWith(".sql") && f !== "all-in-one.sql");
    expect(onDisk.filter((f) => !listed.has(f))).toEqual([]);
  });
});
