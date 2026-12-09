"use client";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { DateField } from "@/components/ui/DateField";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { safeUrl } from "@/lib/format";
import { downloadDocument } from "@/lib/documents/download";
import type { Application, DocSummary, Job, JobStatus } from "@/lib/types";
import { useApp } from "../AppContext";

export const DATE_LABEL: Record<JobStatus, string> = { saved: "Apply by", applied: "Follow up", interview: "Interview", offer: "Respond by", closed: "Date" };
export const STATUS: Record<JobStatus, string> = { saved: "Saved", applied: "Applied", interview: "Interview", offer: "Offer", closed: "Closed" };
const STATUS_OPTIONS = (Object.keys(STATUS) as JobStatus[]).map((k) => ({ value: k, label: STATUS[k] }));

export function JobDialog({ job, onClose, onSaved }: { job: Job | null; onClose: () => void; onSaved: () => void }) {
  const { sb, toast } = useApp();
  const [f, setF] = useState({ title: job?.title || "", company: job?.company || "", location: job?.location || "", status: job?.status || "saved", next_date: job?.next_date || "", url: job?.url || "", posting: job?.posting || "", notes: job?.notes || "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return setErr("Give the job a title.");
    let url = f.url.trim(); if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
    if (url) { try { new URL(url); } catch { return setErr("That link doesn't look right. Check it and try again."); } }
    const row = { ...f, title: f.title.trim(), company: f.company.trim(), location: f.location.trim(), url, next_date: f.next_date || null, updated_at: new Date().toISOString() };
    setBusy(true);
    const { error } = job ? await sb.from("jobs").update(row).eq("id", job.id) : await sb.from("jobs").insert(row);
    setBusy(false);
    if (error) return setErr("Couldn't save that job. Try again.");
    onClose(); onSaved(); toast(job ? "Job saved." : "Job added.");
  };
  return (
    <Modal onClose={onClose} labelledBy="job-title">
      <form onSubmit={save} noValidate>
        <h2 id="job-title">{job ? "Edit job" : "Add a job"}</h2>
        {!job && <p className="sub">Save jobs you want so Gobby can help you apply.</p>}
        <label className="fld">Job title<input required maxLength={200} placeholder="Cashier" value={f.title} onChange={set("title")} autoFocus aria-invalid={err.includes("title") || undefined} /></label>
        <div className="grid2"><label className="fld">Company<input maxLength={200} placeholder="Publix" value={f.company} onChange={set("company")} /></label><label className="fld">Location<input maxLength={200} placeholder="Miami, FL" value={f.location} onChange={set("location")} /></label></div>
        <div className="grid2"><label className="fld">Status<Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={STATUS_OPTIONS} /></label>
          <label className="fld"><span>Key date <small>deadline, interview or follow-up</small></span><DateField value={f.next_date} onChange={(v) => setF({ ...f, next_date: v })} placeholder="No date" /></label></div>
        <label className="fld">Link to the posting<input type="url" inputMode="url" maxLength={1000} placeholder="https://" value={f.url} onChange={set("url")} /></label>
        <label className="fld"><span>Job description <small>paste it so Gobby can tailor your resume and letter</small></span><textarea rows={5} maxLength={20000} value={f.posting} onChange={set("posting")} /></label>
        <label className="fld">Notes<textarea rows={2} maxLength={5000} value={f.notes} onChange={set("notes")} /></label>
        {err && <p className="errline" role="alert">{err}</p>}
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{job ? "Save changes" : "Save job"}</button></div>
      </form>
    </Modal>
  );
}

export function LetterDialog({ jobs, onClose, onPick }: { jobs: Job[]; onClose: () => void; onPick: (job: Job | null, details?: { title: string; company: string; posting: string }) => void }) {
  const { sb } = useApp();
  const [jobId, setJobId] = useState(""), [title, setTitle] = useState(""), [company, setCompany] = useState(""), [posting, setPosting] = useState(""), [keep, setKeep] = useState(true), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (jobId) { onClose(); return onPick(jobs.find((j) => j.id === jobId)!); }
    if (!title.trim()) return setErr("Tell Gobby the job title.");
    setBusy(true);
    if (keep) {
      const { data, error } = await sb.from("jobs").insert({ title: title.trim(), company: company.trim(), posting }).select("*").single();
      onClose();
      if (!error && data) return onPick(data as Job);
    } else onClose();
    onPick(null, { title: title.trim(), company: company.trim(), posting });
  };
  const open = jobs.filter((j) => j.status !== "closed");
  return (
    <Modal onClose={onClose} labelledBy="letter-title">
      <form onSubmit={go} noValidate>
        <h2 id="letter-title">Write a cover letter</h2>
        <p className="sub">Gobby drafts it from your resume and the job, then you can edit it together.</p>
        {open.length > 0 && <label className="fld">Which job?<Select value={jobId} onChange={setJobId} options={[{ value: "", label: "A job that isn't saved yet" }, ...open.map((j) => ({ value: j.id, label: j.title + (j.company ? " at " + j.company : "") }))]} /></label>}
        {!jobId && <>
          <div className="grid2"><label className="fld">Job title<input maxLength={200} placeholder="Barista" value={title} onChange={(e) => setTitle(e.target.value)} /></label><label className="fld">Company<input maxLength={200} placeholder="Starbucks" value={company} onChange={(e) => setCompany(e.target.value)} /></label></div>
          <label className="fld"><span>Job description <small>optional, but it makes the letter much better</small></span><textarea rows={4} maxLength={20000} value={posting} onChange={(e) => setPosting(e.target.value)} /></label>
          <label className="switch" style={{ fontWeight: 500, fontSize: 14 }}><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Add this job to my list</label>
        </>}
        {err && <p className="errline" role="alert">{err}</p>}
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Write my letter</button></div>
      </form>
    </Modal>
  );
}

