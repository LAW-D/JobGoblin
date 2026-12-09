const BOARDS = [
  "indeed.com", "linkedin.com", "glassdoor.com", "ziprecruiter.com", "monster.com", "simplyhired.com", "careerbuilder.com", "snagajob.com",
  "greenhouse.io", "lever.co", "myworkdayjobs.com", "workday.com", "smartrecruiters.com", "icims.com", "jobvite.com", "taleo.net",
  "ashbyhq.com", "workable.com", "bamboohr.com", "breezy.hr", "recruitee.com", "applytojob.com", "jazzhr.com", "paylocity.com",
  "adp.com", "ultipro.com", "dayforcehcm.com", "successfactors.com", "oraclecloud.com", "paycomonline.net", "jobs.net", "dice.com",
  "handshake.com", "joinhandshake.com", "wellfound.com", "usajobs.gov", "governmentjobs.com", "google.com", "facebook.com",
  "craigslist.org", "upwork.com", "fiverr.com", "talent.com", "jooble.org", "adzuna.com", "careerjet.com", "example.com", "example.org",
];

export function cleanDomain(input: string | null | undefined): string {
  let s = String(input || "").trim().toLowerCase();
  if (!s) return "";
  try { s = new URL(/^[a-z]+:\/\//.test(s) ? s : `https://${s}`).hostname; } catch { return ""; }
  s = s.replace(/^www\d?\./, "").replace(/\.$/, "");
  return s.length <= 253 && /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(s) ? s : "";
}
const isBoard = (d: string) => BOARDS.some((b) => d === b || d.endsWith("." + b));

export function companySite(site: string | null | undefined, link?: string | null): string {
  const a = cleanDomain(site);
  if (a && !isBoard(a)) return a;
  const b = cleanDomain(link);
  return b && !isBoard(b) ? b : "";
}

export function isSourceLogo(u: string | null | undefined): boolean {
  let x: URL;
  try { x = new URL(String(u || "")); } catch { return false; }
  if (x.protocol === "https:" && /^encrypted-tbn[0-3]\.gstatic\.com$/.test(x.hostname)) return true;
  const mock = process.env.NODE_ENV !== "production" ? process.env.NEXT_PUBLIC_SUPABASE_URL || "" : "";
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(mock) && x.origin === mock && x.pathname.startsWith("/logos/");
}

export function logoSources(logo: string | null | undefined, site: string | null | undefined, brandfetchId = process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID || ""): string[] {
  const out: string[] = [];
  if (isSourceLogo(logo)) out.push(`/api/logo?u=${encodeURIComponent(String(logo))}`);
  const d = cleanDomain(site);
  if (d) {
    if (/^[A-Za-z0-9_-]{6,80}$/.test(brandfetchId)) out.push(`https://cdn.brandfetch.io/domain/${d}/w/160/h/160/fallback/404/icon?c=${brandfetchId}`);
    out.push(`/api/logo?d=${encodeURIComponent(d)}`);
  }
  return out;
}

export const monogram = (name: string) => (name.trim().match(/[A-Za-z0-9]/)?.[0] || "?").toUpperCase();

const HUES = [146, 168, 28, 200, 226, 262, 330, 12, 190, 96, 46];
export function companyHue(name: string): number {
  let h = 0;
  for (const ch of name || "?") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}

export type Scene = "cafe" | "shop" | "tech" | "health" | "school" | "outdoors" | "office" | "warehouse" | "studio" | "city";
const SCENES: [Scene, RegExp][] = [
  ["cafe", /\b(barista|coffee|caf[eé]|restaurant|cook|chef|kitchen|bakery|baker|server|waiter|waitress|host(ess)?|food|dining|pizza|grill|diner|dishwasher|busser|smoothie|juice|ice cream|catering)/],
  ["health", /\b(health|medical|clinic|hospital|patient|nurse|nursing|pharmac|dental|dentist|caregiver|therap|vet(erinar)?|hospice|ems\b|cna\b)/],
  ["tech", /\b(software|developer|engineer(ing)? intern|web|it support|it help|help desk|helpdesk|tech support|computer|data|programm|coding|cyber|network|qa tester|ui|ux)\b/],
  ["outdoors", /\b(lifeguard|park|pool|aquatic|outdoor|landscap|garden|trail|recreation|ranger|golf|farm|nursery|zoo|camp|swim)/],
  ["school", /\b(tutor|teach|school|library|librar|child ?care|childcare|kids|learning|education|classroom|counselor|nanny|daycare|academy|museum)/],
  ["warehouse", /\b(warehouse|logistic|deliver|driver|courier|package|stocker|forklift|construction|maintenance|mover|loader|janitor|custodian|cleaning|mechanic|auto|tire|technician)/],
  ["shop", /\b(retail|cashier|store|sales associate|shop|outfitter|grocery|market|merchandis|boutique|mall|clerk|stock associate)/],
  ["studio", /\b(design|designer|art|artist|photo|video|media|music|theat|film|content|social media|writer|editor|animation|creative)/],
  ["office", /\b(admin|office|reception|front desk|finance|account|bank|clerical|assistant|marketing|government|federal|city of|county|human resources|hr\b|legal|law|insurance|call center|customer service|data entry)/],
];
export function sceneFor(j: { title?: string; company?: string; description?: string }): Scene {
  for (const text of [j.title, j.company, (j.description || "").slice(0, 600)]) {
    const t = ` ${(text || "").toLowerCase()} `;
    for (const [s, re] of SCENES) if (re.test(t)) return s;
  }
  return "city";
}
