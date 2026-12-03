import { student, adminDb, isOwner, parseBody } from "./_guard.js";
// Owner tools: switch the free trial for new accounts on or off, and see how many students are using it.
// Only emails listed in OWNER_EMAILS in Vercel can use this.

async function settings() {
  const { data: [s] = [] } = await adminDb("app_settings?select=trial_days,trial_plan,trial_since,updated_at&id=eq.1");
  const count = async (path) => {
    const { range } = await adminDb(path, { prefer: "count=exact", headers: { Range: "0-0" } });
    return +((range || "").split("/")[1] || 0);
  };
  const [students, onTrial] = await Promise.all([
    count("profiles?select=user_id"),
    count(`plans?select=user_id&plan=eq.free&trial_ends_at=gt.${new Date().toISOString()}`),
  ]);
  return { trialDays: s?.trial_days || 0, trialPlan: s?.trial_plan || "pro", trialSince: s?.trial_since || null, students, onTrial };
}

export default async function handler(req, res) {
  const who = await student(req, res);
  if (!who) return;
  if (!isOwner(who.user)) return req.method === "GET" ? res.status(200).json({ owner: false }) : res.status(403).json({ error: "Owners only" });
  try {
    if (req.method === "GET") return res.status(200).json(await settings());
    const body = parseBody(req);
    const days = Math.round(+body?.trialDays);
    const plan = body?.trialPlan === "plus" ? "plus" : "pro";
    if (!(days >= 0 && days <= 30)) return res.status(400).json({ error: "Pick between 0 and 30 days." });
    const { data: [s] = [] } = await adminDb("app_settings?select=trial_days,trial_since&id=eq.1");
    // Trials go to accounts made after the switch goes on, so turning it on starts the clock.
    const since = days > 0 ? (s?.trial_days > 0 && s?.trial_since ? s.trial_since : new Date().toISOString()) : null;
    await adminDb("app_settings?on_conflict=id", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { id: 1, trial_days: days, trial_plan: plan, trial_since: since, updated_at: new Date().toISOString() },
    });
    return res.status(200).json(await settings());
  } catch (e) {
    console.error("owner:", e.message);
    return res.status(e.status === 503 ? 503 : 500).json({ error: e.status === 503 ? "Add SUPABASE_SECRET_KEY in Vercel to use owner tools." : "Couldn't save that. Try again." });
  }
}
