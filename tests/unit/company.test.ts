import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanDomain, companySite, isSourceLogo, logoSources, monogram, sceneFor } from "@/lib/company";
import { sniff } from "@/lib/server/image";

describe("company websites", () => {
  it("cleans URLs and hosts down to a bare domain", () => {
    expect(cleanDomain("https://www.Starbucks.com/careers?x=1")).toBe("starbucks.com");
    expect(cleanDomain("careers.target.com")).toBe("careers.target.com");
    expect(cleanDomain("http://localhost:3000")).toBe("");
    expect(cleanDomain("javascript:alert(1)")).toBe("");
    expect(cleanDomain("not a site")).toBe("");
  });
  it("never treats a job board as the employer's site", () => {
    expect(companySite("", "https://www.indeed.com/viewjob?jk=1")).toBe("");
    expect(companySite("https://boards.greenhouse.io/acme")).toBe("");
    expect(companySite("", "https://jobs.heb.com/apply/123")).toBe("jobs.heb.com");
    expect(companySite("heb.com", "https://www.indeed.com/x")).toBe("heb.com");
  });
});

describe("company logos", () => {
  it("only fetches logo thumbnails from Google's image servers", () => {
    expect(isSourceLogo("https://encrypted-tbn0.gstatic.com/images?q=tbn:abc")).toBe(true);
    expect(isSourceLogo("http://encrypted-tbn0.gstatic.com/images?q=x")).toBe(false);
    expect(isSourceLogo("https://evil.example/encrypted-tbn0.gstatic.com")).toBe(false);
    expect(isSourceLogo("https://169.254.169.254/latest")).toBe(false);
  });
  it("lists the places to look, best first, all through JobGoblin's own server", () => {
    const tbn = "https://encrypted-tbn1.gstatic.com/images?q=tbn:abc";
    expect(logoSources(tbn, "heb.com", "")).toEqual([`/api/logo?u=${encodeURIComponent(tbn)}`, "/api/logo?d=heb.com"]);
    expect(logoSources("", "", "")).toEqual([]);
    expect(logoSources("", "heb.com", "abc123XYZ")[0]).toBe("https://cdn.brandfetch.io/domain/heb.com/w/160/h/160/fallback/404/icon?c=abc123XYZ");
  });
  it("uses the first letter or digit for the stand-in", () => {
    expect(monogram("  (H-E-B)")).toBe("H");
    expect(monogram("7-Eleven")).toBe("7");
    expect(monogram("")).toBe("?");
  });
});

describe("card banners", () => {
  it("picks the kind of workplace from the title first", () => {
    expect(sceneFor({ title: "Barista", company: "Cosmic Coffee" })).toBe("cafe");
    expect(sceneFor({ title: "Lifeguard", company: "City of Austin Aquatics" })).toBe("outdoors");
    expect(sceneFor({ title: "Junior web support intern", company: "Hill Country Health" })).toBe("tech");
    expect(sceneFor({ title: "Front desk", company: "Riverside Dental" })).toBe("office");
    expect(sceneFor({ title: "Team member", company: "Riverside Dental" })).toBe("health");
    expect(sceneFor({ title: "Retail sales associate", company: "Trailhead Outfitters" })).toBe("shop");
    expect(sceneFor({ title: "Associate", description: "Pick and pack orders in our warehouse" })).toBe("warehouse");
    expect(sceneFor({ title: "Team member" })).toBe("city");
  });
});

describe("image checks for logos", () => {
  it("reads the real type and size of a PNG", () => {
    const png = readFileSync(new URL("../mock/logos/cosmic-coffee.png", import.meta.url));
    expect(sniff(new Uint8Array(png))).toEqual({ kind: "png", width: 256, height: 256 });
  });
  it("rejects HTML and SVG pretending to be images", () => {
    expect(sniff(new TextEncoder().encode("<!doctype html><html><body>hi</body></html>"))).toBeNull();
    expect(sniff(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'))).toBeNull();
  });
  it("reads GIF and ICO headers", () => {
    const gif = new Uint8Array(32); gif.set([71, 73, 70, 56, 57, 97, 64, 0, 48, 0]);
    expect(sniff(gif)).toEqual({ kind: "gif", width: 64, height: 48 });
    const ico = new Uint8Array(40); ico.set([0, 0, 1, 0, 2, 0, 16, 16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(sniff(ico)).toEqual({ kind: "ico", width: 256, height: 256 });
  });
});
