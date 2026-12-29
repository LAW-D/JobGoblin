const enc = new TextEncoder();

const fromEnv = (k: string) => Object.fromEntries((Deno.env.get(k) || "").split(",").map((x) => x.trim().split(":")).filter(([id, p]) => id && (p === "plus" || p === "pro")));
const PLAN_BY_LINK: Record<string, string> = {
  plink_1Us8EVJ0qVslICmaXKWZxTRx: "plus",
  plink_1Us8EWJ0qVslICma2MBPfINb: "pro",
  plink_1UiIk4Jg6nOvA991gxiSjKWh: "plus",
  plink_1UiIk6Jg6nOvA9910QZUIPlA: "pro",
  ...fromEnv("STRIPE_PLAN_LINKS"),
};
const PLAN_BY_PRICE: Record<string, string> = {
  price_1Us8E8J0qVslICmaBgtO6j0E: "plus",
  price_1Us8E9J0qVslICmaKiKjdQch: "pro",
  price_1UiIjpJg6nOvA991d9yvJEw7: "plus",
  price_1UiIjqJg6nOvA9918qmTCY43: "pro",
  ...fromEnv("STRIPE_PLAN_PRICES"),
};

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function verify(raw: string, header: string | null, secret: string) {
  if (!header) return false;
  const parts = header.split(",");
  const t = +(parts.find((p) => p.startsWith("t=")) || "").slice(2);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const sigs = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const expected = await hmacHex(secret, `${t}.${raw}`);
  return sigs.some((v) => same(v, expected));
}

function adminKey() {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default; if (k) return k as string; } catch {}
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}
async function db(path: string, method = "GET", body?: unknown) {
  const key = adminKey();
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return method === "GET" ? r.json() : null;
}
const isOwner = async (uid: string) => ((await db(`app_owners?select=user_id&user_id=eq.${uid}`)) as unknown[]).length > 0;
const planOf = (sub: any) => { const p = sub?.items?.data?.[0]?.price; const plan = p ? p.metadata?.plan || PLAN_BY_PRICE[p.id] : null; return plan === "plus" || plan === "pro" ? plan : null; };
const UID = /^(?:plus|pro)_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export async function handle(req: Request) {
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  const raw = await req.text();
  let event;
  try { event = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  // The sandbox secret must never vouch for a real payment, so each mode is checked with its own.
  const secret = Deno.env.get(event?.livemode ? "STRIPE_WEBHOOK_SECRET" : "STRIPE_WEBHOOK_SECRET_TEST");
  if (!secret) return new Response("Not configured", { status: 500 });
  if (!(await verify(raw, req.headers.get("stripe-signature"), secret))) return new Response("Bad signature", { status: 400 });

  const o = event.data?.object || {};
  try {
    if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && o.mode === "subscription") {
      const uid = UID.exec(o.client_reference_id || "")?.[1];
      const plan = PLAN_BY_LINK[o.payment_link];
      if (!uid || !plan) return new Response("Not a JobGoblin plan purchase", { status: 200 });
      if (o.payment_status !== "paid" && o.payment_status !== "no_payment_required") return new Response("Not paid yet", { status: 200 });
      if (!event.livemode && !(await isOwner(uid))) return new Response("Test payments only count for owners", { status: 200 });
      const [cur] = (await db(`plans?select=plan,stripe_subscription_id&user_id=eq.${uid}`)) as { plan: string; stripe_subscription_id: string | null }[];
      if (cur && cur.plan !== "free" && cur.stripe_subscription_id) {
        if (cur.stripe_subscription_id !== o.subscription) console.error(`stripe-webhook: REFUND NEEDED, second plan paid for on one account: ${o.subscription}`);
        return new Response("This account already has an active plan", { status: 200 });
      }
      await db("plans?on_conflict=user_id", "POST", { user_id: uid, plan, stripe_customer_id: o.customer, stripe_subscription_id: o.subscription, updated_at: new Date().toISOString() });
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const ended = event.type === "customer.subscription.deleted";
      const active = !ended && ["active", "trialing", "past_due"].includes(o.status);
      const plan = active ? planOf(o) : "free";
      // Forgetting an ended subscription stops a late "updated" event from bringing the plan back.
      if (plan) await db(`plans?stripe_subscription_id=eq.${encodeURIComponent(o.id)}`, "PATCH", { plan, ...(ended && { stripe_subscription_id: null }), updated_at: new Date().toISOString() });
    }
  } catch (e) {
    console.error("stripe-webhook:", (e as Error).message);
    return new Response("Database error", { status: 500 });
  }
  return new Response("ok", { status: 200 });
}

Deno.serve(handle);
