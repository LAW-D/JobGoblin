import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import type { Letter, Resume, Section, Template } from "./shape";
import { normalize } from "./shape";

interface Item { a: string; ar: string; b: string; br: string; bullets: string[] }
interface ModelSection { key: Section; title: string; text?: string; list?: string[]; items?: Item[] }
interface Model { name: string; headline: string; contact: string[]; sections: ModelSection[] }

const dates = (a: string, b: string) => [a, b].map((x) => (x || "").trim()).filter(Boolean).join(" – ");
const short = (list: string[]) => list.every((x) => x.length <= 32);
const filled = (items: Item[]) => items
  .map((i) => ({ ...i, bullets: (i.bullets || []).map((x) => (x || "").trim()).filter(Boolean) }))
  .filter((i) => [i.a, i.ar, i.b, i.br].some((x) => (x || "").trim()) || i.bullets.length > 0);

export function buildModel(kind: "resume" | "cover_letter", content: Resume | Letter): Model {
  const c = content;
  const contact = [c.location, c.phone, c.email, ...("links" in c ? c.links : [])].map((x) => (x || "").trim()).filter(Boolean);
  if (kind === "cover_letter") return { name: c.name.trim(), headline: "", contact, sections: [] };
  const r = c as Resume, sections: ModelSection[] = [];
  for (const key of r.order) {
    if (key === "summary" && r.summary.trim()) sections.push({ key, title: "Summary", text: r.summary.trim() });
    const add = (title: string, items: Item[]) => { const kept = filled(items); if (kept.length) sections.push({ key, title, items: kept }); };
    if (key === "experience") add("Experience", r.experience.map((e) => ({ a: e.org || e.title, ar: dates(e.start, e.end), b: e.org ? e.title : "", br: e.location, bullets: e.bullets })));
    if (key === "education") add("Education", r.education.map((e) => ({ a: e.school, ar: dates(e.start, e.end), b: e.degree, br: e.location, bullets: e.details })));
    if (key === "projects") add("Projects", r.projects.map((e) => ({ a: e.name, ar: dates(e.start, e.end), b: e.role, br: "", bullets: e.bullets })));
    const skills = r.skills.map((x) => x.trim()).filter(Boolean);
    if (key === "skills" && skills.length) sections.push({ key, title: "Skills", text: skills.join(", ") });
    if (key === "extras") for (const x of r.extras) { const items = x.items.map((y) => y.trim()).filter(Boolean); if (x.label.trim() && items.length) sections.push({ key, title: x.label.trim(), ...(short(items) ? { text: items.join(", ") } : { list: items }) }); }
  }
  return { name: r.name.trim(), headline: (r.headline || "").trim(), contact, sections };
}

interface Look { font: "Times" | "Helvetica"; word: string; size: number; accent: string; margin: number; center: boolean }
export const look = (tpl: Template): Look => ({
  font: tpl === "classic" ? "Times" : "Helvetica", word: tpl === "classic" ? "Times New Roman" : "Arial",
  size: tpl === "compact" ? 9.5 : tpl === "modern" ? 10 : 11, accent: tpl === "modern" ? "#1f3d36" : "#222222",
  margin: tpl === "compact" ? 40 : 54, center: tpl === "classic",
});

export const ansi = (s: string) => (s || "").replace(/[‐‑‒−]/g, "-").replace(/→/g, "->").replace(/[   ]/g, " ")
  .replace(/[^\u0000-ÿ\u2013\u2014‘’‚“”„†‡•…‰‹›€™ŒœŠšŸŽžƒˆ˜]/g, (ch) => ch.normalize("NFKD").replace(/[^\u0000-ÿ]/g, ""));

export const fileName = (kind: "resume" | "cover_letter", c: { name: string }, ext: string) =>
  `${(c.name || "").trim().replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "My"}-${kind === "resume" ? "Resume" : "Cover-Letter"}.${ext}`;

export function pdfDefinition(kind: "resume" | "cover_letter", content: unknown): TDocumentDefinitions {
  const c = normalize(kind, content), m = buildModel(kind, c), L = look(c.template), W = 612 - 2 * L.margin, a = ansi;
  const body: Content[] = [];
  if (c.template === "compact") {
    body.push({ columns: [{ stack: [{ text: a(m.name), fontSize: 20, bold: true }, m.headline ? { text: a(m.headline), margin: [0, 2, 0, 0] } : ""] }, { width: "auto", text: m.contact.map(a).join("\n"), alignment: "right", fontSize: 9 }] });
    body.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 1.5, lineColor: "#222222" }], margin: [0, 6, 0, 4] });
  } else {
    const al = L.center ? "center" : "left";
    body.push({ text: a(m.name), fontSize: c.template === "modern" ? 24 : 22, bold: true, color: L.accent, alignment: al });
    if (m.headline) body.push({ text: a(m.headline), alignment: al, margin: [0, 3, 0, 0], color: "#333333" });
    body.push({ text: m.contact.map(a).join("   |   "), alignment: al, fontSize: L.size - 1, color: "#333333", margin: [0, 4, 0, 6] });
  }
  if (kind === "cover_letter") {
    const lt = c as Letter, r = lt.recipient, to = [r.name, r.title, r.company, r.address].filter((x) => x.trim());
    body.push({ text: a(lt.date), margin: [0, 16, 0, 0] });
    if (to.length) body.push({ text: to.map(a).join("\n"), margin: [0, 14, 0, 0] });
    body.push({ text: a(lt.greeting), margin: [0, 16, 0, 10] });
    for (const p of lt.paragraphs) body.push({ text: a(p), margin: [0, 0, 0, 10], alignment: "left" });
    body.push({ text: a(lt.closing), margin: [0, 4, 0, 0] }, { text: a(m.name), margin: [0, 28, 0, 0] });
  } else {
    for (const s of m.sections) {
      body.push({ text: a(s.title).toUpperCase(), bold: true, fontSize: L.size - 0.5, characterSpacing: 0.8, color: c.template === "compact" ? "#555555" : L.accent, margin: [0, c.template === "compact" ? 8 : 11, 0, 2] });
      if (c.template !== "compact") body.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: W, y2: 0, lineWidth: c.template === "modern" ? 1.5 : 0.6, lineColor: L.accent }], margin: [0, 0, 0, 5] });
      if (s.items) for (const it of s.items) body.push({ unbreakable: it.bullets.length <= 6, margin: [0, 0, 0, 6], stack: [
        { columns: [{ text: a(it.a), bold: true }, { width: "auto", text: a(it.ar), fontSize: L.size - 1, color: "#333333" }], columnGap: 12 },
        ...(it.b || it.br ? [{ columns: [{ text: a(it.b), italics: true }, { width: "auto", text: a(it.br), italics: true, fontSize: L.size - 1, color: "#333333" }], columnGap: 12 }] : []),
        ...(it.bullets.length ? [{ ul: it.bullets.map(a), margin: [8, 2, 0, 0] as [number, number, number, number] }] : []),
      ] });
      else if (s.list) body.push({ ul: s.list.map(a), margin: [8, 0, 0, 4] });
      else body.push({ text: a(s.text || ""), margin: [0, 0, 0, 4] });
    }
  }
  return {
    pageSize: "LETTER", pageMargins: [L.margin, L.margin - 4, L.margin, L.margin - 4], content: body,
    defaultStyle: { font: L.font, fontSize: L.size, lineHeight: 1.15 },
    info: { title: `${m.name || "Untitled"} ${kind === "resume" ? "resume" : "cover letter"}`, creator: "JobGoblin" },
  };
}
