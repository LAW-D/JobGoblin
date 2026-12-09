import { describe, expect, it } from "vitest";
import { initialsOf, inkOffset } from "@/components/ui/Initials";

describe("inkOffset", () => {
  it("moves the origin so symmetric ink is centred", () => {
    const f = inkOffset({ actualBoundingBoxLeft: 30, actualBoundingBoxRight: 30, actualBoundingBoxAscent: 35, actualBoundingBoxDescent: 35 }, 100);
    expect(f.dx).toBeCloseTo(0); expect(f.dy).toBeCloseTo(0);
  });
  it("centres capitals that sit on the baseline", () => {
    const f = inkOffset({ actualBoundingBoxLeft: -4, actualBoundingBoxRight: 120, actualBoundingBoxAscent: 70, actualBoundingBoxDescent: 0 }, 100);
    expect(f.dx).toBeCloseTo(-0.62); expect(f.dy).toBeCloseTo(0.35);
    expect(f.dx * 100 + (4 + 120) / 2).toBeCloseTo(0);
    expect(f.dy * 100 - 70 / 2).toBeCloseTo(0);
  });
  it("is independent of the measuring size", () => {
    const m = { actualBoundingBoxLeft: -1, actualBoundingBoxRight: 30, actualBoundingBoxAscent: 18, actualBoundingBoxDescent: 1 };
    const big = inkOffset({ actualBoundingBoxLeft: -4, actualBoundingBoxRight: 120, actualBoundingBoxAscent: 72, actualBoundingBoxDescent: 4 }, 100);
    const small = inkOffset(m, 25);
    expect(small.dx).toBeCloseTo(big.dx); expect(small.dy).toBeCloseTo(big.dy);
  });
});

describe("initialsOf", () => {
  it("uses the first two words", () => expect(initialsOf("maya lopez rivera")).toBe("ML"));
  it("falls back to the email", () => expect(initialsOf("  ", "zed@x.com")).toBe("Z"));
  it("never returns nothing", () => expect(initialsOf("", "")).toBe("?"));
});
