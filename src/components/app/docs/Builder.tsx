"use client";
import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Mark } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { Markdown } from "@/components/ui/Markdown";
import { ago } from "@/lib/format";
import { downloadDocument } from "@/lib/documents/download";
import { isEmptyDoc, normalize, normalizeResume, type Letter, type Resume, type Section, type Template } from "@/lib/documents/shape";
import type { DocKind, Job } from "@/lib/types";
import { useApp } from "../AppContext";
import { pendingAsk } from "../docs";
import { ImportError, importResume, pickFiles, RESUME_TYPES } from "../files";
import { AiErrorMessage, type AiErrorData } from "../plans";
import { Paper } from "./Paper";

type Content = Resume | Letter;
interface Doc { id: string; kind: DocKind; title: string; job_id: string | null; content: Content }
interface Msg { role: "user" | "assistant"; content: string; note?: string; changed?: string[]; undone?: boolean; key?: number }
interface Version { id: number; note: string; created_at: string; content: Content }
const LABEL: Record<string, string> = { name: "Contact", email: "Contact", phone: "Contact", location: "Contact", links: "Contact", headline: "Headline", summary: "Summary", experience: "Experience", education: "Education", projects: "Projects", skills: "Skills", extras: "More sections", order: "Section order", paragraphs: "Letter", greeting: "Letter", closing: "Letter", date: "Letter", recipient: "Who it's for" };
const SEC_TITLE: Record<Section, string> = { summary: "Summary", experience: "Experience", education: "Education", projects: "Projects", skills: "Skills", extras: "More sections" };
const BLANK = {
  experience: () => ({ title: "", org: "", location: "", start: "", end: "", bullets: [] }),
  education: () => ({ school: "", degree: "", location: "", start: "", end: "", details: [] }),
  projects: () => ({ name: "", role: "", start: "", end: "", bullets: [] }),
  extras: () => ({ label: "", items: [] }),
};
type ArrKey = keyof typeof BLANK;
const TEMPLATES: { value: Template; label: string }[] = [{ value: "classic", label: "Classic" }, { value: "modern", label: "Modern" }, { value: "compact", label: "Compact" }];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const threadKey = (id: string) => "jg-thread:" + id;

