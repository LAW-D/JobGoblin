import { json, readJson } from "@/lib/server/http";
import { requireStudent } from "@/lib/server/student";

export async function POST(req: Request) {
  const who = await requireStudent(req);
  if (who instanceof Response) return who;
  const { sb, user } = who;
  const body = await readJson<{ password?: string; confirm?: string }>(req, 2000);
  if (!body || body.confirm !== "DELETE") return json({ error: "Type DELETE to confirm." }, 400);
  const hasPassword = (user.identities || []).some((i) => i.provider === "email");
  if (hasPassword) {
    if (typeof body.password !== "string" || !body.password) return json({ error: "Type DELETE and your password to confirm." }, 400);
    if (!user.email) return json({ error: "This account has no email address." }, 400);
    const { error: authError } = await sb.auth.signInWithPassword({ email: user.email, password: body.password });
    if (authError) return json({ error: /rate|too many/i.test(authError.message) ? "Too many tries. Wait a minute and try again." : "That password isn't right." }, 401);
  }

  const { data, error } = await sb.rpc("delete_my_account");
  const r = data as { ok?: boolean; why?: string } | null;
  if (error || !r) return json({ error: "Account deletion isn't set up yet. Ask the site owner to run supabase/account.sql." }, 503);
  if (!r.ok) {
    const why: Record<string, string> = {
      paid: "Cancel your paid plan first (Manage plan). You can delete your account once the month you paid for ends.",
      owner: "Site owners can't delete their account from here. Remove yourself from app_owners in Supabase first.",
      fresh: hasPassword ? "Please type your password again." : "Confirm it's you again, then delete within 5 minutes.",
    };
    return json({ error: why[r.why || ""] || "Couldn't delete your account." }, 409);
  }
  await sb.auth.signOut({ scope: "global" }).catch(() => {});
  return json({ deleted: true });
}
