// Public settings the browser needs: how to reach Supabase, and the Stripe payment links.
// The "anon" key is meant to be public; secret keys never go here. Payment links are public Stripe pages.
// Real-payment links come from Vercel (STRIPE_LINK_PLUS, STRIPE_LINK_PRO, STRIPE_PORTAL_LINK) or the LIVE list below.
// Test-mode links are only shown to site owners, and test payments only upgrade owners (see supabase/functions/stripe-webhook).
const LIVE = { plus: null, pro: null, portal: null };
const TEST = {
  plus: "https://buy.stripe.com/test_eVq5kE9Kv8fGd3x0puaR200",
  pro: "https://buy.stripe.com/test_eVqeVe6yjcvWd3x3BGaR201",
  portal: "https://billing.stripe.com/p/login/test_eVq5kE9Kv8fGd3x0puaR200",
};
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    url: process.env.SUPABASE_URL || null,
    anonKey: process.env.SUPABASE_ANON_KEY || null,
    plans: {
      plus: { link: process.env.STRIPE_LINK_PLUS || LIVE.plus, testLink: TEST.plus, price: process.env.PRICE_PLUS || "$4.99", gold5h: +(process.env.PLUS_GOLD_5H || 20) },
      pro: { link: process.env.STRIPE_LINK_PRO || LIVE.pro, testLink: TEST.pro, price: process.env.PRICE_PRO || "$9.99", gold5h: +(process.env.PRO_GOLD_5H || 60) },
    },
    manageLink: process.env.STRIPE_PORTAL_LINK || LIVE.portal,
    testManageLink: TEST.portal,
  });
}
