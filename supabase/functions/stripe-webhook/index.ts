// Stripe tells this function when someone subscribes to Plus or Pro, switches plans, or cancels.
// It runs on Supabase, so it can update the student's plan directly; nothing to set up in Vercel.
// Every request is checked with Stripe's signature, so nobody can fake a payment.
// Secrets (Supabase → Edge Functions → Secrets): STRIPE_WEBHOOK_SECRET for real payments, STRIPE_WEBHOOK_SECRET_TEST for test mode.
// Deployed with "Verify JWT" off, because Stripe signs its requests instead.

const enc = new TextEncoder();

// The plan comes from the payment link that was actually paid, never from anything the page sends.
const PLAN_BY_LINK: Record<string, string> = {
  plink_1UiIk4Jg6nOvA991gxiSjKWh: "plus", // test mode
  plink_1UiIk6Jg6nOvA9910QZUIPlA: "pro", // test mode
};
const PLAN_BY_PRICE: Record<string, string> = {
  price_1UiIjpJg6nOvA991d9yvJEw7: "plus", // test mode
  price_1UiIjqJg6nOvA9918qmTCY43: "pro", // test mode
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
export async function verify(raw: string, header: string | null, secrets: string[]) {
  if (!header) return false;
  const parts = header.split(",");
  const t = +(parts.find((p) => p.startsWith("t=")) || "").slice(2);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false; // older than 5 minutes = replay
  const sigs = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  for (const s of secrets) {
    const expected = await hmacHex(s, `${t}.${raw}`);
    if (sigs.some((v) => same(v, expected))) return true;
  }
  return false;
}

function adminKey() {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default; if (k) return k as string; } catch { /* fall back */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}
async function db(path: string, method = "GET", body?: unknown) {
  const key = adminKey();
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`; // older service_role keys also need this header
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return method === "GET" ? r.json() : null;
}
const isOwner = async (uid: string) => ((await db(`app_owners?select=user_id&user_id=eq.${uid}`)) as unknown[]).length > 0;
// deno-lint-ignore no-explicit-any
const planOf = (sub: any) => { const p = sub?.items?.data?.[0]?.price; const plan = p ? p.metadata?.plan || PLAN_BY_PRICE[p.id] : null; return plan === "plus" || plan === "pro" ? plan : null; };
const UID = /^(?:plus|pro)_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export async function handle(req: Request) {
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  const raw = await req.text();
  const secrets = [Deno.env.get("STRIPE_WEBHOOK_SECRET"), Deno.env.get("STRIPE_WEBHOOK_SECRET_TEST")].filter(Boolean) as string[];
  if (!secrets.length) return new Response("Not configured", { status: 500 });
  if (!(await verify(raw, req.headers.get("stripe-signature"), secrets))) return new Response("Bad signature", { status: 400 });

  const event = JSON.parse(raw);
  const o = event.data?.object || {};
  try {
    if (event.type === "checkout.session.completed" && o.mode === "subscription") {
      // The page sends "plus_<user id>" or "pro_<user id>" so we know who paid; the plan itself comes from the link.
      const uid = UID.exec(o.client_reference_id || "")?.[1];
      const plan = PLAN_BY_LINK[o.payment_link];
      if (!uid || !plan) return new Response("Not a JobGoblin plan purchase", { status: 200 });
      // Only a checkout that was actually paid counts (some payment methods finish later, or fail).
      if (o.payment_status !== "paid" && o.payment_status !== "no_payment_required") return new Response("Not paid yet", { status: 200 });
      // Test-mode payments (fake cards) only count for site owners, so nobody gets a free plan with a test card.
      if (!event.livemode) {
        if (!(await isOwner(uid))) return new Response("Test payments only count for owners", { status: 200 });
        // A test payment never replaces a plan that is already active (it could be the owner's real subscription).
        const cur = (await db(`plans?select=plan,stripe_subscription_id&user_id=eq.${uid}`)) as { plan: string; stripe_subscription_id: string | null }[];
        if (cur[0] && cur[0].plan !== "free" && cur[0].stripe_subscription_id && cur[0].stripe_subscription_id !== o.subscription)
          return new Response("This account already has an active plan", { status: 200 });
      }
      await db("plans?on_conflict=user_id", "POST", { user_id: uid, plan, stripe_customer_id: o.customer, stripe_subscription_id: o.subscription, updated_at: new Date().toISOString() });
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const active = event.type === "customer.subscription.updated" && ["active", "trialing", "past_due"].includes(o.status);
      const plan = active ? planOf(o) : "free";
      if (plan) await db(`plans?stripe_subscription_id=eq.${encodeURIComponent(o.id)}`, "PATCH", { plan, updated_at: new Date().toISOString() });
    }
  } catch (e) {
    console.error("stripe-webhook:", (e as Error).message);
    return new Response("Database error", { status: 500 }); // Stripe tries again later
  }
  return new Response("ok", { status: 200 });
}

Deno.serve(handle);
