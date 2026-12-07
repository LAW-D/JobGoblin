// Fills the shared pool of job listings for the "Find jobs" swipe screen.
// A logged-in student calls it when they open that screen. It looks at where they want to work and what they're after,
// and fetches fresh listings ONLY if that search hasn't been run in the last day and the free quotas allow it.
// Students never talk to the job services directly and never see the keys.
// Secrets (Supabase → Edge Functions → Secrets):
//   JSEARCH_API_KEY                 OpenWeb Ninja JSearch (Google for Jobs listings). Free plan: 200 requests a month.
//   USAJOBS_API_KEY, USAJOBS_EMAIL  USAJOBS (federal jobs, including student and recent-graduate roles). Free.
//   THE_MUSE_API_KEY (optional)      The Muse (entry-level jobs and internships). Free; works without a key (500 requests an hour), 3,600 an hour with one.
//                                    Their terms ask us to link back to The Muse, so "Apply" opens the job's page on The Muse.
// Optional: JSEARCH_DAILY (default 6) and JSEARCH_MONTHLY (default 190) caps on JSearch requests.

const env = (k: string) => Deno.env.get(k) || "";
const SITES = ["https://www.jobgoblin.org", "https://jobgoblin.org"];
const cors = (req: Request): Record<string, string> => {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": SITES.includes(o) ? o : SITES[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
};
function adminKey() {
  try { const k = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default; if (k) return k as string; } catch { /* fall back */ }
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

// Same rule as jg_place() in the database, so listings and students line up.
export const place = (loc: unknown) => String(loc || "").toLowerCase().replace(/[^a-z0-9, ]+/g, " ").replace(/\s+/g, " ").trim();
const word = (s: unknown, n = 40) => String(s || "").toLowerCase().replace(/[^a-z0-9 &+/-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
// deno-lint-ignore no-control-regex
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
type Row = { source: string; source_id: string; title: string; company: string; location: string; remote: boolean; job_type: string; salary: string; description: string; apply_url: string; publisher: string; search_key: string; posted_at: string | null; fetched_at: string };

// deno-lint-ignore no-explicit-any
function fromJSearch(d: any, key: string): Row[] {
  const list = Array.isArray(d?.data) ? d.data : Array.isArray(d?.data?.jobs) ? d.data.jobs : Array.isArray(d?.jobs) ? d.jobs : [];
  // deno-lint-ignore no-explicit-any
  return list.map((j: any): Row => ({
    source: "jsearch", source_id: text(j.job_id, 300), title: text(j.job_title, 200), company: text(j.employer_name, 200),
    location: text([j.job_city, j.job_state].filter(Boolean).join(", ") || j.job_location, 200), remote: j.job_is_remote === true,
    job_type: text(TYPES[String(j.job_employment_type || (j.job_employment_types || [])[0] || "").toUpperCase().replace(/[^A-Z]/g, "")] || "", 60),
    salary: pay(j.job_min_salary, j.job_max_salary, j.job_salary_period), description: text(j.job_description, 8000),
    apply_url: https(j.job_apply_link), publisher: text(j.job_publisher, 80), search_key: key, posted_at: day(j.job_posted_at_datetime_utc), fetched_at: new Date().toISOString(),
  }));
}
// deno-lint-ignore no-explicit-any
function fromUsaJobs(d: any, key: string): Row[] {
  const list = Array.isArray(d?.SearchResult?.SearchResultItems) ? d.SearchResult.SearchResultItems : [];
  // deno-lint-ignore no-explicit-any
  return list.map((it: any): Row => {
    const o = it?.MatchedObjectDescriptor || {}, p = (o.PositionRemuneration || [])[0] || {}, det = o.UserArea?.Details || {};
    return { source: "usajobs", source_id: text(o.PositionID || it.MatchedObjectId, 300), title: text(o.PositionTitle, 200), company: text(o.OrganizationName || o.DepartmentName, 200),
      location: text(o.PositionLocationDisplay, 200), remote: false, job_type: text(((o.PositionSchedule || [])[0] || {}).Name, 60),
      salary: pay(p.MinimumRange, p.MaximumRange, p.Description || p.RateIntervalCode), description: text([det.JobSummary, o.QualificationSummary].filter(Boolean).join("\n\n"), 8000),
      apply_url: https(o.PositionURI || (o.ApplyURI || [])[0]), publisher: "USAJOBS", search_key: key, posted_at: day(o.PublicationStartDate), fetched_at: new Date().toISOString() };
  });
}

// The Muse wants places written like "Miami, FL".
export const museCity = (loc: unknown) => {
  const [c, st] = String(loc || "").split(",").map((x) => x.trim());
  if (!c) return "";
  const city = c.toLowerCase().replace(/\b[a-z]/g, (m) => m.toUpperCase());
  return st ? `${city}, ${st.length <= 3 ? st.toUpperCase() : st.toLowerCase().replace(/\b[a-z]/g, (m) => m.toUpperCase())}` : city;
};
// deno-lint-ignore no-explicit-any
export function fromMuse(d: any, key: string): Row[] {
  const list = Array.isArray(d?.results) ? d.results : [];
  // deno-lint-ignore no-explicit-any
  return list.map((j: any): Row => {
    // deno-lint-ignore no-explicit-any
    const locs = (Array.isArray(j.locations) ? j.locations : []).map((l: any) => String(l?.name || "")).filter(Boolean);
    // deno-lint-ignore no-explicit-any
    const levels = (Array.isArray(j.levels) ? j.levels : []).map((l: any) => String(l?.name || ""));
    const remote = locs.some((l: string) => /remote/i.test(l));
    return { source: "themuse", source_id: text(j.id, 300), title: text(j.name, 200), company: text(j.company?.name, 200),
      location: text(locs.filter((l: string) => !/remote/i.test(l)).join("; ") || (remote ? "Remote" : ""), 200), remote,
      job_type: levels.some((l: string) => /intern/i.test(l)) ? "Internship" : levels.some((l: string) => /entry/i.test(l)) ? "Entry level" : "",
      salary: "", description: text(j.contents, 8000), apply_url: https(j.refs?.landing_page), publisher: "The Muse", search_key: key,
      posted_at: day(j.publication_date), fetched_at: new Date().toISOString() };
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
  // The Muse needs no key, so listings are always connected (set THE_MUSE_OFF=1 to turn it off).
  const hasJ = !!env("JSEARCH_API_KEY"), hasU = !!env("USAJOBS_API_KEY") && !!env("USAJOBS_EMAIL"), hasM = env("THE_MUSE_OFF") !== "1";
  if (!hasJ && !hasU && !hasM) return json({ connected: false, fetched: 0 });
  try {
    const prof = ((await db(`profiles?select=location,looking_for,careers&user_id=eq.${u.id}`)) as { location: string; looking_for: string[]; careers: string[] }[])[0];
    const where = place(prof?.location), city = text(prof?.location, 120);
    if (!where) return json({ connected: true, needsLocation: true, fetched: 0 });
    const wants = (prof.looking_for || []).join(" ").toLowerCase(), career = word((prof.careers || [])[0]);
    const kind = /intern/.test(wants) ? "internship" : /summer/.test(wants) ? "summer" : "part time";
    const plans: { key: string; src: "jsearch" | "usajobs" | "themuse"; url: string }[] = [];
    if (hasJ) {
      const q = (t: string, types: string) => `https://api.openwebninja.com/jsearch/search-v2?query=${encodeURIComponent(`${t} jobs in ${city}`)}&employment_types=${types}&date_posted=month`;
      plans.push({ key: `${where}|${kind}`, src: "jsearch", url: q(kind, kind === "internship" ? "INTERN" : "PARTTIME,INTERN") });
      if (career) plans.push({ key: `${where}|${career}`, src: "jsearch", url: q(`${career} entry level`, "FULLTIME,PARTTIME,INTERN") });
    }
    if (hasU) plans.push({ key: `${where}|usajobs`, src: "usajobs", url: `https://data.usajobs.gov/api/Search?LocationName=${encodeURIComponent(city)}&Radius=50&HiringPath=${encodeURIComponent("student;graduates;public")}&DatePosted=30&ResultsPerPage=25` });
    if (hasM && museCity(city)) {
      const k = env("THE_MUSE_API_KEY");
      plans.push({ key: `${where}|themuse`, src: "themuse", url: `https://www.themuse.com/api/public/jobs?page=0&descending=true&location=${encodeURIComponent(museCity(city))}&location=${encodeURIComponent("Flexible / Remote")}&level=${encodeURIComponent("Entry Level")}&level=Internship${k ? `&api_key=${encodeURIComponent(k)}` : ""}` });
    }

    const dayAgo = new Date(Date.now() - 864e5).toISOString(), monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
    const recent = (await db(`job_searches?select=key&fetched_at=gte.${dayAgo}&key=in.(${plans.map((p) => `"${p.key.replace(/"/g, "")}"`).join(",")})`)) as { key: string }[];
    const todo = plans.filter((p) => !recent.some((r) => r.key === p.key));
    let fetched = 0; const skipped: string[] = [];
    // one student can only start a few new searches a day, so nobody can drain the quota by changing their city over and over
    let mine = todo.length ? await count(`job_searches?select=key&requested_by=eq.${u.id}&fetched_at=gte.${dayAgo}`) : 0;
    for (const p of todo) {
      if (mine >= 4) { skipped.push("your daily limit"); break; }
      if (p.src === "jsearch") {
        const [d, m] = await Promise.all([count(`job_api_calls?select=id&source=eq.jsearch&at=gte.${dayAgo}`), count(`job_api_calls?select=id&source=eq.jsearch&at=gte.${monthAgo}`)]);
        if (d >= (+env("JSEARCH_DAILY") || 6) || m >= (+env("JSEARCH_MONTHLY") || 190)) { skipped.push("quota"); continue; }
      }
      // count the call and mark the search BEFORE fetching, so a slow or failed request can't be repeated in a loop
      await db("job_api_calls", "POST", { source: p.src });
      await db("job_searches?on_conflict=key", "POST", { key: p.key, fetched_at: new Date().toISOString(), results: 0, requested_by: u.id }, "resolution=merge-duplicates,return=minimal");
      mine++;
      const headers: Record<string, string> = p.src === "jsearch" ? { "x-api-key": env("JSEARCH_API_KEY") } : p.src === "usajobs" ? { Host: "data.usajobs.gov", "User-Agent": env("USAJOBS_EMAIL"), "Authorization-Key": env("USAJOBS_API_KEY") } : { Accept: "application/json" };
      const r = await fetch(p.url, { headers }).catch(() => null);
      if (!r || !r.ok) { console.error("jobs-refresh:", p.src, r ? r.status : "network"); skipped.push(p.src + " unavailable"); continue; }
      const data = await r.json().catch(() => null);
      const seen = new Set<string>();
      const rows = (p.src === "jsearch" ? fromJSearch(data, p.key) : p.src === "usajobs" ? fromUsaJobs(data, p.key) : fromMuse(data, p.key)).filter((x) => x.source_id && x.title && x.apply_url && !seen.has(x.source_id) && seen.add(x.source_id)).slice(0, 40);
      if (rows.length) await db("job_listings?on_conflict=source,source_id", "POST", rows, "resolution=merge-duplicates,return=minimal");
      await db(`job_searches?key=eq.${encodeURIComponent(p.key)}`, "PATCH", { results: rows.length });
      fetched += rows.length;
    }
    if (fetched) await db(`job_listings?fetched_at=lt.${new Date(Date.now() - 45 * 864e5).toISOString()}`, "DELETE").catch(() => {}); // tidy old listings now and then
    return json({ connected: true, fetched, skipped });
  } catch (e) {
    console.error("jobs-refresh:", (e as Error).message);
    return json({ connected: true, fetched: 0, error: "Couldn't refresh jobs right now." }, 500);
  }
}

Deno.serve(handle);
