import { listChats } from "@/lib/chat/db";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppProvider, type Initial } from "@/components/app/AppContext";
import { AppShell } from "@/components/app/AppShell";
import { Wordmark } from "@/components/brand/Logo";
import { publicConfig } from "@/lib/plans";
import { accountsEnabled } from "@/lib/supabase/env";
import { serverClient } from "@/lib/supabase/server";
import type { AdminStatus, Job, OwnerSettings, Pending, Profile } from "@/lib/types";
import "@/styles/app-shell.css";
import "@/styles/dashboard.css";
import "@/styles/jobs.css";
import "@/styles/workspace.css";
import "@/styles/discover.css";
import "@/styles/matches.css";
import "@/styles/profile.css";
import "@/styles/builder.css";
import "@/styles/onboarding.css";

export const metadata: Metadata = { title: "Discover jobs", robots: { index: false, follow: false } };

function day(n: number) { return new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); }

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!accountsEnabled()) {
    return (
      <main className="setup-note" id="main">
        <Wordmark size={34} />
        <h1>Accounts aren&apos;t switched on yet</h1>
        <p>Whoever runs this site needs to add the Supabase settings (see the README). Until then, you can explore the <Link href="/#try">interactive demo</Link>.</p>
      </main>
    );
  }
  const sb = (await serverClient())!;
  const { data: auth } = await sb.auth.getUser();
  const user = auth.user;
  if (!user) redirect("/login?next=/app");

  const [profile, plan, owner, admin, chats, saved, recent, resumes, dueJobs, readyApps] = await Promise.all([
    sb.from("profiles").select("*").maybeSingle(),
    sb.from("plans").select("plan,trial_plan,trial_ends_at").maybeSingle(),
    sb.rpc("owner_settings"),
    sb.rpc("admin_status"),
    listChats(sb),
    sb.from("jobs").select("id", { count: "exact", head: true }).eq("status", "saved"),
    sb.from("jobs").select("*").neq("status", "closed").order("updated_at", { ascending: false }).limit(5),
    sb.from("documents").select("id", { count: "exact", head: true }).eq("kind", "resume"),
    sb.from("jobs").select("id", { count: "exact", head: true }).neq("status", "closed").gte("next_date", day(-7)).lte("next_date", day(2)),
    sb.from("applications").select("id", { count: "exact", head: true }).eq("status", "ready"),
  ]);
  const isOwner = !owner.error && owner.data?.owner ? (owner.data as OwnerSettings) : null;
  const pending = isOwner ? await sb.rpc("owner_pending") : null;
  const meta = user.user_metadata || {};
  const name = String(meta.name || meta.full_name || [meta.given_name, meta.family_name].filter(Boolean).join(" ") || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const initial: Initial = {
    me: { id: user.id, email: user.email || "", name },
    profile: profile.error ? undefined : ((profile.data as Profile) ?? null),
    plan: plan.data,
    owner: isOwner,
    admin: !isOwner && !admin.error && ["pending", "approved"].includes(admin.data?.admin) ? (admin.data as AdminStatus) : null,
    pending: (pending && !pending.error && (pending.data as Pending)) || { admins: [], requests: [] },
    chats: chats || [],
    config: publicConfig(),
    savedCount: saved.count || 0,
    recent: ((recent.data || []) as Job[]).map((j) => ({ id: j.id, title: j.title, company: j.company, status: j.status, logo_url: j.logo_url || "", company_site: j.company_site || "" })),
    hasResume: (resumes.count || 0) > 0,
    due: (dueJobs.count || 0) + (readyApps.count || 0),
  };
  return <AppProvider initial={initial}><AppShell>{children}</AppShell></AppProvider>;
}
