import { describe, expect, it } from "vitest";
import { cleanLetter, cleanResume, isEmptyDoc, normalizeResume, SECTIONS } from "@/lib/documents/shape";
import { ansi, buildModel, fileName, pdfDefinition } from "@/lib/documents/model";

describe("cleanResume (server-side cleaning of anything the AI or browser sends)", () => {
  it("drops unknown fields, caps lengths and fills in every section", () => {
    const r = cleanResume({ name: "x".repeat(500), hacked: "<script>", template: "weird", skills: ["Excel", "", 5] });
    expect(r.name).toHaveLength(100);
    expect(r).not.toHaveProperty("hacked");
    expect(r.template).toBe("classic");
    expect(r.skills).toEqual(["Excel"]);
    expect(r.order).toEqual([...SECTIONS]);
  });
  it("removes empty experience entries and limits bullets", () => {
    const r = cleanResume({ experience: [{ title: "", org: "" }, { title: "Cashier", org: "Publix", bullets: Array(20).fill("Helped customers") }] });
    expect(r.experience).toHaveLength(1);
    expect(r.experience[0].bullets).toHaveLength(8);
  });
  it("keeps a valid section order and appends the missing ones", () => {
    expect(cleanResume({ order: ["education", "nope", "skills"] }).order).toEqual(["education", "skills", "summary", "experience", "projects", "extras"]);
  });
  it("cleans cover letters the same way", () => {
    const l = cleanLetter({ paragraphs: ["One", "", "Two"], recipient: { company: "Publix", evil: 1 } });
    expect(l.paragraphs).toEqual(["One", "Two"]);
    expect(l.recipient).toEqual({ name: "", title: "", company: "Publix", address: "" });
  });
});

describe("normalizeResume (filling in a saved document in the browser)", () => {
  it("uses the student's name and email as defaults", () => {
    const r = normalizeResume({}, { name: "Maya", email: "m@x.com" });
    expect(r.name).toBe("Maya");
    expect(r.email).toBe("m@x.com");
    expect(isEmptyDoc("resume", r)).toBe(true);
  });
});

describe("layout model, PDF and file names", () => {
  const r = normalizeResume({ name: "Maya Lopez", email: "m@x.com", experience: [{ title: "Barista", org: "Cafe", start: "Jun 2025", end: "Present", bullets: ["Made drinks"] }], skills: ["Excel", "Spanish"] });
  it("puts the organisation first and joins dates with an en dash", () => {
    const m = buildModel("resume", r);
    const exp = m.sections.find((s) => s.key === "experience")!;
    expect(exp.items![0]).toMatchObject({ a: "Cafe", b: "Barista", ar: "Jun 2025 – Present" });
    expect(m.sections.find((s) => s.key === "skills")!.text).toBe("Excel, Spanish");
  });
  it("builds a letter-sized PDF definition with the student's name", () => {
    const d = pdfDefinition("resume", r);
    expect(d.pageSize).toBe("LETTER");
    expect((d.content as { text?: string }[])[0].text).toBe("Maya Lopez");
  });
  it("replaces characters the built-in PDF fonts can't draw", () => {
    expect(ansi("a → b")).toBe("a -> b");
    expect(ansi("Zoë")).toBe("Zoë");
  });
  it("makes safe file names", () => {
    expect(fileName("resume", { name: "Maya / Lopez!" }, "pdf")).toBe("Maya-Lopez-Resume.pdf");
    expect(fileName("cover_letter", { name: "" }, "docx")).toBe("My-Cover-Letter.docx");
  });
});

describe("blank entries", () => {
  it("never reach the preview or the downloads", () => {
    const r = normalizeResume({ experience: [{ title: "", org: "", location: "", start: "", end: "", bullets: ["", "  "] }, { title: "Cashier", org: "Green Market", location: "", start: "", end: "", bullets: ["Rang up 200 customers a day", ""] }], skills: ["", "Excel"] }, { name: "A", email: "a@b.co" });
    const m = buildModel("resume", r);
    const exp = m.sections.find((s) => s.key === "experience");
    expect(exp?.items).toHaveLength(1);
    expect(exp?.items?.[0].bullets).toEqual(["Rang up 200 customers a day"]);
    expect(m.sections.find((s) => s.key === "skills")?.text).toBe("Excel");
  });
  it("drop a section that only has blank entries", () => {
    const r = normalizeResume({ education: [{ school: "", degree: "", location: "", start: "", end: "", details: [] }] }, { name: "A", email: "a@b.co" });
    expect(buildModel("resume", r).sections.some((s) => s.key === "education")).toBe(false);
  });
});
