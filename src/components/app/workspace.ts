"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { downloadDocument } from "@/lib/documents/download";
import { blankLetter, normalizeResume } from "@/lib/documents/shape";
import { autopilotLeft, autopilotPicks } from "@/lib/match";
import type { Application, DocSummary, Job, JobStatus } from "@/lib/types";
import { useApp } from "./AppContext";
import { queueChat } from "./chat/ChatView";
import { createDocument, pendingAsk } from "./docs";
import { importResume, pickFiles, RESUME_TYPES } from "./files";

let autopilotBusy = false, autopilotTold = ""; // shared by every page that uses the workspace

export function useWorkspace() {
  const { sb, me, plan, toast, ask, api, openDialog, saveProfile, profile, busyApps, setBusyApps, setMatches, setRecent } = useApp();
  const router = useRouter();
  const [jobs, setJobs] = useState<Job[]>([]), [docs, setDocs] = useState<DocSummary[]>([]), [apps, setApps] = useState<Application[]>([]);
  const [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false);
  const paid = plan.plan === "plus" || plan.plan === "pro";

  const fetchAll = useCallback(() => Promise.all([
    sb.from("jobs").select("*").order("updated_at", { ascending: false }),
    sb.from("documents").select("id,kind,title,job_id,updated_at").order("updated_at", { ascending: false }),
    sb.from("applications").select("*").order("created_at", { ascending: false }),
  ]), [sb]);
  const apply = useCallback(([j, d, a]: Awaited<ReturnType<typeof fetchAll>>) => {
    setFailed(!!(j.error || d.error));
    if (j.error || d.error) return [] as Job[];
    setJobs(j.data as Job[]); setDocs(d.data as DocSummary[]); setApps(a.error ? [] : (a.data as Application[])); setLoaded(true);
    return j.data as Job[];
  }, []);
  const load = useCallback(async () => apply(await fetchAll()), [apply, fetchAll]);
  useEffect(() => {
    let live = true;
    fetchAll().then((r) => { if (live) apply(r); });
    return () => { live = false; };
  }, [fetchAll, apply, busyApps]);
  useEffect(() => {
    if (!loaded) return;
    setMatches(jobs.filter((j) => j.status === "saved").length);
    setRecent(jobs.filter((j) => j.status !== "closed").slice(0, 5).map((j) => ({ id: j.id, title: j.title, company: j.company, status: j.status, logo_url: j.logo_url, company_site: j.company_site })));
  }, [loaded, jobs, setMatches, setRecent]);

  const open = (id: string, msg?: string) => { if (msg) pendingAsk.set(id, msg); router.push(`/app/docs/${id}`); };
  const latestResume = async () => (await sb.from("documents").select("id,title,content").eq("kind", "resume").order("updated_at", { ascending: false }).limit(1).maybeSingle()).data;
  const newResume = async () => {
    const id = await createDocument(sb, me, "resume", { title: docs.some((d) => d.kind === "resume") ? "New resume" : "My resume", note: "Started a new resume" });
    if (id) open(id, docs.some((d) => d.kind === "resume") ? undefined : "Help me build my resume step by step. Ask me one question at a time.");
    else toast("Couldn't create that. Try again.");
  };
  const uploadResume = async () => {
    const [f] = await pickFiles(RESUME_TYPES);
    if (!f) return false;
    try {
      const content = await importResume(f, api);
      const id = await createDocument(sb, me, "resume", { title: "My resume", content, note: `Uploaded from ${f.name}` });
      const have = profile?.skills || [], low = have.map((s) => s.toLowerCase());
      const add = (content.skills || []).filter((s) => s && !low.includes(s.toLowerCase()));
      if (add.length) await saveProfile({ skills: [...have, ...add].slice(0, 40) });
      if (id) open(id);
    } catch (e) { toast((e as Error).message || "Couldn't read that resume."); }
    return true;
  };
  const letterFor = async (job: Job | null, details?: { title: string; company: string; posting: string }) => {
    const r = await latestResume(), base = blankLetter(me), src = r ? normalizeResume(r.content) : null;
    const content = { ...base, ...(src ? { name: src.name || base.name, email: src.email || base.email, phone: src.phone, location: src.location } : {}),
      recipient: { name: "", title: "", company: job?.company || details?.company || "", address: "" } };
    const label = job ? job.company || job.title : details!.company || details!.title;
    const id = await createDocument(sb, me, "cover_letter", { title: `Cover letter for ${label}`.slice(0, 120), content, job_id: job?.id, note: "Started" });
    if (!id) return toast("Couldn't create that. Try again.");
    open(id, job ? "Write a first draft of my cover letter for this job." : `Write a first draft of my cover letter for the ${details!.title} job${details!.company ? " at " + details!.company : ""}.${details!.posting ? "\n\nHere's the job description:\n" + details!.posting : ""}`);
  };
  const tailorFor = async (job: Job) => {
    const r = await latestResume();
    if (!r) { toast("Make a resume first, then Gobby can tailor it."); return newResume(); }
    const id = await createDocument(sb, me, "resume", { title: `Resume for ${job.company || job.title}`.slice(0, 120), content: r.content, job_id: job.id, note: `Copied from "${r.title}"` });
    if (id) open(id, `Tailor my resume to the ${job.title} job${job.company ? " at " + job.company : ""}. Keep everything truthful and tell me what you changed.`);
  };
  const practice = (j: Job) => { queueChat(`Help me practice for my interview for the ${j.title} job${j.company ? " at " + j.company : ""}. Ask me one question at a time, wait for my answer, then give me quick feedback.${j.posting ? "\n\nHere's the job description:\n" + j.posting.slice(0, 4000) : ""}`); router.push("/app/chat"); };
  const followUp = (j: Job) => { queueChat(`I applied for the ${j.title} job${j.company ? " at " + j.company : ""} and haven't heard back. Write me a short, polite follow-up email I can send, and tell me when to send it.`); router.push("/app/chat"); };
  const queueOffer = (j: Job) => { queueChat(`I got an offer for the ${j.title} job${j.company ? " at " + j.company : ""}! Help me decide whether to take it, what to ask before I say yes, and how to reply.`); router.push("/app/chat"); };
  const download = async (id: string, type: "pdf" | "docx") => {
    const { data } = await sb.from("documents").select("kind,content").eq("id", id).single();
    try { await downloadDocument(data!.kind, data!.content, type); } catch (e) { toast((e as Error).message); }
  };

  const prepare = async (job: Job, o: { auto?: boolean; quiet?: boolean } = {}): Promise<boolean> => {
    if (busyApps.has(job.id)) return false;
    if (!paid) { toast("Gobby gets applications ready on Plus and Pro.", { action: "See plans", onAction: () => openDialog("plans") }); return false; }
    setBusyApps((s) => new Set(s).add(job.id));
    if (!o.quiet) toast(`Getting your application for ${job.company || job.title} ready. This takes about a minute.`);
    const r = await api<{ existing?: boolean }>("/api/doc", { mode: "apply", jobId: job.id, auto: !!o.auto });
    setBusyApps((s) => { const n = new Set(s); n.delete(job.id); return n; });
    await load();
    if (!r.ok) {
      if (!o.quiet || r.data.code === "noresume") toast(r.data.error || "Couldn't get that application ready.", r.data.code === "paywall" || r.data.code === "upsell" ? { action: "See plans", onAction: () => openDialog("plans") } : r.data.code === "noresume" ? { action: "Make a resume", onAction: newResume } : {});
      return false;
    }
    if (!o.quiet) toast(`Your application for ${job.company || job.title} is ready to review.`);
    return true;
  };

  // Pro Autopilot: once a day, save the best new matches and get each application ready. The student checks and sends them.
  const autopilot = useEffectEvent(async () => {
    const key = `jg-autopilot-${me.id}`, left = autopilotLeft(apps);
    let last = 0; try { last = +(localStorage.getItem(key) || 0); } catch {}
    if (autopilotBusy || !left || Date.now() - last < 864e5) return;
    const tell = (text: string, o: Parameters<typeof toast>[1] = {}) => { if (autopilotTold !== text) toast((autopilotTold = text), { key: "autopilot", ...o }); };
    autopilotBusy = true;
    try {
      const [{ data, error }, r] = await Promise.all([sb.rpc("job_feed", { lim: 40 }), latestResume()]);
      if (error) return;
      if (data.needsLocation) return tell("Autopilot needs to know where you want to work.", { action: "Pick a place", onAction: () => openDialog("onboard", "edit:place") });
      const { experience, education, skills } = normalizeResume(r?.content);
      if (!experience.length && !education.length && !skills.length) return tell("Autopilot needs a resume to work from.", { action: "Make a resume", onAction: newResume });
      const picks = autopilotPicks(data.jobs, jobs, left);
      if (!picks.length) return tell("Autopilot found no strong matches right now. It looks again next time you visit.");
      const ids: string[] = (await Promise.all(picks.map((l) => sb.rpc("swipe_job", { listing: l.id, liked: true })))).flatMap((x) => x.data?.jobId || []);
      if (!ids.length) return;
      try { localStorage.setItem(key, String(Date.now())); } catch {}
      setBusyApps((x) => new Set([...x, ...ids]));
      // All at once: the server finishes them even if the student closes the tab.
      const made = (await Promise.all(ids.map(async (jobId) => {
        const { ok } = await api("/api/doc", { mode: "apply", jobId, auto: true });
        setBusyApps((x) => new Set([...x].filter((id) => id !== jobId)));
        return ok;
      }))).filter(Boolean).length;
      tell(made ? `Autopilot got ${made} application${made === 1 ? "" : "s"} ready. Check ${made === 1 ? "it" : "them"} in Matches.`
        : "Autopilot saved some jobs but couldn't finish the applications. Press Get it ready in Matches to try again.");
    } finally { autopilotBusy = false; }
  });
  const autopilotOn = plan.plan === "pro" && !!profile?.autopilot, place = profile?.location;
  useEffect(() => {
    if (!loaded || !autopilotOn) return;
    const t = setTimeout(() => autopilot(), 0);
    return () => clearTimeout(t);
  }, [loaded, autopilotOn, place]);
  const setAutopilot = async (on: boolean) => {
    autopilotTold = "";
    if (await saveProfile({ autopilot: on })) toast(on ? "Autopilot is on." : "Autopilot is off.", { key: "autopilot" });
  };

  const setStatus = async (j: Job, status: JobStatus) => {
    const at = new Date().toISOString();
    if ((await sb.from("jobs").update({ status, updated_at: at }).eq("id", j.id)).error) return toast("Couldn't update that job.");
    setJobs((list) => list.map((x) => (x.id === j.id ? { ...x, status, updated_at: at } : x)));
    if (status === "offer") toast("An offer! Nice work. Ask Gobby if you want help responding.");
  };
  const delJob = async (j: Job) => {
    if (!(await ask({ title: `Remove "${j.title}"?`, body: "It leaves your matches. Cover letters and resumes for it stay.", confirm: "Remove", danger: true }))) return false;
    if ((await sb.from("jobs").delete().eq("id", j.id)).error) { toast("Couldn't remove that job."); return false; }
    setJobs((l) => l.filter((x) => x.id !== j.id)); return true;
  };
  const copyDoc = async (id: string) => {
    const { data } = await sb.from("documents").select("kind,title,content,job_id").eq("id", id).single();
    const nid = data && (await createDocument(sb, me, data.kind, { title: `Copy of ${data.title}`, content: data.content, job_id: data.job_id, note: `Copied from "${data.title}"` }));
    if (nid) { await load(); toast("Copy made."); }
  };
  const renameDoc = async (d: DocSummary) => {
    const name = await ask({ title: "Rename", confirm: "Save", input: { label: "New name", value: d.title } });
    if (typeof name !== "string" || !name.trim()) return;
    if ((await sb.from("documents").update({ title: name.trim().slice(0, 120) }).eq("id", d.id)).error) return toast("Couldn't rename it.");
    setDocs((l) => l.map((x) => (x.id === d.id ? { ...x, title: name.trim().slice(0, 120) } : x)));
  };
  const delDoc = async (d: DocSummary) => {
    if (!(await ask({ title: `Delete "${d.title}"?`, body: "It and all its versions will be deleted. This can't be undone.", confirm: "Delete", danger: true }))) return;
    if ((await sb.from("documents").delete().eq("id", d.id)).error) return toast("Couldn't delete it.");
    setDocs((l) => l.filter((x) => x.id !== d.id));
  };
  const removeApp = async (a: Application) => {
    if ((await sb.from("applications").delete().eq("id", a.id)).error) return toast("Couldn't remove that.");
    setApps((l) => l.filter((x) => x.id !== a.id));
  };

  return { jobs, docs, apps, loaded, failed, load, busyApps, paid, newResume, uploadResume, letterFor, tailorFor, practice, followUp, queueOffer, download, prepare, setAutopilot, setStatus, delJob, copyDoc, renameDoc, delDoc, removeApp };
}
