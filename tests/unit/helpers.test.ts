import { describe, expect, it } from "vitest";
import { parseMarkdown } from "@/lib/markdown";
import { packMessage, unpackMessage } from "@/lib/chat/attachments";
import { tidyHistory } from "@/lib/chat/history";
import { safeNext } from "@/lib/auth";
import { effectivePlan, planLine } from "@/lib/plans";
import { isUuid, safeUrl } from "@/lib/format";
import { sameOrigin, scrub } from "@/lib/server/http";

describe("markdown (AI text is turned into data, never HTML)", () => {
  it("parses paragraphs, bullets and bold", () => {
    const b = parseMarkdown("Hi **there**\n- one\n- two\n\nBye");
    expect(b.map((x) => x.type)).toEqual(["p", "ul", "p"]);
    expect(b[0]).toEqual({ type: "p", parts: [{ bold: false, text: "Hi " }, { bold: true, text: "there" }] });
  });
  it("keeps HTML as plain text", () => {
    const b = parseMarkdown("<img src=x onerror=alert(1)>");
    expect(b[0]).toEqual({ type: "p", parts: [{ bold: false, text: "<img src=x onerror=alert(1)>" }] });
  });
});

describe("chat attachments", () => {
  it("round-trips file names and strips quotes from them", () => {
    const packed = packMessage("Look at this", [{ name: 'my"resume<>.pdf', text: "Maya Lopez" }]);
    expect(unpackMessage(packed)).toEqual({ text: "Look at this", files: ["myresume.pdf"] });
  });
});

describe("tidyHistory", () => {
  it("starts with the student and merges back-to-back messages", () => {
    const h = tidyHistory([{ role: "assistant", content: "hi" }, { role: "user", content: "a" }, { role: "user", content: "b" }, { role: "assistant", content: "" }]);
    expect(h).toEqual([{ role: "user", content: "a\n\nb" }]);
  });
});

describe("safeNext (no open redirects after login)", () => {
  it.each([["/app/jobs", "/app/jobs"], ["//evil.com", "/app"], ["https://evil.com", "/app"], ["/\\evil.com", "/app"], ["/\t/evil.com", "/app"], ["/a\\evil.com", "/app"], [null, "/app"]])("%s → %s", (input, out) => {
    expect(safeNext(input)).toBe(out);
  });
});

describe("plans", () => {
  const future = new Date(Date.now() + 3 * 864e5).toISOString(), past = new Date(Date.now() - 864e5).toISOString();
  it("prefers a paid plan, then an unexpired trial, then free", () => {
    expect(effectivePlan({ plan: "plus", trial_plan: "pro", trial_ends_at: future })).toEqual({ plan: "plus", trial: false });
    expect(effectivePlan({ plan: "free", trial_plan: "pro", trial_ends_at: future })).toMatchObject({ plan: "pro", trial: true });
    expect(effectivePlan({ plan: "free", trial_plan: "pro", trial_ends_at: past })).toEqual({ plan: "free", trial: false });
    expect(planLine(effectivePlan({ plan: "free", trial_plan: "pro", trial_ends_at: future }))).toBe("Pro trial, 3 days left");
  });
});

describe("format helpers", () => {
  it("only allows http(s) links", () => {
    expect(safeUrl("javascript:alert(1)")).toBe("");
    expect(safeUrl("http://a.com", true)).toBe("");
    expect(safeUrl("https://a.com", true)).toBe("https://a.com");
  });
  it("checks ids", () => { expect(isUuid("00000000-0000-4000-8000-000000000001")).toBe(true); expect(isUuid("1; drop table")).toBe(false); });
});

describe("server security helpers", () => {
  const req = (origin: string | null, url = "https://www.jobgoblin.org/api/chat") => new Request(url, { method: "POST", headers: origin ? { origin, host: "www.jobgoblin.org" } : { host: "www.jobgoblin.org" } });
  it("accepts requests from JobGoblin and refuses other sites (CSRF)", () => {
    expect(sameOrigin(req("https://www.jobgoblin.org"))).toBe(true);
    expect(sameOrigin(req("https://evil.example"))).toBe(false);
    expect(sameOrigin(req(null))).toBe(false);
  });
  it("hides anything that looks like a secret key", () => {
    expect(scrub("key sk-ant-abc123 and sk_live_XYZ and whsec_1")).toBe("key [hidden] and [hidden] and [hidden]");
  });
});

import { companyHue, isStrongMatch, matchReasons } from "@/lib/match";
describe("match reasons (why a job is on a student's deck)", () => {
  const job = { id: "1", title: "Barista", company: "Cosmic Coffee", location: "Austin, TX", remote: false, type: "Part-time", salary: "$15", description: "Great customer service in a busy cafe", applyUrl: "", publisher: "", source: "jsearch" as const, posted: "" };
  it("lists only real overlaps with the student's profile", () => {
    const r = matchReasons(job, { careers: ["Barista", "Nurse"], looking_for: ["Part-time job"], interests: ["Food and restaurants", "Animals"], skills: ["Customer service", "Excel"], location: "Austin, TX" });
    expect(r.map((x) => x.label)).toEqual(["Barista", "Part-time", "Food and restaurants", "Customer service", "Near you"]);
    expect(isStrongMatch(r)).toBe(true);
  });
  it("returns nothing without a profile, and a stable colour per company", () => {
    expect(matchReasons(job, null)).toEqual([]);
    expect(companyHue("Cosmic Coffee")).toBe(companyHue("Cosmic Coffee"));
  });
});