export function ReviewDialog({ app: a, job, docs, onClose, onApplied }: { app: Application; job: Job | undefined; docs: DocSummary[]; onClose: () => void; onApplied: () => void }) {
  const { sb, toast } = useApp();
  const [copied, setCopied] = useState<number | null>(null);
  const url = safeUrl(job?.url), answers = Array.isArray(a.answers) ? a.answers : [];
  const mail = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(a.apply_email || "") ? a.apply_email : "";
  const dl = async (id: string) => { const { data } = await sb.from("documents").select("kind,content").eq("id", id).single(); try { await downloadDocument(data!.kind, data!.content, "pdf"); } catch (e) { toast((e as Error).message); } };
  const copy = async (i: number) => { try { await navigator.clipboard.writeText(answers[i].answer); setCopied(i); } catch { toast("Couldn't copy. Select the text and copy it yourself."); } };
  const email = async () => {
    const { data } = await sb.from("documents").select("content").eq("id", a.letter_doc!).single();
    const L = (data?.content || {}) as { greeting?: string; paragraphs?: string[]; closing?: string; name?: string };
    const body = [L.greeting, ...(L.paragraphs || []), L.closing, L.name].filter(Boolean).join("\n\n");
    location.href = `mailto:${encodeURIComponent(mail)}?subject=${encodeURIComponent(`Application: ${job?.title || ""}`.trim())}&body=${encodeURIComponent(body.slice(0, 1800))}`;
  };
  const applied = async () => {
    const at = new Date().toISOString();
    const r = await sb.from("applications").update({ status: "applied", updated_at: at }).eq("id", a.id);
    if (r.error) return toast("Couldn't save that. Try again.");
    if (job && job.status === "saved") await sb.from("jobs").update({ status: "applied", updated_at: at }).eq("id", job.id);
    onClose(); onApplied(); toast("Marked as applied. Good luck!");
  };
  const fileRow = (id: string | null, label: string) => id && docs.some((d) => d.id === id)
    ? <li key={id}><span>{label}</span><span className="btns"><a className="btn sm" href={`/app/docs/${id}`}>Open and edit</a><button type="button" className="btn sm" onClick={() => dl(id)}><Icon name="down" />PDF</button></span></li> : null;
  return (
    <Modal onClose={onClose} className="dlg wide" labelledBy="rev-title">
      <div className="in review">
        <h2 id="rev-title">{job?.title || "Your application"}</h2>
        <p className="sub">{job?.company || ""}{a.status === "applied" ? " · You marked this as applied." : ""}</p>
        <ol className="rsteps">
          <li><b>Check your files.</b> Gobby only used what&apos;s in your resume. Read them once before you send them.<ul className="olist">{fileRow(a.resume_doc, "Resume for this job")}{fileRow(a.letter_doc, "Cover letter")}</ul></li>
          {answers.length > 0 && <li><b>Answers for the form.</b> Copy each one in. Fill in anything in [brackets] yourself.
            <div className="answers">{answers.map((x, i) => <div className="ans" key={i}><div className="q">{x.question}</div><p>{x.answer}</p><button type="button" className="btn sm" onClick={() => copy(i)}><Icon name="copy" />{copied === i ? "Copied" : "Copy"}</button></div>)}</div></li>}
          <li><b>Send it.</b> {url ? "Open the posting and submit there." : "Go to the employer's site and submit there."}{mail && <> This posting also lists <b>{mail}</b>; the email button starts a message with your letter in it. Attach your resume PDF before sending.</>}
            <div className="btns" style={{ marginTop: 8 }}>{url && <a className="btn sm primary" href={url} target="_blank" rel="noopener noreferrer">Open the posting<Icon name="link" /></a>}{mail && a.letter_doc && <button type="button" className="btn sm" onClick={email}>Write the email</button>}</div></li>
        </ol>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Close</button>{a.status !== "applied" && <button type="button" className="btn primary" onClick={applied}>I sent it</button>}</div>
      </div>
    </Modal>
  );
}
