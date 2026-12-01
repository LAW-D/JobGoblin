// Public settings the browser needs to talk to Supabase.
// The "anon" key is meant to be public; the secret service key never goes here.
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    url: process.env.SUPABASE_URL || null,
    anonKey: process.env.SUPABASE_ANON_KEY || null,
  });
}
