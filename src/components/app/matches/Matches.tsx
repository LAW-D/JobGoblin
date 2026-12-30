"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEdgeFade } from "@/lib/hooks";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Mark } from "@/components/brand/Logo";
import { Banner } from "@/components/jobs/Banner";
import { CompanyLogo } from "@/components/jobs/CompanyLogo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ago, dateOnly, safeUrl } from "@/lib/format";
import { LIMITS } from "@/lib/plans";
import { companyHue, sceneFor } from "@/lib/company";
import type { Application, Job, JobStatus } from "@/lib/types";
import { ScreenHead } from "../AppShell";
import { useApp } from "../AppContext";
import { DATE_LABEL, JobDialog, LetterDialog, ReviewDialog, STATUS } from "../workspace-ui/dialogs";
import { useWorkspace } from "../workspace";

const WIDE = "(min-width: 1320px)";
const useWide = () => useSyncExternalStore(
  (cb) => { const m = matchMedia(WIDE); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
  () => matchMedia(WIDE).matches, () => false);
const STAGES: [JobStatus, string][] = [["saved", "Saved"], ["applied", "Applied"], ["interview", "Interview"], ["offer", "Offer"], ["closed", "Closed"]];

export function Matches() {
  const W = useWorkspace();
  const { openDialog, plan, profile } = useApp();
  const params = useSearchParams(), want = params.get("job"), askStage = params.get("stage") as JobStatus | null;
  const [stage, setStage] = useState<JobStatus>(() => (askStage && askStage in STATUS ? askStage : "saved"));
  const [sheet, setSheet] = useState<Job | null>(null);
  const wide = useWide();
  const [tabsRef, tabsFade] = useEdgeFade<HTMLDivElement>();
  const [dlg, setDlg] = useState<{ kind: "job" | "letter" | "review"; job?: Job | null; app?: Application } | null>(null);

  const [linked, setLinked] = useState<string | null>(null);
  if (linked !== want) {
    const j = want ? W.jobs.find((x) => x.id === want) : undefined;
    if (!want || j) { setLinked(want); if (j) { setStage(j.status); setSheet(j); } }
  }
  useEffect(() => { if (linked) history.replaceState(null, "", "/app/matches"); }, [linked]);
  const count = (s: JobStatus) => W.jobs.filter((j) => j.status === s).length;
  const list = W.jobs.filter((j) => j.status === stage);
  const appFor = (j: Job) => W.apps.find((a) => a.job_id === j.id);
  const picked = sheet && W.jobs.find((j) => j.id === sheet.id);
  const sheetJob = wide ? (picked && picked.status === stage ? picked : list[0]) || null : picked;

  const next = (j: Job): { label: string; icon: IconName; run: () => void; primary?: boolean } => {
    const a = appFor(j);
    if (W.busyApps.has(j.id)) return { label: "Getting ready…", icon: "bolt", run: () => {} };
    if (a?.status === "ready") return { label: "Review & send", icon: "check", run: () => setDlg({ kind: "review", app: a }), primary: true };
    if (j.status === "saved") return W.paid ? { label: "Get it ready", icon: "bolt", run: () => W.prepare(j), primary: true } : { label: "Cover letter", icon: "letter", run: () => W.letterFor(j) };
    if (j.status === "interview") return { label: "Practice", icon: "chat", run: () => W.practice(j), primary: true };
    if (j.status === "applied") return { label: "Follow up", icon: "letter", run: () => W.followUp(j) };
    if (j.status === "offer") return { label: "Talk it over", icon: "chat", run: () => W.queueOffer(j), primary: true };
    return { label: "Details", icon: "chevron", run: () => setSheet(j) };
  };

  return (
    <div className="screen wide">
      <ScreenHead title="Matches" sub="Jobs you saved, from first swipe to offer.">
        <button className="btn" onClick={() => setDlg({ kind: "job", job: null })}><Icon name="plus" />Add a job</button>
      </ScreenHead>

      {plan.plan === "pro" && (
        <label className="switch autopilot">
          <input type="checkbox" checked={!!profile?.autopilot} onChange={(e) => W.setAutopilot(e.target.checked)} />
          <span>Autopilot<small>Once a day, when you open Matches or your dashboard, Gobby picks up to {LIMITS.pro.autopilot} new jobs that match you and gets the applications ready. You check them and send them yourself.</small></span>
        </label>
      )}

      {!W.loaded ? <p className="empty-note">Loading your matches…</p> : !W.jobs.length ? (
        <div className="empty-hero">
          <span className="eh-cards" aria-hidden="true"><i /><i /><Mark size={44} /></span>
          <h2>Matches start here</h2>
          <p>When you swipe right on a job, it lands here. Then Gobby helps you apply, practice and follow up.</p>
          <Link className="btn primary lg" href="/app">Start swiping</Link>
        </div>
      ) : (
        <>
          <div className="mgrid"><div className="mcol">
          <div ref={tabsRef} className={`stage-tabs ${tabsFade}`} role="tablist" aria-label="Stage">
            {STAGES.map(([k, l]) => <button key={k} role="tab" aria-selected={stage === k} onClick={() => setStage(k)}>{l}<span>{count(k)}</span></button>)}
          </div>

          {list.length ? (
            <div role="tabpanel" aria-label={STATUS[stage]}><ul className="mlist">
              {list.map((j) => {
                const a = appFor(j), n = next(j);
                return (
                  <li key={j.id} className={wide && sheetJob?.id === j.id ? "on" : undefined}>
                    <button className="mrow" onClick={() => setSheet(j)} aria-current={wide && sheetJob?.id === j.id ? "true" : undefined}>
                      <CompanyLogo name={j.company || j.title} logo={j.logo_url} site={j.company_site} />
                      <span className="mr-main"><b>{j.title}</b><span>{[j.company, j.location].filter(Boolean).join(" · ") || "Add the company"}</span>
                        <span className="mr-meta">
                          {a && <em className={`ap ${W.busyApps.has(j.id) ? "preparing" : a.status}`}>{W.busyApps.has(j.id) ? "Getting ready" : { preparing: "Getting ready", ready: "Ready to send", applied: "Sent", failed: "Didn't finish" }[a.status]}</em>}
                          {j.next_date && <small className="due">{DATE_LABEL[j.status]} {dateOnly(j.next_date)}</small>}
                          {!a && !j.next_date && <small>Saved {ago(j.created_at)}</small>}
                          {a?.auto && <small>Picked by Autopilot</small>}
                        </span></span>
                    </button>
                    <button className={`btn sm${n.primary ? " primary" : ""} mr-act`} onClick={n.run} disabled={W.busyApps.has(j.id)} aria-label={`${n.label}: ${j.title}`} title={n.label}><Icon name={n.icon} /><span className="mr-act-l">{n.label}</span></button>
                  </li>
                );
              })}
            </ul></div>
          ) : <p className="empty-note stage-empty">{stage === "saved" ? <>Nothing saved right now. <Link href="/app">Find more jobs</Link>.</> : `No jobs at ${STATUS[stage].toLowerCase()} yet. Move a job here from its details.`}</p>}
          {!W.paid && W.jobs.length > 0 && (
            <button className="upsell" onClick={() => openDialog("plans")}><Icon name="bolt" /><span><b>Let Gobby get applications ready</b>A tailored resume, cover letter and form answers for every match. On Plus and Pro.</span><Icon name="chevron" /></button>
          )}
          </div>
          {wide && (sheetJob ? <section className="mpane" aria-label={`${sheetJob.title} details`}>
            <JobPanel key={sheetJob.id} job={sheetJob} app={appFor(sheetJob)} W={W} onEdit={() => setDlg({ kind: "job", job: sheetJob })} onReview={(a) => setDlg({ kind: "review", app: a })} />
          </section> : <section className="mpane empty" aria-label="Details"><Mark size={40} /><p>Pick a job to see its next steps.</p></section>)}
          </div>
        </>
      )}

      {!wide && sheetJob && <JobSheet job={sheetJob} app={appFor(sheetJob)} W={W} onClose={() => setSheet(null)} onEdit={() => { setSheet(null); setDlg({ kind: "job", job: sheetJob }); }} onReview={(a) => setDlg({ kind: "review", app: a })} />}
      {dlg?.kind === "job" && <JobDialog job={dlg.job || null} onClose={() => setDlg(null)} onSaved={W.load} />}
      {dlg?.kind === "letter" && <LetterDialog jobs={W.jobs} onClose={() => setDlg(null)} onPick={W.letterFor} />}
      {dlg?.kind === "review" && dlg.app && <ReviewDialog app={dlg.app} job={W.jobs.find((j) => j.id === dlg.app!.job_id)} docs={W.docs} onClose={() => setDlg(null)} onApplied={W.load} />}
    </div>
  );
}

function JobSheet({ job, app, W, onClose, onEdit, onReview }: { job: Job; app?: Application; W: ReturnType<typeof useWorkspace>; onClose: () => void; onEdit: () => void; onReview: (a: Application) => void }) {
  return (
    <Modal onClose={onClose} className="sheet" labelledBy="js-title">
      <JobPanel job={job} app={app} W={W} onClose={onClose} onEdit={() => { onClose(); onEdit(); }} onReview={onReview} />
    </Modal>
  );
}

function JobPanel({ job: j, app: a, W, onClose, onEdit, onReview }: { job: Job; app?: Application; W: ReturnType<typeof useWorkspace>; onClose?: () => void; onEdit: () => void; onReview: (a: Application) => void }) {
  const url = safeUrl(j.url);
  const docs = W.docs.filter((d) => d.job_id === j.id);
  const [tint, setTint] = useState<number | null>(null);
  const name = j.company || j.title;
  const item = (icon: IconName, label: string, run: () => void, sub?: string, danger?: boolean) => (
    <li><button className={danger ? "danger" : undefined} onClick={run}><Icon name={icon} /><span><b>{label}</b>{sub && <small>{sub}</small>}</span><Icon name="chevron" className="chev" /></button></li>
  );
  return (
    <>
      <div className="sheet-banner" style={{ ["--h" as string]: tint ?? companyHue(name) } as React.CSSProperties}>
        <Banner scene={sceneFor({ title: j.title, company: j.company, description: j.posting })} />
        {onClose && <button className="iconbtn sheet-x" onClick={onClose} aria-label="Close"><Icon name="x" /></button>}
        <CompanyLogo name={name} logo={j.logo_url} site={j.company_site} className="sheet-logo" onTint={setTint} eager />
      </div>
      <div className="sheet-in has-banner">
        <div className="det-head2"><p>{[j.company || "Company not added", j.location].filter(Boolean).join(" · ")}</p><h2 id="js-title">{j.title}</h2></div>
        <div className="stage-pick" role="radiogroup" aria-label="Where this job is">
          {STAGES.map(([k, l]) => <button key={k} role="radio" aria-checked={j.status === k} onClick={() => W.setStatus(j, k)}>{l}</button>)}
        </div>
        {j.next_date && <p className="det-src">{DATE_LABEL[j.status]}: {dateOnly(j.next_date)}</p>}
        <ul className="sheet-list">
          {a?.status === "ready" || a?.status === "applied" ? item("check", a.status === "ready" ? "Review and send your application" : "Your sent application", () => onReview(a), "Resume, cover letter and form answers")
            : item("bolt", W.busyApps.has(j.id) ? "Getting your application ready…" : "Get my application ready", () => W.prepare(j), W.paid ? "Gobby tailors your resume, letter and answers" : "On Plus and Pro")}
          {item("letter", "Write a cover letter", () => W.letterFor(j))}
          {item("file", "Tailor my resume to it", () => W.tailorFor(j))}
          {item("chat", "Practice the interview", () => W.practice(j))}
          {url && <li><a href={url} target="_blank" rel="noopener noreferrer"><Icon name="link" /><span><b>Open the job posting</b><small>{new URL(url).hostname}</small></span><Icon name="chevron" className="chev" /></a></li>}
          {docs.map((d) => <li key={d.id}><Link href={`/app/docs/${d.id}`}><Icon name={d.kind === "resume" ? "file" : "letter"} /><span><b>{d.title}</b><small>Edited {ago(d.updated_at)}</small></span><Icon name="chevron" className="chev" /></Link></li>)}
          {item("edit", "Edit details and dates", onEdit)}
          {item("trash", "Remove from matches", async () => { if (await W.delJob(j)) onClose?.(); }, undefined, true)}
        </ul>
        {j.posting && <details className="posting"><summary>Job description</summary><p>{j.posting}</p></details>}
        {j.notes && <p className="det-src">{j.notes}</p>}
      </div>
    </>
  );
}
