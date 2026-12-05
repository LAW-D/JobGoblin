// Shows the site owner what JobGoblin is earning, read straight from Stripe. Owners only: admins and students get nothing.
// Secret (Supabase → Edge Functions → Secrets): STRIPE_REVENUE_KEY, a Stripe "restricted key" that can only READ
// Subscriptions and Balance transactions. It can't move money or change anything.

const env = (k: string) => Deno.env.get(k) || "";
function adminKey() {
  try { const k = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default; if (k) return k as string; } catch { /* fall back */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}
const SITES = ["https://www.jobgoblin.org", "https://jobgoblin.org"];
const cors = (req: Request): Record<string, string> => {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": SITES.includes(o) ? o : SITES[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
};
let CORS: Record<string, string> = {};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function ownerId(req: Request) {
  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return null;
  const who = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { apikey: req.headers.get("apikey") || adminKey(), Authorization: auth } }).catch(() => null);
  const u = who && who.ok ? await who.json().catch(() => null) : null;
  if (!u || !/^[0-9a-f-]{36}$/i.test(u.id || "")) return null;
  const key = adminKey(), h: Record<string, string> = { apikey: key };
  if (!key.startsWith("sb_secret_")) h.Authorization = `Bearer ${key}`;
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/app_owners?select=user_id&user_id=eq.${u.id}`, { headers: h }).catch(() => null);
  const rows = r && r.ok ? await r.json().catch(() => []) : [];
  return rows.length ? (u.id as string) : null;
}

// deno-lint-ignore no-explicit-any
async function stripeList(path: string, key: string, pages = 5): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const out: any[] = []; let after = "";
  for (let i = 0; i < pages; i++) {
    const r = await fetch(`https://api.stripe.com/v1/${path}${path.includes("?") ? "&" : "?"}limit=100${after ? `&starting_after=${after}` : ""}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) throw new Error(`stripe ${r.status}`);
    const d = await r.json(); out.push(...(d.data || []));
    if (!d.has_more || !d.data.length) break;
    after = d.data[d.data.length - 1].id;
  }
  return out;
}
const PER_MONTH: Record<string, number> = { day: 30, week: 52 / 12, month: 1, year: 1 / 12 };

export async function handle(req: Request) {
  CORS = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!(await ownerId(req))) return json({ error: "Owners only" }, 403);
  const key = env("STRIPE_REVENUE_KEY");
  if (!key) return json({ connected: false });
  try {
    const since = Math.floor(Date.now() / 1000) - 30 * 86400;
    const [subs, txns] = await Promise.all([
      stripeList("subscriptions?status=active", key),
      stripeList(`balance_transactions?created[gte]=${since}`, key),
    ]);
    let mrr = 0; const by: Record<string, number> = { plus: 0, pro: 0, other: 0 };
    for (const s of subs) {
      for (const it of s.items?.data || []) {
        const p = it.price || {}, rec = p.recurring || {};
        mrr += ((p.unit_amount || 0) * (it.quantity || 1) * (PER_MONTH[rec.interval] || 0)) / (rec.interval_count || 1);
      }
      const plan = s.items?.data?.[0]?.price?.metadata?.plan;
      by[plan === "plus" || plan === "pro" ? plan : "other"]++;
    }
    let gross = 0, fees = 0, refunds = 0;
    for (const t of txns) {
      if (t.type === "charge" || t.type === "payment") { gross += t.amount || 0; fees += t.fee || 0; }
      else if (t.type === "refund" || t.type === "payment_refund") refunds += -(t.amount || 0);
    }
    return json({ connected: true, test: !/_live_/.test(key), currency: "usd", monthly: Math.round(mrr), subscribers: { total: subs.length, ...by },
      last30: { gross, fees, refunds, net: gross - fees - refunds }, asOf: new Date().toISOString() });
  } catch (e) {
    console.error("owner-revenue:", (e as Error).message);
    return json({ connected: true, error: "Couldn't reach Stripe just now. Try again in a minute." }, 502);
  }
}

Deno.serve(handle);
