import { noEmDash } from "@/lib/format";

export const SECTIONS = ["summary", "experience", "education", "projects", "skills", "extras"] as const;
const TEMPLATES = ["classic", "modern", "compact"] as const;
export type Section = (typeof SECTIONS)[number];
export type Template = (typeof TEMPLATES)[number];

interface Experience { title: string; org: string; location: string; start: string; end: string; bullets: string[] }
interface Education { school: string; degree: string; location: string; start: string; end: string; details: string[] }
interface Project { name: string; role: string; start: string; end: string; bullets: string[] }
interface Extra { label: string; items: string[] }

export interface Resume {
  template: Template; name: string; headline: string; email: string; phone: string; location: string; links: string[];
  summary: string; experience: Experience[]; education: Education[]; projects: Project[]; skills: string[]; extras: Extra[]; order: Section[];
}
export interface Letter {
  template: Template; name: string; email: string; phone: string; location: string; date: string;
  recipient: { name: string; title: string; company: string; address: string };
  greeting: string; paragraphs: string[]; closing: string;
}

type Loose = Record<string, unknown>;
const obj = (v: unknown): Loose => (v && typeof v === "object" && !Array.isArray(v) ? (v as Loose) : {});

export const S = (v: unknown, max = 300) => (typeof v === "string" ? noEmDash(v).replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, max) : "");
export function L<T>(v: unknown, f: (x: unknown) => T, max: number): T[] {
  if (!Array.isArray(v)) return [];
  return v.map(f).filter((x) => x && (typeof x !== "object" || Object.values(x as object).some((y) => (Array.isArray(y) ? y.length : y)))).slice(0, max);
}
const template = (v: unknown): Template => (TEMPLATES.includes(v as Template) ? (v as Template) : "classic");
const order = (v: unknown): Section[] => [...new Set([...L(v, (x) => (SECTIONS.includes(x as Section) ? (x as Section) : ("" as Section)), 6), ...SECTIONS])];

export function cleanResume(input: unknown = {}): Resume {
  const c = obj(input);
  return {
    template: template(c.template),
    name: S(c.name, 100), headline: S(c.headline, 160), email: S(c.email, 120), phone: S(c.phone, 40), location: S(c.location, 100),
    links: L(c.links, (x) => S(x, 200), 4),
    summary: S(c.summary, 800),
    experience: L(c.experience, (x) => { const e = obj(x); return { title: S(e.title, 120), org: S(e.org, 120), location: S(e.location, 100), start: S(e.start, 30), end: S(e.end, 30), bullets: L(e.bullets, (b) => S(b, 300), 8) }; }, 12),
    education: L(c.education, (x) => { const e = obj(x); return { school: S(e.school, 140), degree: S(e.degree, 160), location: S(e.location, 100), start: S(e.start, 30), end: S(e.end, 30), details: L(e.details, (b) => S(b, 300), 6) }; }, 6),
    projects: L(c.projects, (x) => { const e = obj(x); return { name: S(e.name, 120), role: S(e.role, 120), start: S(e.start, 30), end: S(e.end, 30), bullets: L(e.bullets, (b) => S(b, 300), 6) }; }, 8),
    skills: L(c.skills, (x) => S(x, 60), 40),
    extras: L(c.extras, (x) => { const e = obj(x); return { label: S(e.label, 60), items: L(e.items, (b) => S(b, 300), 10) }; }, 6),
    order: order(c.order),
  };
}

export function cleanLetter(input: unknown = {}): Letter {
  const c = obj(input), r = obj(c.recipient);
  return {
    template: template(c.template),
    name: S(c.name, 100), email: S(c.email, 120), phone: S(c.phone, 40), location: S(c.location, 100),
    date: S(c.date, 40),
    recipient: { name: S(r.name, 100), title: S(r.title, 100), company: S(r.company, 120), address: S(r.address, 200) },
    greeting: S(c.greeting, 120),
    paragraphs: L(c.paragraphs, (p) => S(p, 1500), 8),
    closing: S(c.closing, 60),
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
const texts = (v: unknown) => arr(v).map(str).filter((x) => x.trim());
const today = () => new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

interface Owner { name?: string; email?: string }
const blankResume = (o: Owner = {}): Resume => ({ template: "classic", name: o.name || "", headline: "", email: o.email || "", phone: "", location: "", links: [], summary: "", experience: [], education: [], projects: [], skills: [], extras: [], order: [...SECTIONS] });
export const blankLetter = (o: Owner = {}): Letter => ({ template: "classic", name: o.name || "", email: o.email || "", phone: "", location: "", date: today(), recipient: { name: "", title: "", company: "", address: "" }, greeting: "Dear Hiring Manager,", paragraphs: [], closing: "Sincerely," });

function pickStrings(c: Loose, keys: string[]) {
  const o: Loose = {};
  for (const k of keys) if (typeof c[k] === "string") o[k] = c[k];
  if (!TEMPLATES.includes(o.template as Template)) delete o.template;
  return o;
}
export function normalizeResume(input: unknown, o: Owner = {}): Resume {
  const c = obj(input);
  return {
    ...blankResume(o), ...pickStrings(c, ["template", "name", "headline", "email", "phone", "location", "summary"]),
    links: texts(c.links), skills: texts(c.skills),
    experience: arr(c.experience).map((x) => { const e = obj(x); return { title: str(e.title), org: str(e.org), location: str(e.location), start: str(e.start), end: str(e.end), bullets: texts(e.bullets) }; }),
    education: arr(c.education).map((x) => { const e = obj(x); return { school: str(e.school), degree: str(e.degree), location: str(e.location), start: str(e.start), end: str(e.end), details: texts(e.details) }; }),
    projects: arr(c.projects).map((x) => { const e = obj(x); return { name: str(e.name), role: str(e.role), start: str(e.start), end: str(e.end), bullets: texts(e.bullets) }; }),
    extras: arr(c.extras).map((x) => { const e = obj(x); return { label: str(e.label), items: texts(e.items) }; }),
    order: [...new Set([...arr(c.order).filter((x): x is Section => SECTIONS.includes(x as Section)), ...SECTIONS])],
  } as Resume;
}
function normalizeLetter(input: unknown, o: Owner = {}): Letter {
  const c = obj(input), r = obj(c.recipient);
  return {
    ...blankLetter(o), ...pickStrings(c, ["template", "name", "email", "phone", "location", "date", "greeting", "closing"]),
    recipient: { name: str(r.name), title: str(r.title), company: str(r.company), address: str(r.address) }, paragraphs: texts(c.paragraphs),
  } as Letter;
}
export function normalize(kind: "resume" | "cover_letter", c: unknown, o: Owner = {}): Resume | Letter {
  return kind === "resume" ? normalizeResume(c, o) : normalizeLetter(c, o);
}
export function isEmptyDoc(kind: "resume" | "cover_letter", c: Resume | Letter): boolean {
  if (kind === "resume") { const r = c as Resume; return !r.experience.length && !r.education.length && !r.skills.length && !r.summary.trim() && !r.projects.length; }
  return !(c as Letter).paragraphs.length;
}
