const env = (k: string) => Deno.env.get(k) || "";
const SITES = ["https://www.jobgoblin.org", "https://jobgoblin.org"];
const cors = (req: Request): Record<string, string> => {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": SITES.includes(o) ? o : SITES[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
};
function adminKey() {
  try { const k = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default; if (k) return k as string; } catch {}
  return env("SUPABASE_SERVICE_ROLE_KEY");
}
function adminHeaders(extra: Record<string, string> = {}) {
  const key = adminKey(), h: Record<string, string> = { apikey: key, "Content-Type": "application/json", ...extra };
  if (!key.startsWith("sb_secret_")) h.Authorization = `Bearer ${key}`;
  return h;
}
async function db(path: string, method = "GET", body?: unknown, prefer = "return=minimal") {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, { method, headers: adminHeaders({ Prefer: prefer }), body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status} on ${path.split("?")[0]}`);
  return method === "GET" ? r.json() : null;
}
async function count(path: string) {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, { method: "HEAD", headers: adminHeaders({ Prefer: "count=exact", Range: "0-0" }) });
  if (!r.ok) throw new Error(`database ${r.status} counting`);
  return +(r.headers.get("content-range") || "").split("/")[1] || 0;
}

export const place = (loc: unknown) => String(loc || "").toLowerCase().replace(/[^a-z0-9, ]+/g, " ").replace(/\s+/g, " ").trim();
const word = (s: unknown, n = 40) => String(s || "").toLowerCase().replace(/[^a-z0-9 &+/-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
async function topicsFor(labels: string[]): Promise<string[]> {
  const clean = labels.map((l) => word(l, 60)).filter(Boolean);
  try {
    const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/job_queries`, { method: "POST", headers: adminHeaders(), body: JSON.stringify({ labels: labels.slice(0, 30) }) });
    if (r.ok) { const d = await r.json(); if (Array.isArray(d)) return d.map((x) => word(x, 60)).filter(Boolean).slice(0, 6); }
  } catch { return [...new Set(clean)].slice(0, 6); }
  return [...new Set(clean)].slice(0, 6);
}
const text = (s: unknown, n: number) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
const https = (u: unknown) => { const s = String(u || ""); try { return s.length <= 1000 && new URL(s).protocol === "https:" ? s : ""; } catch { return ""; } };
const day = (v: unknown) => { const t = Date.parse(String(v || "")); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const TYPES: Record<string, string> = { FULLTIME: "Full-time", PARTTIME: "Part-time", INTERN: "Internship", CONTRACTOR: "Contract", "Full-time": "Full-time", "Part-time": "Part-time" };
const pay = (lo: unknown, hi: unknown, per: unknown) => {
  const a = +String(lo ?? ""), b = +String(hi ?? ""), unit = { HOUR: "an hour", YEAR: "a year", MONTH: "a month", WEEK: "a week", DAY: "a day", "Per Hour": "an hour", "Per Year": "a year" }[String(per || "")] || "";
  if (!(a > 0) && !(b > 0)) return "";
  const f = (x: number) => "$" + (x >= 1000 ? Math.round(x).toLocaleString("en-US") : x % 1 ? x.toFixed(2) : String(x));
  return text((a > 0 && b > 0 && a !== b ? `${f(a)} to ${f(b)}` : f(a > 0 ? a : b)) + (unit ? " " + unit : ""), 120);
};
type Row = { source: string; source_id: string; title: string; company: string; location: string; remote: boolean; job_type: string; salary: string; description: string; apply_url: string; publisher: string; search_key: string; posted_at: string | null; fetched_at: string; logo_url: string; company_site: string };

const BOARDS = /(^|\.)(indeed|linkedin|glassdoor|ziprecruiter|monster|simplyhired|careerbuilder|snagajob|greenhouse|lever|myworkdayjobs|workday|smartrecruiters|icims|jobvite|taleo|ashbyhq|workable|bamboohr|recruitee|applytojob|paylocity|adp|ultipro|dayforcehcm|successfactors|oraclecloud|dice|handshake|joinhandshake|google|facebook|usajobs|governmentjobs)\.[a-z.]+$/;
const domain = (u: unknown) => {
  let h = "";
  try { const s = String(u || "").trim(); h = s ? new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`).hostname.toLowerCase().replace(/^www\d?\./, "") : ""; } catch { return ""; }
  return h.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(h) && !BOARDS.test(h) ? h : "";
};
const logo = (u: unknown) => { const s = https(u); try { return s && /^encrypted-tbn[0-3]\.gstatic\.com$/.test(new URL(s).hostname) ? s : ""; } catch { return ""; } };
const AGENCY: [RegExp, string][] = [
  [/veterans affairs/i, "va.gov"], [/defense|army|navy|air force|marine|space force|national guard/i, "defense.gov"], [/homeland security|tsa|customs|fema|coast guard/i, "dhs.gov"],
  [/agriculture|forest service/i, "usda.gov"], [/interior|park service|fish and wildlife|land management/i, "doi.gov"], [/health and human|nih|cdc|fda|indian health/i, "hhs.gov"],
  [/justice|fbi|marshals|prisons/i, "justice.gov"], [/treasury|internal revenue|irs/i, "treasury.gov"], [/transportation|faa|aviation/i, "transportation.gov"],
  [/energy/i, "energy.gov"], [/commerce|census|noaa|patent/i, "commerce.gov"], [/labor/i, "dol.gov"], [/education/i, "ed.gov"], [/state\b/i, "state.gov"],
  [/housing and urban/i, "hud.gov"], [/nasa|aeronautics/i, "nasa.gov"], [/social security/i, "ssa.gov"], [/smithsonian/i, "si.edu"], [/library of congress/i, "loc.gov"],
  [/postal/i, "usps.com"], [/environmental protection/i, "epa.gov"], [/general services/i, "gsa.gov"], [/small business/i, "sba.gov"],
];
const agencySite = (...names: unknown[]) => { const n = names.map((x) => String(x || "")).join(" "); return AGENCY.find(([re]) => re.test(n))?.[1] || ""; };

function fromJSearch(d: any, key: string): Row[] {
  const list = Array.isArray(d?.data) ? d.data : Array.isArray(d?.data?.jobs) ? d.data.jobs : Array.isArray(d?.jobs) ? d.jobs : [];
  return list.map((j: any): Row => ({
    source: "jsearch", source_id: text(j.job_id, 300), title: text(j.job_title, 200), company: text(j.employer_name, 200),
    location: text([j.job_city, j.job_state].filter(Boolean).join(", ") || j.job_location, 200), remote: j.job_is_remote === true,
    job_type: text(TYPES[String(j.job_employment_type || (j.job_employment_types || [])[0] || "").toUpperCase().replace(/[^A-Z]/g, "")] || "", 60),
    salary: pay(j.job_min_salary, j.job_max_salary, j.job_salary_period), description: text(j.job_description, 8000),
    apply_url: https(j.job_apply_link), publisher: text(j.job_publisher, 80), search_key: key, posted_at: day(j.job_posted_at_datetime_utc), fetched_at: new Date().toISOString(),
    logo_url: logo(j.employer_logo), company_site: domain(j.employer_website),
  }));
}
function fromUsaJobs(d: any, key: string): Row[] {
  const list = Array.isArray(d?.SearchResult?.SearchResultItems) ? d.SearchResult.SearchResultItems : [];
  return list.map((it: any): Row => {
    const o = it?.MatchedObjectDescriptor || {}, p = (o.PositionRemuneration || [])[0] || {}, det = o.UserArea?.Details || {};
    return { source: "usajobs", source_id: text(o.PositionID || it.MatchedObjectId, 300), title: text(o.PositionTitle, 200), company: text(o.OrganizationName || o.DepartmentName, 200),
      location: text(o.PositionLocationDisplay, 200), remote: false, job_type: text(((o.PositionSchedule || [])[0] || {}).Name, 60),
      salary: pay(p.MinimumRange, p.MaximumRange, p.Description || p.RateIntervalCode), description: text([det.JobSummary, o.QualificationSummary].filter(Boolean).join("\n\n"), 8000),
      apply_url: https(o.PositionURI || (o.ApplyURI || [])[0]), publisher: "USAJOBS", search_key: key, posted_at: day(o.PublicationStartDate), fetched_at: new Date().toISOString(),
      logo_url: "", company_site: agencySite(o.DepartmentName, o.OrganizationName) };
  });
}

export async function handle(req: Request) {
  const CORS = cors(req), json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const auth = req.headers.get("authorization") || "";
  const who = /^Bearer\s+\S+/i.test(auth) ? await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { apikey: req.headers.get("apikey") || adminKey(), Authorization: auth } }).catch(() => null) : null;
  const u = who && who.ok ? await who.json().catch(() => null) : null;
  if (!u || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.id || "")) return json({ error: "Log in first" }, 401);
  const hasJ = !!env("JSEARCH_API_KEY"), hasU = !!env("USAJOBS_API_KEY") && !!env("USAJOBS_EMAIL");
  if (!hasJ && !hasU) return json({ connected: false, fetched: 0 });
  try {
    const prof = ((await db(`profiles?select=location,looking_for,careers,interests&user_id=eq.${u.id}`)) as { location: string; looking_for: string[]; careers: string[]; interests: string[] }[])[0];
    const where = place(prof?.location), city = text(prof?.location, 120);
    if (!where) return json({ connected: true, needsLocation: true, fetched: 0 });
    const wants = (prof.looking_for || []).join(" ").toLowerCase();
    const fullOnly = /full/.test(wants) && !/part|summer|intern/.test(wants);
    const kind = /intern/.test(wants) ? "internship" : /summer/.test(wants) ? "summer" : fullOnly ? "entry level" : "part time";
    const types = kind === "internship" ? "INTERN" : fullOnly ? "FULLTIME" : /full/.test(wants) ? "FULLTIME,PARTTIME,INTERN" : "PARTTIME,INTERN";
    const plans: { key: string; src: "jsearch" | "usajobs"; url: string }[] = [];
    if (hasJ) {
      const q = (t: string) => `https://api.openwebninja.com/jsearch/search-v2?query=${encodeURIComponent(`${t} jobs in ${city}`)}&employment_types=${types}&date_posted=month`;
      const topics = await topicsFor([...(prof.careers || []), ...(prof.interests || [])].map(String).filter((x) => x.trim()).slice(0, 30));
      const today = Math.floor(Date.now() / 864e5), picked = [...new Set([0, 1].map((i) => topics[(today + i) % (topics.length || 1)]).filter(Boolean))];
      for (const t of picked) plans.push({ key: `${where}|${t}|${kind}`, src: "jsearch", url: q(`${t} ${kind}`) });
      plans.push({ key: `${where}|${kind}`, src: "jsearch", url: q(kind) });
    }
    if (hasU) plans.push({ key: `${where}|usajobs`, src: "usajobs", url: `https://data.usajobs.gov/api/Search?LocationName=${encodeURIComponent(city)}&Radius=50&HiringPath=${encodeURIComponent("student;graduates;public")}&DatePosted=30&ResultsPerPage=25` });

    const dayAgo = new Date(Date.now() - 864e5).toISOString(), monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
    const recent = (await db(`job_searches?select=key&fetched_at=gte.${dayAgo}&key=in.(${encodeURIComponent(plans.map((p) => `"${p.key.replace(/["\\]/g, "")}"`).join(","))})`)) as { key: string }[];
    const todo = plans.filter((p) => !recent.some((r) => r.key === p.key));
    let fetched = 0, jsearchNow = 0; const skipped: string[] = [];
    let mine = todo.length ? await count(`job_searches?select=key&requested_by=eq.${u.id}&fetched_at=gte.${dayAgo}`) : 0;
    for (const p of todo) {
      if (mine >= 4) { skipped.push("your daily limit"); break; }
      if (p.src === "jsearch") {
        if (jsearchNow >= 2) continue;
        const [d, m] = await Promise.all([count(`job_api_calls?select=id&source=eq.jsearch&at=gte.${dayAgo}`), count(`job_api_calls?select=id&source=eq.jsearch&at=gte.${monthAgo}`)]);
        if (d >= (+env("JSEARCH_DAILY") || 6) || m >= (+env("JSEARCH_MONTHLY") || 190)) { skipped.push("quota"); continue; }
      }
      await db("job_api_calls", "POST", { source: p.src });
      if (p.src === "jsearch") jsearchNow++;
      await db("job_searches?on_conflict=key", "POST", { key: p.key, fetched_at: new Date().toISOString(), results: 0, requested_by: u.id }, "resolution=merge-duplicates,return=minimal");
      mine++;
      const r = await fetch(p.url, { headers: p.src === "jsearch" ? { "x-api-key": env("JSEARCH_API_KEY") } : { Host: "data.usajobs.gov", "User-Agent": env("USAJOBS_EMAIL"), "Authorization-Key": env("USAJOBS_API_KEY") } }).catch(() => null);
      if (!r || !r.ok) { console.error("jobs-refresh:", p.src, r ? r.status : "network"); skipped.push(p.src + " unavailable"); continue; }
      const data = await r.json().catch(() => null);
      const seen = new Set<string>();
      const rows = (p.src === "jsearch" ? fromJSearch(data, p.key) : fromUsaJobs(data, p.key)).filter((x) => x.source_id && x.title && x.apply_url && !seen.has(x.source_id) && seen.add(x.source_id)).slice(0, 40);
      if (rows.length) await db("job_listings?on_conflict=source,source_id", "POST", rows, "resolution=merge-duplicates,return=minimal");
      await db(`job_searches?key=eq.${encodeURIComponent(p.key)}`, "PATCH", { results: rows.length });
      fetched += rows.length;
    }
    if (fetched) await db(`job_listings?fetched_at=lt.${new Date(Date.now() - 45 * 864e5).toISOString()}`, "DELETE").catch(() => {});
    return json({ connected: true, fetched, skipped });
  } catch (e) {
    console.error("jobs-refresh:", (e as Error).message);
    return json({ connected: true, fetched: 0, error: "Couldn't refresh jobs right now." }, 500);
  }
}

Deno.serve(handle);
