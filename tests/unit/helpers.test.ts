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

import { autopilotLeft, autopilotPicks } from "@/lib/match";
import type { Listing } from "@/lib/types";
describe("Autopilot's daily limit", () => {
  const now = Date.now(), app = (auto: boolean, hoursAgo: number) => ({ auto, created_at: new Date(now - hoursAgo * 36e5).toISOString() });
  it("allows 3 a day, counting only the last 24 hours", () => {
    expect(autopilotLeft([], now)).toBe(3);
    expect(autopilotLeft([app(true, 1), app(false, 1), app(true, 30)], now)).toBe(2);
    expect(autopilotLeft([app(true, 1), app(true, 2), app(true, 3), app(true, 4)], now)).toBe(0);
  });
  it("never goes past Pro's 25 applications a day", () => {
    expect(autopilotLeft(Array.from({ length: 24 }, () => app(false, 2)), now)).toBe(1);
    expect(autopilotLeft(Array.from({ length: 25 }, () => app(false, 2)), now)).toBe(0);
  });
});
describe("Autopilot's picks", () => {
  const feed = (...rows: [string, number?][]) => rows.map(([company, fit], i) => ({ id: String(i), company, fit }) as Listing);
  const ids = (l: Listing[]) => l.map((x) => x.id).join();
  it("takes the best first and never a poor fit", () => {
    expect(ids(autopilotPicks(feed(["Acme", 90], ["Bolt", 49], ["Cove"], ["Dune", 50]), [], 3))).toBe("0,3");
    expect(ids(autopilotPicks(feed(["Acme", 90], ["Bolt", 80], ["Cove", 70], ["Dune", 60]), [], 3))).toBe("0,1,2");
  });
  it("applies to a company once, however its name is written", () => {
    expect(ids(autopilotPicks(feed(["Graef USA", 99], ["Graef-USA, Inc.", 99], ["GRAEF", 98], ["The Home Depot", 90], ["Home Depot", 90]), [], 5))).toBe("0,3");
    expect(ids(autopilotPicks(feed(["FedEx Logistics", 99], ["Kimley-Horn", 80]), [{ company: "FedEx" }], 3))).toBe("1");
  });
  it("keeps different companies that share a first word", () => {
    expect(ids(autopilotPicks(feed(["Miami HEAT", 90], ["Miami Nautique International", 90], ["General Motors", 90]), [{ company: "Miami Dade College" }, { company: "GE" }], 5))).toBe("0,1,2");
  });
});
