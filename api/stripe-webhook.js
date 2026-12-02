// Stripe tells this endpoint when someone subscribes to Plus or Pro, switches plans, or cancels.
// Every request is checked with Stripe's signature, so nobody can fake a payment.
// Needs in Vercel: STRIPE_WEBHOOK_SECRET, SUPABASE_SECRET_KEY, and STRIPE_PRICE_PLUS / STRIPE_PRICE_PRO (price IDs, so plan switches are recognized).
const planForPrice = (id) => (id && id === process.env.STRIPE_PRICE_PLUS ? "plus" : id && id === process.env.STRIPE_PRICE_PRO ? "pro" : null);
import crypto from "node:crypto";
import { scrub } from "./_guard.js";

function verify(raw, header, secret) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=")).filter((a) => a.length === 2).map(([k, v]) => [k, v]));
  const t = +parts.t;
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false; // older than 5 minutes = replay
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  const sigs = header.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

async function db(path, method, body) {
  const key = process.env.SUPABASE_SECRET_KEY;
  const headers = { apikey: key, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`; // older service_role keys also need this header
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { method, headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status}: ${scrub(await r.text())}`);
}

export async function POST(request) {
  const raw = await request.text();
  if (!process.env.SUPABASE_SECRET_KEY || !process.env.SUPABASE_URL) return new Response("Not configured", { status: 500 });
  if (!verify(raw, request.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET)) return new Response("Bad signature", { status: 400 });

  const event = JSON.parse(raw);
  const o = event.data?.object || {};
  try {
    if (event.type === "checkout.session.completed" && o.mode === "subscription") {
      // The page sends "plus_<user id>" or "pro_<user id>" so we know who paid and for which plan.
      const m = /^(plus|pro)_([0-9a-f-]{36})$/i.exec(o.client_reference_id || "");
      if (!m) return new Response("No JobGoblin user on this payment", { status: 200 });
      await db("plans?on_conflict=user_id", "POST", { user_id: m[2], plan: m[1].toLowerCase(), stripe_customer_id: o.customer, stripe_subscription_id: o.subscription, updated_at: new Date().toISOString() });
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const active = event.type === "customer.subscription.updated" && ["active", "trialing", "past_due"].includes(o.status);
      const switched = planForPrice(o.items?.data?.[0]?.price?.id); // upgraded/downgraded in Stripe's billing page
      if (!active) await db(`plans?stripe_subscription_id=eq.${encodeURIComponent(o.id)}`, "PATCH", { plan: "free", updated_at: new Date().toISOString() });
      else if (switched) await db(`plans?stripe_subscription_id=eq.${encodeURIComponent(o.id)}`, "PATCH", { plan: switched, updated_at: new Date().toISOString() });
    }
  } catch (e) {
    console.error("Stripe webhook failed:", scrub(e.message));
    return new Response("Error", { status: 500 }); // Stripe will retry
  }
  return new Response("ok", { status: 200 });
}
