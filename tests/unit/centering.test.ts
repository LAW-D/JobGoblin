import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

const dir = join(process.cwd(), "src/styles");
const sheets = readdirSync(dir).filter((f) => f.endsWith(".css"));

function lineHeightPx(decls: Map<string, string>) {
  const lh = decls.get("line-height");
  if (lh && /^\d+(\.\d+)?px$/.test(lh)) return lh;
  const font = decls.get("font");
  const m = font && /\/(\d+(\.\d+)?px)\b/.exec(font);
  return m ? m[1] : null;
}

describe("text centring", () => {
  it.each(sheets)("%s never centres text in a fixed-height box with a pixel line-height", (file) => {
    const root = postcss.parse(readFileSync(join(dir, file), "utf8"));
    const offenders: string[] = [];
    root.walkRules((rule) => {
      const decls = new Map<string, string>();
      rule.walkDecls((d) => { decls.set(d.prop, d.value); });
      const height = decls.get("height") ?? decls.get("min-height");
      if (height && /px$/.test(height) && lineHeightPx(decls)) offenders.push(rule.selector);
    });
    expect(offenders, "use display:inline-grid; place-items:center; line-height:1 instead").toEqual([]);
  });

  it("the old badge rule would have been caught", () => {
    const root = postcss.parse(".badge{height:19px;border:2px solid;font:700 11px/19px sans-serif}");
    let hit = false;
    root.walkRules((rule) => {
      const decls = new Map<string, string>();
      rule.walkDecls((d) => { decls.set(d.prop, d.value); });
      if (decls.get("height") && lineHeightPx(decls)) hit = true;
    });
    expect(hit).toBe(true);
  });
});
