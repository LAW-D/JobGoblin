"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";
import { RowMenu } from "@/components/ui/Menu";
import { ago, reloadTo, shortId } from "@/lib/format";
import { Avatar } from "@/components/ui/Avatar";
import { planLine } from "@/lib/plans";
import { ScreenHead } from "../AppShell";
import { useApp } from "../AppContext";
import { exportData } from "../Dialogs";
import { LetterDialog } from "../workspace-ui/dialogs";
import { OwnerTools } from "../workspace-ui/OwnerTools";
import { usePayments } from "../plans";
import { useWorkspace } from "../workspace";
import { logOut, useAccent, useTheme } from "../theme";
import { Radios } from "@/components/ui/Radios";
import { ACCENTS } from "@/lib/accents";

function docLine(title: string, kind: string, forWhom: string, edited: string) {
  const what = `${kind}${forWhom ? ` for ${forWhom}` : ""}`;
  return title.toLowerCase().includes(what.toLowerCase()) ? `Edited ${edited}` : `${what} · edited ${edited}`;
}

export function Profile() {
  const app = useApp();
  const { me, plan, profile: p, openDialog, saveProfile, api, toast, sb, owner, admin, ask } = app;
  const W = useWorkspace();
  const { paidPlan, manageUrl, offers } = usePayments();
  const params = useSearchParams();
  const [letter, setLetter] = useState(() => !!params.get("letter")), [uploading, setUploading] = useState(false), [suggesting, setSuggesting] = useState(false);
  const [theme, setTheme] = useTheme();
  const [accent, setAccent] = useAccent();
  const editName = async () => {
    const v = await ask({ title: "Your name", body: "Gobby uses it to greet you and on new resumes.", confirm: "Save", input: { label: "Name", value: me.name } });
    if (typeof v !== "string") return;
    const n = v.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!n) return;
    const { error } = await sb.auth.updateUser({ data: { name: n } });
    if (error) return toast("Couldn't save your name. Try again.");
    reloadTo("/app/profile");
  };
  const { setHasResume } = app;
  useEffect(() => { if (W.loaded) setHasResume(W.docs.some((d) => d.kind === "resume")); }, [W.loaded, W.docs, setHasResume]);
  const skillIn = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.has("letter")) { url.searchParams.delete("letter"); history.replaceState(null, "", url); }
    if (["#owner", "#skills", "#docs"].includes(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, []);
  const router = useRouter();
  const confirmDelete = params.get("confirm") === "delete";
  useEffect(() => {
    if (!confirmDelete) return;
    history.replaceState(null, "", "/app/profile");
    openDialog("delete", "fresh");
  }, [confirmDelete, openDialog]);
  const edit = (part = "") => () => openDialog("onboard", p?.onboarded_at ? `edit${part ? ":" + part : ""}` : "new");
  const list = (v?: string[]) => (v && v.length ? v.join(", ") : "Add");
  const STAGE: Record<string, string> = { high_school: "High school", college: "College", graduated: "Graduated", other: "Not in school" };
  const row = (icon: IconName, label: string, value: string, run: () => void) => (
    <li><button onClick={run}><Icon name={icon} /><span className="pr-l">{label}</span><span className="pr-v">{value}</span><Icon name="chevron" className="chev" /></button></li>
  );
  const upgrade = () => { const m = paidPlan !== "free" ? manageUrl() : null; if (m) window.open(m, "_blank", "noopener"); else openDialog("plans"); };
  const todos = [...(p?.todos || [])].sort((a, b) => +a.done - +b.done);

  return (
    <div className="screen narrow">
      <ScreenHead title="Profile" />
      <section className="me-card">
        <button type="button" className="me-av-btn" onClick={() => openDialog("avatar")} title={p?.avatar ? "Change your profile picture" : "Add a profile picture"}>
          <span className="vh">{p?.avatar ? "Change your profile picture" : "Add a profile picture"}</span>
          <span aria-hidden="true"><Avatar src={p?.avatar} name={me.name} email={me.email} className="me-av" /></span>
          <span className="me-av-cam" aria-hidden="true"><Icon name="camera" size={14} strokeWidth={2.4} /></span>
        </button>
        <div><b>{me.name || "Your account"} <button className="linkish sm" onClick={editName}>{me.name ? <>Edit<span className="vh"> your name</span></> : "Add your name"}</button></b><span>{me.email}</span><small className={plan.trial ? "trialtag" : undefined}>{planLine(plan)}</small></div>
        {(paidPlan !== "free" ? !!manageUrl() : offers().length > 0) && <button className="btn primary sm" onClick={upgrade}><Icon name="star" />{paidPlan !== "free" ? "Manage plan" : "Upgrade"}</button>}
      </section>

      <section className="pr-sec" aria-labelledby="h-pref">
        <div className="pr-head"><h2 id="h-pref">What you&apos;re looking for</h2><button className="btn quiet sm" onClick={edit()}>Edit</button></div>
        <p className="pr-note">These decide which jobs show up in Discover, and why they match.</p>
        <ul className="pr-rows">
          {row("target", "Looking for", list(p?.looking_for), edit("looking"))}
          {row("star", "Careers", list(p?.careers), edit("careers"))}
          {row("heart", "Interests", list(p?.interests), edit("interests"))}
          {row("pin", "Where", p?.location || "Add", edit("place"))}
          {row("file", "School", p?.stage ? STAGE[p.stage] : "Add", edit("looking"))}
        </ul>
      </section>

      <section className="pr-sec" id="docs" aria-labelledby="h-docs">
        <div className="pr-head"><h2 id="h-docs">Resumes and cover letters</h2></div>
        <div className="btns">
          <button className="btn sm" onClick={W.newResume}><Icon name="plus" />New resume</button>
          <button className="btn sm" onClick={async () => { setUploading(true); await W.uploadResume(); setUploading(false); }} disabled={uploading}><Icon name="upload" />{uploading ? "Reading your resume…" : "Upload resume"}</button>
          <button className="btn sm" onClick={() => setLetter(true)}><Icon name="letter" />Cover letter</button>
        </div>
        {W.loaded && (W.docs.length ? (
          <ul className="docs">{W.docs.map((d) => {
            const j = W.jobs.find((x) => x.id === d.job_id);
            return (
              <li className="doc" key={d.id}>
                <div className={`ico${d.kind === "cover_letter" ? " letter" : ""}`}><Icon name={d.kind === "resume" ? "file" : "letter"} /></div>
                <div><Link className="t" href={`/app/docs/${d.id}`}>{d.title}</Link><div className="c">{docLine(d.title, d.kind === "resume" ? "Resume" : "Cover letter", j ? j.company || j.title : "", ago(d.updated_at))}</div></div>
                <div className="rowacts"><RowMenu label={`More for ${d.title}`} items={[
                  { label: "Download PDF", icon: "down", onSelect: () => W.download(d.id, "pdf") },
                  { label: "Download Word", icon: "down", onSelect: () => W.download(d.id, "docx") },
                  { label: "Make a copy", icon: "copy", onSelect: () => W.copyDoc(d.id) },
                  { label: "Rename", icon: "edit", onSelect: () => W.renameDoc(d) },
                  { label: "Delete", icon: "trash", onSelect: () => W.delDoc(d), danger: true },
                ]} /></div>
              </li>);
          })}</ul>
        ) : <p className="pr-note">No resume yet. Gobby can build your first one with you in a few minutes.</p>)}
      </section>

      <section className="pr-sec" id="skills" aria-labelledby="h-skills">
        <div className="pr-head"><h2 id="h-skills">Skills</h2></div>
        {p?.skills?.length ? <div className="chips2">{p.skills.map((x, i) => <span className="tag" key={x + i}>{x}<button type="button" aria-label={`Remove ${x}`} onClick={() => saveProfile({ skills: p.skills.filter((_, k) => k !== i) })}>×</button></span>)}</div>
          : <p className="pr-note">Skills like &ldquo;Customer service&rdquo; or &ldquo;Spanish&rdquo; help Gobby match you to jobs.</p>}
        <form className="addline" autoComplete="off" onSubmit={async (e) => {
          e.preventDefault(); const v = skillIn.current!.value.trim(); if (!v) return;
          const have = p?.skills || [], add = v.split(",").map((s) => s.trim().slice(0, 60)).filter((s) => s && !have.some((h) => h.toLowerCase() === s.toLowerCase()));
          if (add.length) await saveProfile({ skills: [...have, ...add].slice(0, 40) }); skillIn.current!.value = "";
        }}><input ref={skillIn} className="inp" placeholder="Add a skill" maxLength={120} aria-label="Add a skill" /><button className="btn sm">Add</button></form>
      </section>

      <section className="pr-sec" aria-labelledby="h-todo">
        <div className="pr-head"><h2 id="h-todo">Things to work on</h2><button className="btn quiet sm" disabled={suggesting} onClick={async () => {
          setSuggesting(true); const r = await api<{ items?: string[] }>("/api/doc", { mode: "todos" }); setSuggesting(false);
          if (!r.ok) return toast(r.data.error || "Couldn't get suggestions right now.");
          await saveProfile({ todos: [...(p?.todos || []), ...(r.data.items || []).map((text) => ({ id: shortId(), text, done: false }))].slice(-40) });
        }}><Icon name="bulb" />{suggesting ? "Thinking…" : "Suggest some"}</button></div>
        {todos.length > 0 && <ul className="todos">{todos.map((x) => (
          <li className={`todo${x.done ? " done" : ""}`} key={x.id}>
            <input type="checkbox" id={`td-${x.id}`} checked={x.done} onChange={(e) => saveProfile({ todos: (p?.todos || []).map((y) => (y.id === x.id ? { ...y, done: e.target.checked } : y)) })} />
            <label htmlFor={`td-${x.id}`}>{x.text}</label>
            <button className="iconbtn x" aria-label={`Remove ${x.text}`} onClick={() => saveProfile({ todos: (p?.todos || []).filter((y) => y.id !== x.id) })}>×</button>
          </li>))}</ul>}
        <form className="addline" autoComplete="off" onSubmit={async (e) => {
          e.preventDefault(); const i = e.currentTarget.elements.namedItem("todo") as HTMLInputElement, v = i.value.trim(); if (!v) return;
          await saveProfile({ todos: [...(p?.todos || []), { id: shortId(), text: v.slice(0, 140), done: false }] }); i.value = "";
        }}><input name="todo" className="inp" placeholder="Add something to work on" maxLength={140} aria-label="Add something to work on" /><button className="btn sm">Add</button></form>
      </section>

      <section className="pr-sec" aria-labelledby="h-set">
        <div className="pr-head"><h2 id="h-set">Settings</h2></div>
        <ul className="pr-rows">
          <li className="pr-theme"><Icon name="eye" /><span className="pr-l" id="th-l">Appearance</span>
            <Radios className="seg" labelledBy="th-l" value={theme} onChange={setTheme} options={[{ id: "auto", label: "Auto" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} /></li>
          <li className="pr-theme"><Icon name="palette" /><span className="pr-l" id="ac-l">Color</span>
            <Radios className="swatches" labelledBy="ac-l" swatches value={accent} onChange={setAccent} options={ACCENTS.map((a) => ({ id: a.id, label: a.name, swatch: a.swatch }))} /></li>
          {row("camera", "Profile picture", p?.avatar ? "Change or remove" : "Add a photo", () => openDialog("avatar"))}
          {row("play", "How Discover works", "Watch the walkthrough", () => { try { localStorage.setItem("jg-swipe-tip", "new"); } catch {} router.push("/app"); })}
          {row("brain", "What Gobby remembers", "View or erase", () => openDialog("memory"))}
          {row("key", "Change password", "", () => openDialog("password"))}
          {row("download", "Download my data", "JSON file", () => exportData(toast))}
          {row("lock", "Log out everywhere", "All devices", () => logOut(sb, true))}
          {row("out", "Log out", "", () => logOut(sb))}
          <li><button className="danger" onClick={() => openDialog("delete")}><Icon name="trash" /><span className="pr-l">Delete my account</span><span className="pr-v" /><Icon name="chevron" className="chev" /></button></li>
        </ul>
      </section>

      {(owner || admin) && <section className="pr-sec" id="owner"><OwnerTools /></section>}
      <p className="pr-foot"><Link href="/privacy">Privacy</Link> · <Link href="/security">Security</Link> · <Link href="/sources">Sources</Link></p>
      {letter && <LetterDialog jobs={W.jobs} onClose={() => setLetter(false)} onPick={W.letterFor} />}
    </div>
  );
}
