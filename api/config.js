// Public settings the browser needs to talk to Supabase.
// The "anon" key is meant to be public; the secret service key never goes here.
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    url: process.env.SUPABASE_URL || null,
    anonKey: process.env.SUPABASE_ANON_KEY || null,
    // Stripe links are public pages, so they're safe to share with the browser.
    plans: {
      plus: { link: process.env.STRIPE_LINK_PLUS || null, price: process.env.PRICE_PLUS || "$4.99", gold5h: +(process.env.PLUS_GOLD_5H || 20) },
      pro: { link: process.env.STRIPE_LINK_PRO || null, price: process.env.PRICE_PRO || "$9.99", gold5h: +(process.env.PRO_GOLD_5H || 60) },
    },
    manageLink: process.env.STRIPE_PORTAL_LINK || null,
  });
}
