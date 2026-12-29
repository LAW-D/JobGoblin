import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const STUDENT = "11111111-1111-4111-8111-111111111111", OWNER = "22222222-2222-4222-8222-222222222222";
const LIVE_PLUS = "plink_1Us8EVJ0qVslICmaXKWZxTRx", LIVE_PRO = "plink_1Us8EWJ0qVslICma2MBPfINb", SANDBOX_PRO = "plink_1UiIk6Jg6nOvA9910QZUIPlA";
const env: Record<string, string> = { STRIPE_WEBHOOK_SECRET: "whsec_live", STRIPE_WEBHOOK_SECRET_TEST: "whsec_sandbox", SUPABASE_URL: "https://db", SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}' };

type Row = { user_id: string; plan: string; stripe_subscription_id?: string };
let rows: Row[] = [];
const planFor = (id: string) => rows.find((r) => r.user_id === id)?.plan || "free";

vi.stubGlobal("Deno", { env: { get: (k: string) => env[k] }, serve: () => {} });
vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
  const u = new URL(url), eq = (k: string) => (u.searchParams.get(k) || "").replace("eq.", "");
  if (u.pathname.endsWith("/app_owners")) return Response.json(eq("user_id") === OWNER ? [{ user_id: OWNER }] : []);
  if (init.method === "GET") return Response.json(rows.filter((r) => r.user_id === eq("user_id")));
  const body = JSON.parse(init.body!);
  if (init.method === "POST") rows = [...rows.filter((r) => r.user_id !== body.user_id), body];
  else rows = rows.map((r) => (r.stripe_subscription_id === eq("stripe_subscription_id") ? { ...r, ...body } : r));
  return new Response(null, { status: 204 });
});

// The function runs on Deno, so it is loaded by address and left out of the site's type check.
const { handle } = (await import(new URL("../../supabase/functions/stripe-webhook/index.ts", import.meta.url).href)) as { handle: (r: Request) => Promise<Response> };

async function send(type: string, object: object, { livemode = true, secret = "" } = {}) {
  const raw = JSON.stringify({ type, livemode, data: { object } }), t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret || (livemode ? "whsec_live" : "whsec_sandbox")).update(`${t}.${raw}`).digest("hex");
  return (await handle(new Request("https://fn", { method: "POST", body: raw, headers: { "stripe-signature": `t=${t},v1=${v1}` } }))).status;
}
const checkout = (link: string, extra: object = {}) => ({ mode: "subscription", payment_status: "paid", payment_link: link, client_reference_id: `plus_${STUDENT}`, customer: "cus_1", subscription: "sub_1", ...extra });
const sub = (plan: string, status = "active") => ({ id: "sub_1", status, items: { data: [{ price: { id: "price_x", metadata: { plan } } }] } });

describe("Stripe webhook (who gets which plan)", () => {
  beforeEach(() => { rows = []; });

  it("gives the plan that was paid for, whatever the address bar says", async () => {
    await send("checkout.session.completed", checkout(LIVE_PLUS, { client_reference_id: `pro_${STUDENT}` }));
    expect(planFor(STUDENT)).toBe("plus");
  });
  it("never lets a second payment replace a plan that's running", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await send("checkout.session.completed", checkout(LIVE_PRO));
    await send("checkout.session.completed", checkout(LIVE_PLUS, { subscription: "sub_other" }));
    await send("customer.subscription.deleted", { ...sub("plus", "canceled"), id: "sub_other" });
    expect(planFor(STUDENT)).toBe("pro");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("REFUND NEEDED"));
  });
  it("waits for slow payments to clear", async () => {
    await send("checkout.session.completed", checkout(LIVE_PRO, { payment_status: "unpaid" }));
    expect(planFor(STUDENT)).toBe("free");
    await send("checkout.session.async_payment_succeeded", checkout(LIVE_PRO));
    expect(planFor(STUDENT)).toBe("pro");
  });
  it("refuses a real payment signed with the sandbox key", async () => {
    expect(await send("checkout.session.completed", checkout(LIVE_PRO), { secret: "whsec_sandbox" })).toBe(400);
    expect(planFor(STUDENT)).toBe("free");
  });
  it("ignores sandbox purchases from anyone but an owner", async () => {
    await send("checkout.session.completed", checkout(SANDBOX_PRO), { livemode: false });
    await send("checkout.session.completed", checkout(SANDBOX_PRO, { client_reference_id: `pro_${OWNER}`, subscription: "sub_2" }), { livemode: false });
    expect([planFor(STUDENT), planFor(OWNER)]).toEqual(["free", "pro"]);
  });
  it("knows both live prices by their ID", async () => {
    await send("checkout.session.completed", checkout(LIVE_PLUS));
    for (const [id, plan] of [["price_1Us8E9J0qVslICmaKiKjdQch", "pro"], ["price_1Us8E8J0qVslICmaBgtO6j0E", "plus"]]) {
      await send("customer.subscription.updated", { id: "sub_1", status: "active", items: { data: [{ price: { id, metadata: {} } }] } });
      expect(planFor(STUDENT)).toBe(plan);
    }
  });
  it("follows plan switches, and goes back to Free when the plan ends", async () => {
    await send("checkout.session.completed", checkout(LIVE_PLUS));
    await send("customer.subscription.updated", sub("pro"));
    expect(planFor(STUDENT)).toBe("pro");
    await send("customer.subscription.updated", sub("pro", "past_due"));
    expect(planFor(STUDENT)).toBe("pro");
    await send("customer.subscription.deleted", sub("pro", "canceled"));
    await send("customer.subscription.updated", sub("pro"));
    expect(planFor(STUDENT)).toBe("free");
  });
});
