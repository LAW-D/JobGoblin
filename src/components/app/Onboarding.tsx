"use client";
import { useEffect, useRef, useState } from "react";
import { Mark } from "@/components/brand/Logo";
import { CityField } from "@/components/jobs/CityField";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { TutorialGif } from "@/components/ui/TutorialGif";
import type { Stage } from "@/lib/types";
import { useReducedMotion } from "@/lib/hooks";
import { useApp } from "./AppContext";
import { createDocument } from "./docs";
import { importResume, pickFiles, RESUME_TYPES } from "./files";

const LOOKING: [string, IconName][] = [["Part-time job", "clock"], ["Summer job", "star"], ["Internship", "target"], ["Full-time job", "bolt"], ["Volunteering", "heart"], ["Just exploring", "eye"]];
const STAGES: [Stage, string][] = [["high_school", "High school"], ["college", "College"], ["graduated", "Graduated"], ["other", "Not in school"]];
const INTERESTS = ["Tech and computers", "Healthcare", "Art and design", "Business and money", "Retail and customer service", "Food and restaurants", "Sports and fitness", "Kids and teaching", "Building and trades", "Science", "Writing and media", "Music and performing", "Animals", "Outdoors and nature", "Law and government", "Cars and mechanics", "Travel and hospitality", "Helping people"];
const CAREERS: Record<string, string[]> = {
  "Tech and computers": ["Software developer", "IT support", "Cybersecurity analyst", "Game designer", "Data analyst"],
  Healthcare: ["Nurse", "Medical assistant", "Physical therapist", "Pharmacy technician", "EMT"],
  "Art and design": ["Graphic designer", "Animator", "UX designer", "Photographer", "Interior designer"],
  "Business and money": ["Accountant", "Marketing specialist", "Business owner", "Financial analyst", "Real estate agent"],
  "Retail and customer service": ["Store manager", "Sales associate", "Customer success rep"],
  "Food and restaurants": ["Chef", "Restaurant manager", "Barista", "Baker"],
  "Sports and fitness": ["Personal trainer", "Coach", "Athletic trainer", "Sports marketer"],
  "Kids and teaching": ["Teacher", "Childcare worker", "Tutor", "School counselor"],
  "Building and trades": ["Electrician", "Plumber", "HVAC technician", "Carpenter", "Welder"],
  Science: ["Lab technician", "Engineer", "Environmental scientist", "Researcher"],
  "Writing and media": ["Journalist", "Content creator", "Social media manager", "Video editor"],
  "Music and performing": ["Musician", "Sound engineer", "Actor", "Music teacher"],
  Animals: ["Veterinarian", "Vet tech", "Dog trainer", "Zookeeper"],
  "Outdoors and nature": ["Park ranger", "Marine biologist", "Landscaper"],
  "Law and government": ["Lawyer", "Paralegal", "Police officer", "Firefighter"],
  "Cars and mechanics": ["Auto technician", "Mechanical engineer"],
  "Travel and hospitality": ["Hotel manager", "Flight attendant", "Event planner"],
  "Helping people": ["Social worker", "Therapist", "Nonprofit coordinator"],
};
const GOALS = ["Earn money", "Get experience", "Figure out my career", "Save for college", "Learn new skills", "Flexible hours"];
type ListKey = "looking_for" | "interests" | "careers" | "goals";
type StepId = "welcome" | "looking" | "place" | "interests" | "careers" | "resume" | "gift";
interface Trial { plan: string; days: number; endsAt: string }

const EDIT_TABS: [StepId, string][] = [["looking", "Job type"], ["place", "Place"], ["interests", "Interests"], ["careers", "Careers"]];