export function Builder({ id }: { id: string }) {
  const app = useApp();
  const { sb, toast, me, ask } = app;
  const [doc, setDoc] = useState<Doc | null>(null);
  const [status, setStatus] = useState<"loading" | "missing" | "ready">("loading");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [resumes, setResumes] = useState<{ id: string; title: string; content: Resume }[]>([]);
  const [letterResumeId, setLetterResumeId] = useState<string | null>(null);
  const [tab, setTab] = useState<"edit" | "ask" | "preview">("edit");
  const [thread, setThread] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [askError, setAskError] = useState<{ data: AiErrorData; status: number } | null>(null);
  const [saved, setSaved] = useState("Saved");
  const [histOpen, setHistOpen] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [viewing, setViewing] = useState<(Version & { n: number }) | null>(null);
  const [flash, setFlash] = useState<string[]>([]);
  const [formKey, setFormKey] = useState(0);
  const [open, setOpen] = useState(new Set(["contact", "experience", "education", "you", "to", "letter"]));
  const [dlOpen, setDlOpen] = useState(false), [dlBusy, setDlBusy] = useState<string | null>(null);
  const docRef = useRef<Doc | null>(null);
  const undo = useRef(new Map<number, Content>());
  const saveT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false), changed = useRef(false), lastVersion = useRef(0), msgKey = useRef(0);
  const [undoable, setUndoable] = useState<Set<number>>(new Set());
  const saveAgain = useRef<() => void>(() => {});
  useEffect(() => { docRef.current = doc; }, [doc]);

  const addVersion = useCallback(async (note: string, d = docRef.current) => {
    if (!d) return;
    const { error } = await sb.from("document_versions").insert({ document_id: d.id, content: d.content, note: note.slice(0, 300) });
    if (!error) { lastVersion.current = Date.now(); changed.current = false; setVersions(null); }
  }, [sb]);
  const saveNow = useCallback(async (d = docRef.current) => {
    if (saveT.current) clearTimeout(saveT.current);
    pending.current = false;
    if (!d) return;
    const { error } = await sb.from("documents").update({ title: d.title.trim() || "Untitled", content: d.content, job_id: d.job_id || null, updated_at: new Date().toISOString() }).eq("id", d.id);
    setSaved(error ? "Not saved" : "Saved");
    if (error) { toast("Couldn't save your changes. Check your connection.", { action: "Try again", onAction: () => saveAgain.current() }); return; }
    if (changed.current && Date.now() - lastVersion.current > 10 * 60e3) await addVersion("Your edits", d);
  }, [sb, toast, addVersion]);
  useEffect(() => { saveAgain.current = () => { saveNow(); }; }, [saveNow]);
  const queueSave = useCallback(() => {
    pending.current = true; setSaved("Saving…");
    if (saveT.current) clearTimeout(saveT.current);
    saveT.current = setTimeout(() => saveNow(), 700);
  }, [saveNow]);
  const edit = (fn: (c: Content) => void, restructure = false) => {
    setDoc((d) => { if (!d) return d; const c = clone(d.content); fn(c); const n = { ...d, content: c }; docRef.current = n; return n; });
    changed.current = true; queueSave(); if (restructure) setFormKey((k) => k + 1);
  };
  useEffect(() => {
    const hide = () => { if (!document.hidden || !docRef.current) return; if (pending.current) saveNow(); else if (changed.current) addVersion("Your edits"); };
    const unload = (e: BeforeUnloadEvent) => { if (pending.current) { saveNow(); e.preventDefault(); } };
    document.addEventListener("visibilitychange", hide); window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("visibilitychange", hide); window.removeEventListener("beforeunload", unload);
      const d = docRef.current;
      if (pending.current) saveNow(d).then(() => { if (changed.current) addVersion("Your edits", d); });
      else if (changed.current) addVersion("Your edits", d);
    };
  }, [saveNow, addVersion]);

  const keepThread = (t: Msg[]) => { try { localStorage.setItem(threadKey(id), JSON.stringify(t.slice(-30).map(({ role, content, note, changed: c, undone }) => ({ role, content, note, changed: c, undone })))); } catch {} };
  const job = jobs.find((j) => j.id === doc?.job_id) || null;

  const threadNow = thread, jobsNow = jobs, resumesNow = resumes, letterNow = letterResumeId;
  async function send(text: string, ctx?: { d: Doc; thread: Msg[]; jobs: Job[]; resumes: { id: string; content: Resume }[]; letterResumeId: string | null }) {
    text = text.trim();
    const d = ctx?.d || docRef.current, thread = ctx?.thread || threadNow, jobs = ctx?.jobs || jobsNow, resumes = ctx?.resumes || resumesNow, letterResumeId = ctx ? ctx.letterResumeId : letterNow;
    if (busy || !text || !d) return;
    setTab("ask"); setAskError(null);
    const mine: Msg = { role: "user", content: text };
    const next = [...thread, mine];
    setThread(next); setBusy(true);
    if (pending.current) await saveNow(d);
    if (changed.current) await addVersion("Your edits", d);
    const before = clone(d.content);
    const jb = jobs.find((j) => j.id === d.job_id);
    const lr = resumes.find((r) => r.id === letterResumeId);
    const r = await app.api<{ reply?: string; content?: Content; changed?: string[]; note?: string }>("/api/doc", {
      mode: "assist", kind: d.kind, content: d.content, messages: next.slice(-12).map(({ role, content }) => ({ role, content })),
      ...(jb ? { job: { title: jb.title, company: jb.company, location: jb.location, posting: jb.posting } } : {}),
      ...(d.kind === "cover_letter" && lr ? { resume: lr.content } : {}),
    });
    setBusy(false);
    if (!r.ok) { setThread(thread); setAskError({ data: r.data, status: r.status }); return; }
    const m: Msg = { role: "assistant", content: r.data.reply || "Done." };
    if (r.data.content) {
      const nd = { ...d, content: normalize(d.kind, { ...r.data.content, template: d.content.template }, me) };
      setDoc(nd); docRef.current = nd; setFormKey((k) => k + 1);
      m.changed = [...new Set((r.data.changed || []).map((k) => LABEL[k] || k))]; m.note = r.data.note; m.key = ++msgKey.current; undo.current.set(m.key, before); setUndoable((s) => new Set(s).add(m.key!));
      setFlash(r.data.changed || []); setTimeout(() => setFlash([]), 1800);
      await saveNow(nd); await addVersion(`Gobby: ${r.data.note || "edited"}`, nd);
    }
    const all = [...next, m]; setThread(all); keepThread(all);
  }
  const opened = useEffectEvent(async ({ data, error }: { data: (Omit<Doc, "content"> & { content: Parameters<typeof normalize>[1] }) | null; error: unknown }) => {
    if (error || !data) { setStatus("missing"); return; }
    const d: Doc = { id: data.id, kind: data.kind, title: data.title, job_id: data.job_id, content: normalize(data.kind, data.content, me) };
    setDoc(d); docRef.current = d;
    let stored: Msg[] = [];
    try { stored = JSON.parse(localStorage.getItem(threadKey(id)) || "[]"); } catch {}
    setThread(stored);
    const [j, r] = await Promise.all([
      sb.from("jobs").select("id,title,company,location,posting,status").order("updated_at", { ascending: false }),
      d.kind === "cover_letter" ? sb.from("documents").select("id,title,content,updated_at").eq("kind", "resume").order("updated_at", { ascending: false }) : Promise.resolve({ data: [] }),
    ]);
    setJobs((j.data || []) as Job[]);
    const rs = (r.data || []) as { id: string; title: string; content: Resume }[]; setResumes(rs);
    let pick: string | null = null; try { pick = localStorage.getItem("jg-letter-resume:" + id); } catch {}
    const lrId = rs.find((x) => x.id === pick)?.id || rs[0]?.id || null;
    setLetterResumeId(lrId);
    const q = pendingAsk.take(id);
    setTab(q || isEmptyDoc(d.kind, d.content) ? "ask" : "edit");
    setStatus("ready");
    if (q) send(q, { d, thread: stored, jobs: (j.data || []) as Job[], resumes: rs, letterResumeId: lrId });
  });
  useEffect(() => {
    let gone = false;
    (async () => {
      const res = await sb.from("documents").select("*").eq("id", id).maybeSingle();
      if (!gone) await opened(res);
    })();
    return () => { gone = true; };
  }, [id, sb]);

  async function undoChange(m: Msg) {
    const before = m.key !== undefined ? undo.current.get(m.key) : undefined, d = docRef.current;
    if (!before || !d) return;
    undo.current.delete(m.key!); setUndoable((s) => { const n = new Set(s); n.delete(m.key!); return n; });
    const nd = { ...d, content: before }; setDoc(nd); docRef.current = nd; setFormKey((k) => k + 1);
    const t = thread.map((x) => (x === m ? { ...x, undone: true } : x)); setThread(t); keepThread(t);
    await saveNow(nd); await addVersion(`Undid Gobby's change${m.note ? ": " + m.note : ""}`, nd);
  }
  async function uploadInto() {
    const d = docRef.current;
    const [f] = await pickFiles(RESUME_TYPES);
    if (!f || !d) return;
    if (!isEmptyDoc(d.kind, d.content) && !(await ask({ title: "Replace this resume?", body: "What's in this resume will be replaced by the one you upload. The current version stays in History.", confirm: "Replace" }))) return;
    setTab("ask"); setBusy(true); setAskError(null);
    const t = [...thread, { role: "user" as const, content: `Uploaded ${f.name}` }]; setThread(t);
    try {
      const content = await importResume(f, app.api);
      if (changed.current) await addVersion("Your edits", d);
      const nd = { ...d, content: normalizeResume({ ...content, template: d.content.template }, me) };
      setDoc(nd); docRef.current = nd; setFormKey((k) => k + 1);
      const all = [...t, { role: "assistant" as const, content: "Got it. Your resume is in. Check each section, then ask me to make it stronger." }];
      setThread(all); keepThread(all);
      await saveNow(nd); await addVersion(`Uploaded from ${f.name}`, nd);
    } catch (e) { setThread(thread); setAskError(e instanceof ImportError ? { data: e.data, status: e.status } : { data: { error: (e as Error).message }, status: 400 }); }
    setBusy(false);
  }


  useEffect(() => {
    if (!histOpen || versions || !doc) return;
    sb.from("document_versions").select("id,note,created_at,content").eq("document_id", doc.id).order("id", { ascending: false }).limit(50)
      .then(({ data }) => setVersions(((data || []) as Version[]).map((v) => ({ ...v, content: normalize(doc.kind, v.content, me) }))));
  }, [histOpen, versions, doc, sb, me]);
  async function restore() {
    const d = docRef.current, v = viewing;
    if (!d || !v) return;
    if (changed.current) await addVersion("Your edits", d);
    const nd = { ...d, content: v.content }; setDoc(nd); docRef.current = nd; setViewing(null); setFormKey((k) => k + 1);
    await saveNow(nd); await addVersion(`Restored version ${v.n}`, nd);
    toast(`Restored version ${v.n}.`);
  }
  async function download(type: "pdf" | "docx") {
    setDlOpen(false); setDlBusy(type);
    try { if (pending.current) await saveNow(); await downloadDocument(doc!.kind, viewing ? viewing.content : doc!.content, type); }
    catch (e) { toast((e as Error).message); }
    setDlBusy(null);
  }

  if (status !== "ready" || !doc) {
    return (
      <div className="builder"><div className="bhead"><Link className="back" href="/app/profile"><Icon name="back" /><span>Profile</span></Link><span className="saved">{status === "loading" ? "Loading…" : ""}</span></div>
        {status === "missing" && <div className="dash"><h1>That document isn&apos;t here anymore.</h1><p className="empty-note">It may have been deleted.</p><p><Link className="btn primary" href="/app/profile">Back to your profile</Link></p></div>}
      </div>
    );
  }

  const c = doc.content, kind = doc.kind;
  const quick: [string, string][] = kind === "resume"
    ? isEmptyDoc(kind, c) ? [["Build it with me", "Help me build my resume step by step. Ask me one question at a time."], ["Upload my resume", "#upload"]]
      : [["Make my bullets stronger", "Make my bullet points stronger and more specific, without making anything up."], ["Write a short summary", "Write a short summary for the top of my resume."],
        ["Tailor it to a job", job ? `Tailor my resume to the ${job.title} job${job.company ? " at " + job.company : ""}. Keep everything truthful and tell me what you changed.` : "#job"],
        ["Fix grammar and consistency", "Fix any grammar, spelling and formatting inconsistencies."], ["Fit it on one page", "Tighten it so it fits on one page."]]
    : !(c as Letter).paragraphs.length ? [["Write a first draft", "Write a first draft of my cover letter for this job."]]
      : [["Make it shorter", "Make it shorter, around 220 words."], ["Sound more confident", "Make it sound more confident without bragging."], ["Match the job posting", "Make it match the job posting more closely."], ["Fix grammar", "Fix any grammar and spelling mistakes."]];
  const intro = kind === "resume"
    ? isEmptyDoc(kind, c) ? "Let's build your resume together. Tell me where you go to school and about any jobs, volunteering, clubs or sports you've done, and I'll write it up. Already have a resume? Upload it and I'll bring it in."
      : "Ask me to change anything: stronger bullet points, a short summary, tailoring it to a job, or fitting it on one page. I edit it directly, and you can undo any change."
    : (c as Letter).paragraphs.length ? "Ask me to change anything: shorter, more confident, or a closer match to the job."
      : job ? `I'll write a first draft for the ${job.title} job${job.company ? " at " + job.company : ""}, using your resume.` : "Pick the job this letter is for in the Edit tab, or just tell me the role and company, and I'll write a first draft.";
  const pickJob = (jid: string) => {
    const j = jobs.find((x) => x.id === jid) || null;
    setDoc((d) => { if (!d) return d; const n = { ...d, job_id: j?.id || null }; if (j && d.kind === "cover_letter" && !(d.content as Letter).recipient.company && j.company) { n.content = clone(d.content); (n.content as Letter).recipient.company = j.company; setFormKey((k) => k + 1); } docRef.current = n; return n; });
    queueSave();
  };
  const jobSelect = (labelText: string) => (
    <label className="fld">{labelText}<Select value={doc.job_id || ""} onChange={pickJob}
      options={[{ value: "", label: jobs.length ? "No job picked" : "No saved jobs yet" }, ...jobs.map((j) => ({ value: j.id, label: j.title + (j.company ? " at " + j.company : "") }))]} /></label>
  );

  return (
    <div className="builder" data-tab={tab}>
      <div className="bhead">
        <Link className="back" href="/app/profile"><Icon name="back" /><span>Profile</span></Link>
        <input className="btitle" value={doc.title} aria-label="Document name" maxLength={120} onChange={(e) => { const t = e.target.value; setDoc((d) => { const n = d && { ...d, title: t }; docRef.current = n; return n; }); queueSave(); }} />
        <span className="saved" aria-live="polite">{saved}</span>
        <div className="spacer" />
        <Select className="sm" aria-label="Look" value={c.template} onChange={(v) => edit((x) => { x.template = v; })} options={TEMPLATES} />
        <button className="btn sm" onClick={() => { setHistOpen(!histOpen); if (histOpen) setViewing(null); }} aria-pressed={histOpen}><Icon name="clock" />History</button>
        <div className="menuwrap">
          <button className="btn sm primary" aria-haspopup="menu" aria-expanded={dlOpen} onClick={() => setDlOpen(!dlOpen)} disabled={!!dlBusy}><Icon name="down" />{dlBusy === "pdf" ? "Making PDF…" : dlBusy === "docx" ? "Making Word file…" : "Download"}</button>
          {dlOpen && <div className="pop" role="menu" onKeyDown={(e) => e.key === "Escape" && setDlOpen(false)}>
            <button role="menuitem" autoFocus onClick={() => download("pdf")}><Icon name="file" />PDF, best for applying</button>
            <button role="menuitem" onClick={() => download("docx")}><Icon name="edit" />Word, to edit in Word or Google Docs</button>
          </div>}
        </div>
      </div>
      <div className={`bbody${histOpen ? " hist-open" : ""}`} style={{ position: "relative" }}>
        <div className="bpanel">
          <div className="btabs" role="tablist" aria-label="Builder">
            <button role="tab" aria-selected={tab === "edit"} onClick={() => setTab("edit")}>Edit</button>
            <button role="tab" aria-selected={tab === "ask"} onClick={() => setTab("ask")}>Ask Gobby</button>
            <button role="tab" className="pv" aria-selected={tab === "preview"} onClick={() => setTab("preview")}>Preview</button>
          </div>
          <div className="bedit" hidden={tab === "ask"} role="tabpanel" key={formKey}>
            {kind === "cover_letter" ? <LetterForm c={c as Letter} edit={edit} open={open} setOpen={setOpen} jobSelect={jobSelect} resumes={resumes} letterResumeId={letterResumeId}
              setLetterResumeId={(v) => { setLetterResumeId(v); try { localStorage.setItem("jg-letter-resume:" + id, v); } catch {} }} />
              : <ResumeForm c={c as Resume} edit={edit} open={open} setOpen={setOpen} />}
          </div>
          <div className="bchat" hidden={tab !== "ask"} role="tabpanel">
            <div className="thread" aria-live="polite">
              {kind === "resume" && jobSelect("Tailoring for")}
              <div className="tmsg bot"><Mark size={26} className="mini" /><div><p>{intro}</p></div></div>
              {thread.map((m, i) => m.role === "user" ? <div className="tmsg me" key={i}>{m.content}</div> : (
                <div className="tmsg bot" key={i}><Mark size={26} className="mini" /><div><Markdown text={m.content} />
                  {m.changed && m.changed.length > 0 && <div className="change">{m.undone ? "Undone." : <><span>Changed: <b>{m.changed.join(", ")}</b></span>{m.key !== undefined && undoable.has(m.key) && <button className="btn sm quiet" onClick={() => undoChange(m)}>Undo</button>}</>}</div>}
                </div></div>))}
              {askError && <div className="tmsg bot"><Mark size={26} className="mini" /><div><AiErrorMessage data={askError.data} status={askError.status} /></div></div>}
              {busy && <div className="tmsg bot"><Mark size={26} className="mini" /><div className="thinking"><span className="dot" /><span className="dot" /><span className="dot" />{kind === "resume" ? "Working on your resume" : "Working on your letter"}</div></div>}
              <ThreadEnd dep={thread.length + (busy ? 1 : 0)} />
            </div>
            <div>
              {!busy && <div className="quick">{quick.map(([t, q]) => <button key={t} type="button" onClick={() => {
                if (q === "#upload") return uploadInto();
                if (q === "#job") return toast(jobs.length ? "Pick the job to tailor it to, above." : "Save a job in Discover first, or paste the job posting here.");
                send(q);
              }}>{t}</button>)}</div>}
              <AskBox busy={busy} kind={kind} onSend={(t) => send(t)} />
            </div>
          </div>
        </div>
        <Preview kind={kind} content={viewing ? viewing.content : c} flash={flash}
          banner={viewing && <div className="viewing"><span>Version {viewing.n} from {ago(viewing.created_at)}{viewing.note ? ": " + viewing.note : ""}</span><button className="btn sm primary" onClick={restore}>Restore this version</button><button className="btn sm" onClick={() => setViewing(null)}>Back to current</button></div>} />
        {histOpen && (
          <div className="hist">
            <div className="hh"><h3>History</h3><button className="iconbtn" onClick={() => { setHistOpen(false); setViewing(null); }} aria-label="Close history"><Icon name="x" /></button></div>
            <ol>{versions ? versions.length ? versions.map((v, i) => (
              <li key={v.id}><button aria-current={viewing?.id === v.id} onClick={() => { setViewing({ ...v, n: versions.length - i }); if (matchMedia("(max-width:1000px)").matches) { setHistOpen(false); setTab("preview"); } }}>
                <b>Version {versions.length - i}{i === 0 ? ", latest" : ""}</b><span>{v.note || "Saved"}</span><span>{ago(v.created_at)}</span></button></li>
            )) : <li className="empty">No versions yet.</li> : <li className="empty">Loading…</li>}</ol>
            <form className="hf" onSubmit={async (e) => { e.preventDefault(); const i = e.currentTarget.elements.namedItem("note") as HTMLInputElement; await addVersion(i.value.trim() || "Saved by you"); i.value = ""; toast("Version saved."); }}>
              <input className="inp" name="note" placeholder="Name this version" maxLength={100} aria-label="Version name" /><button className="btn sm">Save version</button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

function ThreadEnd({ dep }: { dep: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "end" }); }, [dep]);
  return <div ref={ref} />;
}

