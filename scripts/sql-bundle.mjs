import fs from "node:fs";
import path from "node:path";

export const SQL_ORDER = ["chats-and-memory", "usage-limits", "dashboard", "usage-credit", "owner-and-trial", "trial-2fa", "admins", "applications", "job-swipe", "account", "company-logos", "job-match", "fair-plans", "chat-tools", "profile-photo"];

export function bundle(dir) {
  const parts = SQL_ORDER.map((name) => fs.readFileSync(path.join(dir, `${name}.sql`), "utf8").trim());
  return `begin;\n\n${parts.join("\n\n")}\n\ncommit;\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = path.join(process.cwd(), "supabase");
  fs.writeFileSync(path.join(dir, "all-in-one.sql"), bundle(dir));
  console.log("Wrote supabase/all-in-one.sql");
}
