import { json } from "@/lib/server/http";
import { requireStudent } from "@/lib/server/student";

export const maxDuration = 30;

export async function POST(req: Request) {
  const who = await requireStudent(req);
  if (who instanceof Response) return who;
  const { sb, user } = who;
  const all = async (table: string, columns = "*", order = "created_at") => {
    const rows: unknown[] = [];
    for (let from = 0; from < 20_000; from += 1000) {
      const { data, error } = await sb.from(table).select(columns).order(order, { ascending: true }).range(from, from + 999);
      if (error || !data) break;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    return rows;
  };
  const one = async (table: string) => (await sb.from(table).select("*").maybeSingle()).data ?? null;
  const [profile, plan, memory, jobs, documents, versions, conversations, messages, applications] = await Promise.all([
    one("profiles"), one("plans"), one("memories"),
    all("jobs"), all("documents"), all("document_versions", "id,document_id,note,content,created_at", "id"),
    all("conversations"), all("messages", "id,conversation_id,role,content,created_at", "id"), all("applications"),
  ]);
  const file = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email, createdAt: user.created_at, name: user.user_metadata?.name ?? user.user_metadata?.full_name ?? null },
    profile, plan, memory, jobs, documents, documentVersions: versions, conversations, messages, applications,
  };
  return json(file, 200, { "Content-Disposition": `attachment; filename="jobgoblin-data-${new Date().toISOString().slice(0, 10)}.json"` });
}