function AskBox({ busy, kind, onSend }: { busy: boolean; kind: DocKind; onSend: (t: string) => void }) {
  const [v, setV] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const t = area.current; if (t) { t.style.height = "auto"; if (v) t.style.height = t.scrollHeight + "px"; } }, [v]);
  const go = () => { if (!v.trim() || busy) return; onSend(v); setV(""); };
  return (
    <form className="bcomp" autoComplete="off" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <div className="box">
        <textarea ref={area} rows={1} value={v} onChange={(e) => setV(e.target.value)} placeholder="Ask Gobby to change something" aria-label={`Message Gobby about this ${kind === "resume" ? "resume" : "cover letter"}`}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} />
        <button className="send" type="submit" aria-label="Send" disabled={busy || !v.trim()}><Icon name="send" strokeWidth={2.5} /></button>
      </div>
    </form>
  );
}

function Preview({ kind, content, flash, banner }: { kind: DocKind; content: Content; flash: string[]; banner: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1), [h, setH] = useState(1056);
  useLayoutEffect(() => {
    const fit = () => {
      const w = box.current?.clientWidth || 0, ph = (paper.current?.firstElementChild as HTMLElement | null)?.offsetHeight || 1056;
      if (w) setScale(Math.min(1, (w - 48) / 816));
      setH(ph);
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (box.current) ro.observe(box.current);
    if (paper.current) ro.observe(paper.current);
    return () => ro.disconnect();
  }, [content]);
  const pages = Math.ceil((h - 2) / 1056);
  return (
    <div className="bprev" ref={box} aria-label="Page preview">
      {banner}
      <div style={{ width: 816 * scale, height: h * scale, margin: "0 auto" }}>
        <div className="scaler" ref={paper} style={{ width: 816, transform: `scale(${scale})`, position: "relative" }}>
          <Paper kind={kind} content={content} flash={flash} />
          {Array.from({ length: Math.max(0, pages - 1) }, (_, k) => <div className="pb" key={k} style={{ top: (k + 1) * 1056 }}><span>Page {k + 2} starts here</span></div>)}
        </div>
      </div>
    </div>
  );
}

type Edit = (fn: (c: Content) => void, restructure?: boolean) => void;
type ListKind = "lines" | "list" | "paras";
const read = (v: string, k?: ListKind) =>
  k === "lines" ? v.split("\n").map((s) => s.replace(/^\s*[-•*]\s+/, "").trim()).filter(Boolean)
    : k === "list" ? v.split(/\n|,/).map((s) => s.trim()).filter(Boolean)
      : k === "paras" ? v.split(/\n\s*\n/).map((s) => s.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean) : v;
function setPath(o: Record<string, unknown>, path: string, val: unknown) {
  const ks = path.split(".");
  let cur = o as Record<string, unknown>;
  for (let i = 0; i < ks.length - 1; i++) cur = cur[ks[i]] as Record<string, unknown>;
  cur[ks[ks.length - 1]] = val;
}
let fid = 0;
function Field({ label, path, value, edit, hint, ph, area, rows, kind, type }: { label: string; path: string; value: string | string[]; edit: Edit; hint?: string; ph?: string; area?: boolean; rows?: number; kind?: ListKind; type?: string }) {
  const [id] = useState(() => `f${++fid}`);
  const shown = Array.isArray(value) ? value.join(kind === "paras" ? "\n\n" : kind === "list" ? ", " : "\n") : value;
  const on = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { const v = read(e.target.value, kind); edit((c) => setPath(c as unknown as Record<string, unknown>, path, v)); };
  return (
    <label className="fld" htmlFor={id}><span>{label}{hint && <> <small>{hint}</small></>}</span>
      {area ? <textarea id={id} rows={rows || 3} defaultValue={shown} placeholder={ph} onChange={on} /> : <input id={id} type={type} defaultValue={shown} placeholder={ph} onChange={on} />}
    </label>
  );
}
function Details({ k, title, open, setOpen, children, move, first, last }: { k: string; title: string; open: Set<string>; setOpen: (s: Set<string>) => void; children: React.ReactNode; move?: (dir: -1 | 1) => void; first?: boolean; last?: boolean }) {
  return (
    <div className="dsec">
      <details open={open.has(k)} onToggle={(e) => { const n = new Set(open); if ((e.target as HTMLDetailsElement).open) n.add(k); else n.delete(k); if (n.size !== open.size) setOpen(n); }}>
        <summary><span className="grow">{title}</span></summary>
        <div className="body">{children}</div>
      </details>
      {move && <div className="moves"><button type="button" className="iconbtn" onClick={() => move(-1)} aria-label={`Move ${title} up`} disabled={first}><Icon name="up" /></button><button type="button" className="iconbtn" onClick={() => move(1)} aria-label={`Move ${title} down`} disabled={last}><Icon name="downc" /></button></div>}
    </div>
  );
}
function Entry({ arr, i, title, edit, children, count }: { arr: ArrKey; i: number; title: string; edit: Edit; children: React.ReactNode; count: number }) {
  const { ask } = useApp();
  const list = (c: Content) => (c as unknown as Record<ArrKey, unknown[]>)[arr];
  const move = (d: -1 | 1) => { const j = i + d; if (j < 0 || j >= count) return; edit((c) => { const a = list(c); [a[i], a[j]] = [a[j], a[i]]; }, true); };
  return (
    <div className="entry">
      <div className="eh"><span>{title}</span>
        <button type="button" className="iconbtn" onClick={() => move(-1)} aria-label={`Move ${title} up`} disabled={i === 0}><Icon name="up" /></button>
        <button type="button" className="iconbtn" onClick={() => move(1)} aria-label={`Move ${title} down`} disabled={i === count - 1}><Icon name="downc" /></button>
        <button type="button" className="iconbtn" aria-label={`Remove ${title}`} onClick={async () => { if (title !== "New entry" && !(await ask({ title: "Remove this entry?", confirm: "Remove", danger: true }))) return; edit((c) => { list(c).splice(i, 1); }, true); }}><Icon name="trash" /></button>
      </div>
      {children}
    </div>
  );
}
function ResumeForm({ c, edit, open, setOpen }: { c: Resume; edit: Edit; open: Set<string>; setOpen: (s: Set<string>) => void }) {
  const add = (a: ArrKey) => { edit((x) => { (x as unknown as Record<ArrKey, unknown[]>)[a].push(BLANK[a]()); }, true); setOpen(new Set(open).add(a)); };
  const moveSec = (k: Section) => (d: -1 | 1) => edit((x) => { const o = (x as Resume).order, i = o.indexOf(k), j = i + d; if (i < 0 || j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; }, true);
  const sec = (k: Section) => {
    const order = (c as Resume).order || [], at = order.indexOf(k);
    const p = { k, title: SEC_TITLE[k], open, setOpen, move: moveSec(k), first: at <= 0, last: at === order.length - 1 };
    switch (k) {
      case "summary": return <Details key={k} {...p}><Field label="Summary" path="summary" value={c.summary} edit={edit} area hint="optional, 1 to 3 lines" ph="Hard-working junior looking for a part-time job in retail." /></Details>;
      case "skills": return <Details key={k} {...p}><Field label="Skills" path="skills" value={c.skills} edit={edit} area kind="list" hint="separate with commas" ph="Customer service, Excel, Bilingual (English and Spanish)" /></Details>;
      case "experience": return <Details key={k} {...p}>{c.experience.map((e, i) => (
        <Entry key={i} arr="experience" i={i} count={c.experience.length} edit={edit} title={[e.title, e.org].filter(Boolean).join(", ") || "New entry"}>
          <div className="grid2"><Field label="Role" path={`experience.${i}.title`} value={e.title} edit={edit} ph="Cashier" /><Field label="Where" path={`experience.${i}.org`} value={e.org} edit={edit} ph="Publix" /></div>
          <div className="grid3"><Field label="City" path={`experience.${i}.location`} value={e.location} edit={edit} /><Field label="Start" path={`experience.${i}.start`} value={e.start} edit={edit} ph="Jun 2025" /><Field label="End" path={`experience.${i}.end`} value={e.end} edit={edit} ph="Present" /></div>
          <Field label="What you did" path={`experience.${i}.bullets`} value={e.bullets} edit={edit} area rows={4} kind="lines" hint="one per line" />
        </Entry>))}
        <button type="button" className="btn sm addbtn" onClick={() => add("experience")}><Icon name="plus" />Add experience</button><p className="empty-note">Jobs, volunteering, clubs, sports, babysitting and tutoring all count.</p></Details>;
      case "education": return <Details key={k} {...p}>{c.education.map((e, i) => (
        <Entry key={i} arr="education" i={i} count={c.education.length} edit={edit} title={e.school || "New entry"}>
          <Field label="School" path={`education.${i}.school`} value={e.school} edit={edit} /><Field label="Diploma or degree" path={`education.${i}.degree`} value={e.degree} edit={edit} ph="High School Diploma, expected May 2027" />
          <div className="grid3"><Field label="City" path={`education.${i}.location`} value={e.location} edit={edit} /><Field label="Start" path={`education.${i}.start`} value={e.start} edit={edit} /><Field label="End" path={`education.${i}.end`} value={e.end} edit={edit} ph="May 2027" /></div>
          <Field label="Details" path={`education.${i}.details`} value={e.details} edit={edit} area kind="lines" hint="GPA, honors, activities; one per line" />
        </Entry>))}
        <button type="button" className="btn sm addbtn" onClick={() => add("education")}><Icon name="plus" />Add school</button></Details>;
      case "projects": return <Details key={k} {...p}>{c.projects.map((e, i) => (
        <Entry key={i} arr="projects" i={i} count={c.projects.length} edit={edit} title={e.name || "New entry"}>
          <div className="grid2"><Field label="Project" path={`projects.${i}.name`} value={e.name} edit={edit} /><Field label="Your role" path={`projects.${i}.role`} value={e.role} edit={edit} hint="optional" /></div>
          <div className="grid2"><Field label="Start" path={`projects.${i}.start`} value={e.start} edit={edit} /><Field label="End" path={`projects.${i}.end`} value={e.end} edit={edit} /></div>
          <Field label="What you did" path={`projects.${i}.bullets`} value={e.bullets} edit={edit} area kind="lines" hint="one per line" />
        </Entry>))}
        <button type="button" className="btn sm addbtn" onClick={() => add("projects")}><Icon name="plus" />Add project</button></Details>;
      case "extras": return <Details key={k} {...p}>{c.extras.map((e, i) => (
        <Entry key={i} arr="extras" i={i} count={c.extras.length} edit={edit} title={e.label || "New entry"}>
          <Field label="Section name" path={`extras.${i}.label`} value={e.label} edit={edit} ph="Awards, Languages, Certifications" /><Field label="Items" path={`extras.${i}.items`} value={e.items} edit={edit} area kind="lines" hint="one per line" />
        </Entry>))}
        <button type="button" className="btn sm addbtn" onClick={() => add("extras")}><Icon name="plus" />Add a section</button></Details>;
    }
  };
  return (
    <>
      <Details k="contact" title="Contact" open={open} setOpen={setOpen}>
        <Field label="Full name" path="name" value={c.name} edit={edit} /><Field label="Headline" path="headline" value={c.headline} edit={edit} hint="optional" ph="Rising senior looking for a summer job" />
        <div className="grid2"><Field label="Email" path="email" value={c.email} edit={edit} type="email" /><Field label="Phone" path="phone" value={c.phone} edit={edit} type="tel" /></div>
        <Field label="City and state" path="location" value={c.location} edit={edit} ph="Miami, FL" /><Field label="Links" path="links" value={c.links} edit={edit} area rows={2} kind="lines" hint="optional, one per line" ph="linkedin.com/in/yourname" />
      </Details>
      {c.order.map(sec)}
    </>
  );
}
function LetterForm({ c, edit, open, setOpen, jobSelect, resumes, letterResumeId, setLetterResumeId }: { c: Letter; edit: Edit; open: Set<string>; setOpen: (s: Set<string>) => void; jobSelect: (l: string) => React.ReactNode; resumes: { id: string; title: string }[]; letterResumeId: string | null; setLetterResumeId: (v: string) => void }) {
  return (
    <>
      <Details k="to" title="Who it's for" open={open} setOpen={setOpen}>
        {jobSelect("Job")}<small className="hintline">Pick one of your saved jobs so Gobby can match the letter to it.</small>
        <Field label="Hiring manager" path="recipient.name" value={c.recipient.name} edit={edit} hint="if you know it" />
        <div className="grid2"><Field label="Their title" path="recipient.title" value={c.recipient.title} edit={edit} /><Field label="Company" path="recipient.company" value={c.recipient.company} edit={edit} /></div>
        <Field label="Company address" path="recipient.address" value={c.recipient.address} edit={edit} hint="optional" />
      </Details>
      <Details k="letter" title="Letter" open={open} setOpen={setOpen}>
        <Field label="Date" path="date" value={c.date} edit={edit} /><Field label="Greeting" path="greeting" value={c.greeting} edit={edit} />
        <Field label="Letter" path="paragraphs" value={c.paragraphs} edit={edit} area rows={14} kind="paras" hint="leave a blank line between paragraphs" ph="Write your letter here, or ask Gobby for a first draft." />
        <Field label="Closing" path="closing" value={c.closing} edit={edit} />
      </Details>
      <Details k="you" title="Your details" open={open} setOpen={setOpen}>
        <Field label="Your name" path="name" value={c.name} edit={edit} />
        <div className="grid2"><Field label="Email" path="email" value={c.email} edit={edit} type="email" /><Field label="Phone" path="phone" value={c.phone} edit={edit} type="tel" /></div>
        <Field label="City and state" path="location" value={c.location} edit={edit} />
      </Details>
      <Details k="src" title="Resume Gobby uses" open={open} setOpen={setOpen}>
        {resumes.length ? <label className="fld">Resume<Select value={letterResumeId || ""} onChange={setLetterResumeId} options={resumes.map((r) => ({ value: r.id, label: r.title }))} /><small>Gobby takes facts about you from this resume.</small></label>
          : <p className="empty-note">You don&apos;t have a resume yet. Gobby will ask you about your experience instead, or you can <Link href="/app/profile">make a resume first</Link>.</p>}
      </Details>
    </>
  );
}
