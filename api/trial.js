import { student, adminDb, effectivePlan } from "./_guard.js";
// Gives a new student the free trial, when the site owner has switched trials on.
// Only accounts made after the switch went on get one, and only once. Students can't change plans themselves,
// so this runs on the server with the secret key (SUPABASE_SECRET_KEY in Vercel).

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const who = await student(req, res);
  if (!who) return;
  const { user } = who;
  try {
    const { data: [s] = [] } = await adminDb("app_settings?select=trial_days,trial_plan,trial_since&id=eq.1");
    if (!s || !(s.trial_days > 0) || !s.trial_since) return res.status(200).json({ granted: false });
    const { data: [row] = [] } = await adminDb(`plans?select=*&user_id=eq.${user.id}`);
    const now = effectivePlan(row);
    if (row && (row.plan !== "free" || row.trial_ends_at)) return res.status(200).json({ granted: false, ...now });
    if (!user.created_at || Date.parse(user.created_at) < Date.parse(s.trial_since)) return res.status(200).json({ granted: false });

    const endsAt = new Date(Date.now() + s.trial_days * 864e5).toISOString();
    await adminDb("plans?on_conflict=user_id", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { user_id: user.id, trial_plan: s.trial_plan, trial_ends_at: endsAt, updated_at: new Date().toISOString() },
    });
    return res.status(200).json({ granted: true, plan: s.trial_plan, days: s.trial_days, endsAt });
  } catch (e) {
    console.error("trial:", e.message);
    return res.status(200).json({ granted: false }); // never block a student over a trial problem
  }
}
