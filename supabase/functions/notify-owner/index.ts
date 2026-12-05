// Tells the owner, by email and text, that something is waiting for their approval:
// a person who opened an invite link, or an admin asking to change the free trial.
// The message only says who is asking and links to JobGoblin. Approving still happens on the site, with the authenticator code.
// Secrets (Supabase → Edge Functions → Secrets):
//   OWNER_EMAIL, RESEND_API_KEY                       email through Resend (optional NOTIFY_FROM, e.g. "JobGoblin <alerts@jobgoblin.org>")
//   OWNER_PHONE, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM     texts through Twilio
// Any logged-in person can call this, but it only ever messages the owner, and only about rows that are
// really waiting in the database and haven't been announced yet, so calling it again sends nothing.

const SITE = "https://www.jobgoblin.org";
const env = (k: string) => Deno.env.get(k) || "";

function adminKey() {
  try { const k = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default; if (k) return k as string; } catch { /* fall back */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}
function headers() {
  const key = adminKey();
  const h: Record<string, string> = { apikey: key, "Content-Type": "application/json", Prefer: "return=minimal" };
  if (!key.startsWith("sb_secret_")) h.Authorization = `Bearer ${key}`;
  return h;
}
async function db(path: string, method = "GET", body?: unknown) {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, { method, headers: headers(), body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status}`);
  return method === "GET" ? r.json() : null;
}
async function emailOf(uid: string) {
  const r = await fetch(`${env("SUPABASE_URL")}/auth/v1/admin/users/${uid}`, { headers: headers() }).catch(() => null);
  const u = r && r.ok ? await r.json().catch(() => null) : null;
  return String((u && u.email) || "someone").slice(0, 120);
}
const SITES = ["https://www.jobgoblin.org", "https://jobgoblin.org"];
const cors = (req: Request): Record<string, string> => {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": SITES.includes(o) ? o : SITES[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
};
const plain = (s: string) => s.replace(/[<>&"']/g, "");

async function sendEmail(subject: string, lines: string[]) {
  if (!env("RESEND_API_KEY") || !env("OWNER_EMAIL")) return false;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("NOTIFY_FROM") || "JobGoblin <onboarding@resend.dev>", to: [env("OWNER_EMAIL")], subject, text: lines.join("\n") + `\n\nApprove or deny: ${SITE}/#/owner\n\nNothing changes until you approve it with your authenticator code.` }),
  }).catch(() => null);
  if (!r || !r.ok) console.error("notify-owner: email failed", r ? r.status : "network");
  return !!r && r.ok;
}
async function sendText(lines: string[]) {
  const sid = env("TWILIO_ACCOUNT_SID"), tok = env("TWILIO_AUTH_TOKEN");
  if (!sid || !tok || !env("TWILIO_FROM") || !env("OWNER_PHONE")) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST", headers: { Authorization: "Basic " + btoa(`${sid}:${tok}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ From: env("TWILIO_FROM"), To: env("OWNER_PHONE"), Body: ("JobGoblin: " + lines.join(" ") + ` Approve or deny at ${SITE}/#/owner`).slice(0, 480) }),
  }).catch(() => null);
  if (!r || !r.ok) console.error("notify-owner: text failed", r ? r.status : "network");
  return !!r && r.ok;
}

export async function handle(req: Request) {
  const CORS = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return new Response("Use POST", { status: 405, headers: CORS });
  try {
    const since = new Date(Date.now() - 864e5).toISOString(); // only things from the last day
    const [people, asks] = await Promise.all([
      db(`app_admins?select=user_id&status=eq.pending&notified_at=is.null&requested_at=gte.${since}&limit=10`),
      db(`trial_requests?select=id,requested_by,turn_on,days,plan_name&status=eq.pending&notified_at=is.null&created_at=gte.${since}&limit=10`),
    ]) as [{ user_id: string }[], { id: string; requested_by: string; turn_on: boolean; days: number; plan_name: string }[]];
    if (!people.length && !asks.length) return Response.json({ sent: 0 }, { headers: CORS });
    const lines: string[] = [];
    for (const p of people) lines.push(`${plain(await emailOf(p.user_id))} wants to become a JobGoblin admin.`);
    for (const a of asks) lines.push(`${plain(await emailOf(a.requested_by))} wants to turn the free trial ${a.turn_on ? `ON (${a.days} days of ${a.plan_name === "plus" ? "Plus" : "Pro"})` : "OFF"}.`);
    const subject = asks.length ? "JobGoblin: a free trial change needs your approval" : "JobGoblin: someone wants to be an admin";
    const [mail, text] = await Promise.all([sendEmail(subject, lines), sendText(lines)]);
    if (mail || text) { // only mark them announced once a message really went out
      const at = { notified_at: new Date().toISOString() };
      if (people.length) await db(`app_admins?user_id=in.(${people.map((p) => p.user_id).join(",")})`, "PATCH", at);
      if (asks.length) await db(`trial_requests?id=in.(${asks.map((a) => a.id).join(",")})`, "PATCH", at);
    }
    return Response.json({ sent: lines.length, email: mail, text }, { headers: CORS });
  } catch (e) {
    console.error("notify-owner:", (e as Error).message);
    return new Response("Could not send", { status: 500, headers: CORS });
  }
}

Deno.serve(handle);
