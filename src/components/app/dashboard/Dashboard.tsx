"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CompanyLogo } from "@/components/jobs/CompanyLogo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ago, clock, dateOnly } from "@/lib/format";
import type { Application, Job, JobStatus } from "@/lib/types";
import { useApp } from "../AppContext";
import { Strength } from "../AppShell";
import { useWorkspace } from "../workspace";
import { DATE_LABEL } from "../workspace-ui/dialogs";

interface Allowance { cards?: { limit: number | null; left: number | null; resetAt: string | null }; messages?: { limit: number; left: number } | null; week?: { swiped: number; saved: number } }
interface Next { icon: IconName; title: string; why: string; go: string; run?: () => void; href?: string; job?: Job; tone?: "gold" }

const DAY = 864e5;
const daysUntil = (d: string) => Math.round((new Date(d + "T12:00:00").getTime() - new Date(new Date().toDateString() + " 12:00").getTime()) / DAY);
const whenLabel = (d: string) => { const n = daysUntil(d); return n < 0 ? `${-n} day${n === -1 ? "" : "s"} ago` : n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`; };
const STAGES: [JobStatus, string, IconName][] = [["saved", "Saved", "heart"], ["applied", "Applied", "send"], ["interview", "Interview", "chat"], ["offer", "Offer", "star"]];

export function Dashboard() {
  const { me, sb, plan, setDue, openDialog } = useApp();
  const W = useWorkspace();
  const [a, setA] = useState<Allowance | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => { sb.rpc("my_allowance").then(({ data, error }) => { if (!error && data) setA(data as Allowance); }); }, [sb, plan.plan]);

  const open = W.jobs.filter((j) => j.status !== "closed");
  const appFor = (j: Job) => W.apps.find((x) => x.job_id === j.id);
  const ready = W.apps.filter((x) => x.status === "ready");
  const dated = useMemo(() => W.jobs.filter((j) => j.status !== "closed" && j.next_date && daysUntil(j.next_date) >= -7)
    .sort((x, y) => x.next_date!.localeCompare(y.next_date!)), [W.jobs]);
  const soon = dated.filter((j) => daysUntil(j.next_date!) <= 2);
  useEffect(() => { if (W.loaded) setDue(soon.length + ready.length); }, [W.loaded, soon.length, ready.length, setDue]);

  const next = pickNext({ W, ready, dated, appFor, cardsLeft: a?.cards?.left ?? null });
  const sentThisWeek = W.apps.filter((x) => x.status === "applied" && now - Date.parse(x.updated_at) < 7 * DAY).length;
  const resume = W.docs.find((d) => d.kind === "resume"), letters = W.docs.filter((d) => d.kind === "cover_letter").length;
  const first = me.name.split(" ")[0];

  return (
    <div className="screen dash">
      <header className="dash-head">
        <p>{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</p>
        <h1>{first ? `Hi, ${first}` : "Your dashboard"}</h1>
      </header>

      {!W.loaded ? <div className="dash-skel" aria-busy="true" aria-label="Loading your dashboard"><i /><i /><i /></div> : (
        <div className="dash-grid">
          <div className="dash-main">
            <section className={`upnext-card${next.tone ? " " + next.tone : ""}`} aria-labelledby="un-h">
              <p className="eyebrow-sm">Up next</p>
              <div className="un-row">
                {next.job ? <CompanyLogo name={next.job.company || next.job.title} logo={next.job.logo_url} site={next.job.company_site} className="un-logo" eager />
                  : <span className="un-ico"><Icon name={next.icon} size={26} /></span>}
                <div className="un-text"><h2 id="un-h">{next.title}</h2><p>{next.why}</p></div>
              </div>
              {next.href ? <Link className="btn primary" href={next.href}><Icon name={next.icon} />{next.go}</Link>
                : <button className="btn primary" onClick={next.run}><Icon name={next.icon} />{next.go}</button>}
            </section>

            <section className="dash-sec" aria-labelledby="pl-h">
              <div className="dash-sec-h"><h2 id="pl-h">Your jobs</h2><Link href="/app/matches">All matches<Icon name="chevron" size={14} /></Link></div>
              <ol className="pipeline">
                {STAGES.map(([id, label, icon]) => {
                  const n = W.jobs.filter((j) => j.status === id).length;
                  return <li key={id}><Link href={`/app/matches?stage=${id}`} className={n ? "" : "zero"}><Icon name={icon} size={18} /><b>{n}</b><span>{label}</span></Link></li>;
                })}
              </ol>
              {!open.length && <p className="dash-empty">No matches yet. <Link href="/app">Swipe right on a job</Link> and it shows up here.</p>}
            </section>

            <section className="dash-sec" aria-labelledby="cu-h">
              <div className="dash-sec-h"><h2 id="cu-h">Coming up</h2></div>
              {dated.length ? <ul className="coming">{dated.slice(0, 6).map((j) => {
                const n = daysUntil(j.next_date!);
                return (
                  <li key={j.id}><Link href={`/app/matches?job=${j.id}`} className={n < 0 ? "late" : n <= 2 ? "soon" : ""}>
                    <span className="cu-when"><b>{whenLabel(j.next_date!)}</b><small>{dateOnly(j.next_date!)}</small></span>
                    <CompanyLogo name={j.company || j.title} logo={j.logo_url} site={j.company_site} />
                    <span className="cu-what"><b>{DATE_LABEL[j.status]}{n < 0 && j.status !== "interview" ? " (overdue)" : ""}</b><small>{j.title}{j.company ? ` · ${j.company}` : ""}</small></span>
                    <Icon name="chevron" size={16} className="chev" />
                  </Link></li>
                );
              })}</ul> : <p className="dash-empty">Nothing scheduled. Add an interview date or deadline to a match and it shows up here.</p>}
            </section>
          </div>

          <aside className="dash-side">
            <section className="dash-sec" aria-labelledby="td-h">
              <div className="dash-sec-h"><h2 id="td-h">Today</h2>{plan.plan !== "pro" && <button className="linkish" onClick={() => openDialog("plans")}>Plans</button>}</div>
              <ul className="tiles4">
                <li><Link href="/app"><Icon name="cards" size={18} /><b>{a?.cards?.left ?? "∞"}</b><span>{a?.cards?.limit ? `of ${a.cards.limit} job cards left` : "job cards: no daily limit"}</span></Link></li>
                <li><Link href="/app/chat"><Icon name="chat" size={18} /><b>{a?.messages ? a.messages.left : "∞"}</b><span>{a?.messages ? `of ${a.messages.limit} messages left` : "messages with Gobby"}</span></Link></li>
              </ul>
              {a?.cards?.left === 0 && a.cards.resetAt && <p className="dash-note">New cards at {clock(a.cards.resetAt)}.</p>}
            </section>
            <section className="dash-sec" aria-labelledby="wk-h">
              <div className="dash-sec-h"><h2 id="wk-h">This week</h2></div>
              <dl className="week">
                <div><dt>Jobs seen</dt><dd>{a?.week?.swiped ?? 0}</dd></div>
                <div><dt>Saved</dt><dd>{a?.week?.saved ?? 0}</dd></div>
                <div><dt>Sent</dt><dd>{sentThisWeek}</dd></div>
              </dl>
            </section>

            <section className="dash-sec" aria-labelledby="dc-h">
              <div className="dash-sec-h"><h2 id="dc-h">Your documents</h2><Link href="/app/profile#docs">All<Icon name="chevron" size={14} /></Link></div>
              {resume ? <Link className="docrow" href={`/app/docs/${resume.id}`}><span className="doc-ico"><Icon name="file" /></span><span><b>{resume.title}</b><small>Resume · edited {ago(resume.updated_at)}</small></span><Icon name="chevron" size={16} className="chev" /></Link>
                : <div className="docrow none"><span className="doc-ico"><Icon name="file" /></span><span><b>No resume yet</b><small>Gobby needs one to tailor your applications.</small></span><button className="btn sm" onClick={W.uploadResume}><Icon name="upload" />Upload</button></div>}
              {letters > 0 && <p className="dash-note">{letters} cover letter{letters === 1 ? "" : "s"} saved.</p>}
            </section>

            <div className="dash-strength"><Strength /></div>
          </aside>
        </div>
      )}
    </div>
  );
}

function pickNext({ W, ready, dated, appFor, cardsLeft }: { W: ReturnType<typeof useWorkspace>; ready: Application[]; dated: Job[]; appFor: (j: Job) => Application | undefined; cardsLeft: number | null }): Next {
  const jobOf = (x: Application) => W.jobs.find((j) => j.id === x.job_id);
  const r = ready.map((x) => [x, jobOf(x)] as const).find(([, j]) => j);
  if (r) return { icon: "check", title: `Your application for ${r[1]!.company || r[1]!.title} is ready`, why: "Check it over, then send it. It only takes a minute.", go: "Review & send", href: `/app/matches?job=${r[1]!.id}`, job: r[1]!, tone: "gold" };
  const iv = dated.find((j) => j.status === "interview" && daysUntil(j.next_date!) >= 0 && daysUntil(j.next_date!) <= 3);
  if (iv) return { icon: "chat", title: `Interview ${whenLabel(iv.next_date!).toLowerCase()} at ${iv.company || "your match"}`, why: "Practice with Gobby: one question at a time, with quick feedback.", go: "Practice now", run: () => W.practice(iv), job: iv, tone: "gold" };
  const dl = dated.find((j) => j.status === "saved" && daysUntil(j.next_date!) <= 3);
  if (dl) return { icon: "bolt", title: `Apply to ${dl.company || dl.title} ${daysUntil(dl.next_date!) < 0 ? "(the deadline passed)" : whenLabel(dl.next_date!).toLowerCase()}`, why: W.paid ? "Gobby can tailor your resume and cover letter for it." : "Gobby can write the cover letter for it.", go: W.paid ? "Get it ready" : "Write the cover letter", run: () => (W.paid ? W.prepare(dl) : W.letterFor(dl)), job: dl };
  const fu = dated.find((j) => j.status === "applied" && daysUntil(j.next_date!) <= 1);
  if (fu) return { icon: "letter", title: `Follow up with ${fu.company || "them"} about ${fu.title}`, why: "A short, polite email keeps you on their radar. Gobby drafts it.", go: "Draft the email", run: () => W.followUp(fu), job: fu };
  const fresh = W.jobs.find((j) => j.status === "saved" && !appFor(j));
  if (!W.docs.some((d) => d.kind === "resume")) return { icon: "file", title: "Add your resume", why: "Gobby uses it to tailor every application and to find better matches.", go: "Upload a resume", run: W.uploadResume };
  if (fresh) return { icon: "bolt", title: `Apply to ${fresh.title}${fresh.company ? ` at ${fresh.company}` : ""}`, why: `You saved it ${ago(fresh.created_at)}. ${W.paid ? "Gobby can get the application ready." : "Start with a cover letter."}`, go: W.paid ? "Get it ready" : "Write a cover letter", run: () => (W.paid ? W.prepare(fresh) : W.letterFor(fresh)), job: fresh };
  if (cardsLeft === 0) return { icon: "cards", title: "You've seen today's jobs", why: "New cards arrive tomorrow. Nice work.", go: "See my matches", href: "/app/matches" };
  return { icon: "cards", title: cardsLeft ? `${cardsLeft} new jobs to look at today` : "Find your next job", why: "Swipe right on the ones you like, left on the rest.", go: "Start swiping", href: "/app" };
}