export function Onboarding({ mode, start, onClose }: { mode: "new" | "edit" | "preview"; start?: string; onClose: () => void }) {
  const app = useApp();
  const { sb, toast, saveProfile, owner, config, loadPlan } = app;
  const p = mode === "preview" ? null : app.profile;
  const [a, setA] = useState({ stage: (p?.stage || null) as Stage | null, looking_for: [...(p?.looking_for || [])], interests: [...(p?.interests || [])], careers: [...(p?.careers || [])], goals: [...(p?.goals || [])], location: p?.location || "" });
  const [steps, setSteps] = useState<StepId[]>(() => {
    const s: StepId[] = mode === "edit" ? ["looking", "place", "interests", "careers"] : ["welcome", "looking", "place", "interests", "careers", "resume"];
    return mode === "preview" ? [...s, "gift"] : s;
  });
  const [at, setAt] = useState(() => (mode === "edit" ? Math.max(0, EDIT_TABS.findIndex(([id]) => id === start)) : 0));
  const [trial, setTrial] = useState<Trial | null>(() => mode === "preview" ? { plan: owner?.trialPlan || "pro", days: owner?.trialDays || 7, endsAt: new Date(Date.now() + (owner?.trialDays || 7) * 864e5).toISOString() } : null);
  const [resumeDone, setResumeDone] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false), [upErr, setUpErr] = useState(""), [over, setOver] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = steps[at], last = at === steps.length - 1;

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [at]);
  useEffect(() => {
    if (mode !== "new") return;
    sb.rpc("claim_trial").then(({ data, error }) => { if (!error && data?.granted) { setTrial(data as Trial); setSteps((s) => [...s, "gift"]); loadPlan(); } });
  }, [mode, sb, loadPlan]);

  const answers = () => ({ stage: a.stage, looking_for: a.looking_for.slice(0, 10), interests: a.interests.slice(0, 30), careers: a.careers.slice(0, 30), goals: a.goals.slice(0, 12), ...(a.location.trim() ? { location: a.location.replace(/\s+/g, " ").trim().slice(0, 120) } : {}) });
  const toggle = (k: ListKey, v: string) => setA((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const add = (k: ListKey, t: string) => setA((x) => (x[k].includes(t) ? x : { ...x, [k]: [...x[k], t] }));
  const finish = async (done: boolean) => {
    onClose();
    if (mode === "preview") return toast("That's what new students see.");
    if (done || mode === "new") await saveProfile({ ...answers(), ...(done && mode === "new" ? { onboarded_at: new Date().toISOString() } : {}) });
    if (mode === "new" && done) toast(resumeDone ? "You're all set." : "You're all set. Start swiping!");
  };
  const next = () => {
    if (mode !== "preview" && step !== "welcome" && step !== "gift") saveProfile(answers());
    if (!last) setAt(at + 1); else finish(true);
  };
  const upload = async (f: File) => {
    if (mode === "preview") return toast("Uploads are off in the preview. New students upload their resume here.");
    if (uploading) return;
    setUploading(true); setUpErr("");
    try {
      const content = await importResume(f, app.api);
      const id = await createDocument(sb, app.me, "resume", { title: "My resume", content, note: `Uploaded from ${f.name}` });
      if (!id) throw new Error("Couldn't save your resume. Try again.");
      const have = app.profile?.skills || [], low = have.map((x) => x.toLowerCase());
      const skills = [...have, ...(content.skills || []).filter((x) => !low.includes(x.toLowerCase()))].slice(0, 40);
      if (skills.length !== have.length) await saveProfile({ skills });
      setResumeDone(f.name);
    } catch (e) { setUpErr((e as Error).message || "Couldn't read that resume. Try another file."); }
    setUploading(false);
  };

  const extra = (k: ListKey, base: string[]) => a[k].filter((x) => !base.includes(x));
  const pct = steps.length > 1 ? Math.round((at / (steps.length - 1)) * 100) : 100;

  let pane: React.ReactNode = null;
  if (step === "welcome") pane = <div className="hero"><TutorialGif name="tour" alt="A quick look at Discover: a Barista job is swiped right and it's a match, the next job is skipped, and the lightning button gets an application ready." className="ob-gif" /><h2 ref={heading} tabIndex={-1}>Welcome to JobGoblin</h2><p className="lead">Swipe through real jobs near you. Right to save, left to skip. I&apos;m Gobby, and I&apos;ll help you apply to the ones you like. First, a few quick questions so your deck fits you.</p></div>;
  if (step === "looking") pane = <><h2 ref={heading} tabIndex={-1}>What are you looking for?</h2><p className="lead">Pick as many as you like.</p><div className="tiles" role="group" aria-label="What are you looking for?">{LOOKING.map(([v, ic]) => <button key={v} type="button" className="tile" aria-pressed={a.looking_for.includes(v)} onClick={() => toggle("looking_for", v)}><Icon name={ic} size={26} /><span>{v}</span></button>)}</div>
    <h3>Where are you in school?</h3><div className="opts" role="radiogroup" aria-label="Where are you in school?">{STAGES.map(([v, l]) => <button key={v} type="button" role="radio" className="opt2" aria-checked={a.stage === v} onClick={() => setA((x) => ({ ...x, stage: x.stage === v ? null : v }))}><Icon name="check" />{l}</button>)}</div></>;
  if (step === "place") pane = <><h2 ref={heading} tabIndex={-1}>Where do you want to work?</h2><p className="lead">Your deck shows jobs near here. Remote jobs show up too.</p>
    <div className="obplace"><label htmlFor="ob-city" className="vh">City and state</label><CityField id="ob-city" value={a.location} onChange={(v) => setA((x) => ({ ...x, location: v }))} /></div></>;
  if (step === "interests") pane = <><h2 ref={heading} tabIndex={-1}>What are you into?</h2><p className="lead">These help Gobby suggest jobs you&apos;d actually like.</p><Opts list={[...INTERESTS, ...extra("interests", INTERESTS)]} on={a.interests} toggle={(v) => toggle("interests", v)} /><Own ph="Something else you're into" onAdd={(t) => add("interests", t)} /></>;
  if (step === "careers") {
    const sug = [...new Set(a.interests.flatMap((i) => CAREERS[i] || []))];
    const base = (sug.length ? sug : ["Nurse", "Software developer", "Teacher", "Electrician", "Graphic designer", "Business owner"]).slice(0, 14);
    pane = <><h2 ref={heading} tabIndex={-1}>Any careers on your mind?</h2><p className="lead">{a.interests.length ? "Ideas based on what you're into. " : ""}It&apos;s fine to not know yet.</p><Opts list={[...base, ...extra("careers", base)]} on={a.careers} toggle={(v) => toggle("careers", v)} /><Own ph="Add a career" onAdd={(t) => add("careers", t)} />
      <h3>What matters most right now?</h3><Opts list={GOALS} on={a.goals} toggle={(v) => toggle("goals", v)} /></>;
  }
  if (step === "resume") pane = resumeDone
    ? <><h2 ref={heading} tabIndex={-1}>Got your resume</h2><p className="lead">It&apos;s in the resume builder now, ready to polish and download as a PDF or Word file.</p><div className="okline"><Icon name="check" /><span>Imported from {resumeDone}</span></div></>
    : <><h2 ref={heading} tabIndex={-1}>Do you have a resume?</h2><p className="lead">Upload it and Gobby turns it into an editable resume you can improve together. No resume yet? That&apos;s normal. Gobby can help you write your first one.</p>
      {upErr && <p className="errline" role="alert">{upErr}</p>}
      <button type="button" className={`drop2${over ? " over" : ""}`} disabled={uploading}
        onClick={async () => { if (mode === "preview") return upload(new File([], "x")); const [f] = await pickFiles(RESUME_TYPES); if (f) upload(f); }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) upload(f); }}>
        {uploading ? <><span className="thinking"><span className="dot" /><span className="dot" /><span className="dot" /></span><b>Reading your resume</b><span>This takes about 20 seconds.</span></>
          : <><Icon name="upload" /><b>Upload your resume</b><span>PDF, Word file or a photo. You can also drop it here.</span></>}
      </button></>;
  if (step === "gift" && trial) {
    const plan = trial.plan === "pro" ? "Pro" : "Plus", gold = config.plans[trial.plan === "pro" ? "pro" : "plus"].gold5h;
    const ends = new Date(trial.endsAt).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
    pane = <div className="gift"><Confetti /><span className="badge2"><Icon name="gift" size={16} />Free for {trial.days} days</span>
      <h2 ref={heading} tabIndex={-1}>You&apos;ve got JobGoblin {plan}, on us</h2><p className="lead" style={{ margin: "8px auto 0" }}>Everything in {plan} is yours until {ends}.</p>
      <ul><li><Icon name="check" /><span>Unlimited Tin and Iron messages</span></li><li><Icon name="check" /><span>{gold} Gold messages every 5 hours, for the hardest questions</span></li><li><Icon name="check" /><span>No card needed, and nothing to cancel. After {trial.days} days you move to the free plan.</span></li></ul></div>;
  }
  let go = "Continue";
  if (step === "welcome") go = "Let's go";
  if (step === "resume") go = resumeDone ? (last ? "Start swiping" : "Continue") : "Skip for now";
  if (step === "gift") go = mode === "preview" ? "Finish preview" : "Start swiping";
  if (mode === "edit") go = "Save";

  return (
    <Modal className="ob" onClose={() => finish(mode === "new")} label={mode === "edit" ? "Edit what you're after" : mode === "preview" ? "Preview of the setup screens" : "Set up JobGoblin"}>
      <div className="frame">
        <div className="top"><Mark size={34} />
          {mode === "edit" ? (
            <nav className="ob-tabs" aria-label="Parts">{EDIT_TABS.map(([id, label], i) => <button key={id} type="button" aria-current={at === i ? "step" : undefined} onClick={() => setAt(i)}>{label}</button>)}</nav>
          ) : <div className="bar" role="progressbar" aria-label="Setup progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + "%" }} /></div>}
          {mode === "preview" && <span className="pvtag">Preview</span>}
          <button type="button" className="skip" onClick={() => finish(mode === "new")}>{mode === "edit" ? "Cancel" : mode === "preview" ? "Close preview" : step === "gift" ? "Close" : "Skip setup"}</button>
        </div>
        <div className="pane">{pane}</div>
        <div className="foot">
          {mode !== "edit" && at > 0 && step !== "gift" && <button type="button" className="btn quiet" onClick={() => setAt(at - 1)}>Back</button>}
          <div className="spacer" />
          {mode === "edit" && !last && <button type="button" className="btn" onClick={() => setAt(at + 1)}>Next: {EDIT_TABS[at + 1][1]}</button>}
          {step === "resume" && !resumeDone && <button type="button" className="btn" disabled={uploading} onClick={() => (last ? finish(true) : setAt(at + 1))}>I don&apos;t have one yet</button>}
          <button type="button" className="btn primary big" disabled={uploading} onClick={mode === "edit" ? () => finish(true) : next}>{go}</button>
        </div>
      </div>
    </Modal>
  );
}

function Opts({ list, on, toggle }: { list: string[]; on: string[]; toggle: (v: string) => void }) {
  return <div className="opts" role="group">{list.map((v) => <button key={v} type="button" className="opt2" aria-pressed={on.includes(v)} onClick={() => toggle(v)}><Icon name="check" />{v}</button>)}</div>;
}
function Own({ ph, onAdd }: { ph: string; onAdd: (t: string) => void }) {
  const [v, setV] = useState("");
  return (
    <form className="own" onSubmit={(e) => { e.preventDefault(); const t = v.trim().slice(0, 60); if (t) onAdd(t); setV(""); }}>
      <input className="inp" placeholder={ph} aria-label={ph} maxLength={60} value={v} onChange={(e) => setV(e.target.value)} /><button className="btn">Add</button>
    </form>
  );
}

function Confetti() {
  if (useReducedMotion()) return null;
  const colors = ["#2f6b3a", "#d9a521", "#7cc489", "#e9c35b", "#3f8a4b"];
  return <div className="confetti" aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, background: colors[i % 5], animationDelay: `${(i % 9) * 0.07}s`, transform: `rotate(${i * 23}deg)` }} />)}</div>;
}
