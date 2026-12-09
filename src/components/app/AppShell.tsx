"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Mark, Wordmark } from "@/components/brand/Logo";
import { CompanyLogo } from "@/components/jobs/CompanyLogo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { planLine } from "@/lib/plans";
import { useApp } from "./AppContext";
import { logOut, useTheme, type Theme } from "./theme";
import { AvatarDialog } from "./AvatarDialog";
import { Avatar } from "@/components/ui/Avatar";
import { ConfirmHost, DeleteAccountDialog, MemoryDialog, PasswordDialog, PlanDialog, Toasts } from "./Dialogs";
import { Onboarding } from "./Onboarding";

const TABS: { href: string; label: string; icon: IconName | "mark"; match: (p: string) => boolean }[] = [
  { href: "/app", label: "Discover", icon: "cards", match: (p) => p === "/app" },
  { href: "/app/dashboard", label: "Dashboard", icon: "dash", match: (p) => p.startsWith("/app/dashboard") },
  { href: "/app/matches", label: "Matches", icon: "heart", match: (p) => p.startsWith("/app/matches") },
  { href: "/app/chat", label: "Gobby", icon: "mark", match: (p) => p.startsWith("/app/chat") },
  { href: "/app/profile", label: "Profile", icon: "user", match: (p) => p.startsWith("/app/profile") || p.startsWith("/app/docs") },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { dialog, openDialog, profile, loadPlan, dialogArg } = useApp();

  const welcome = useEffectEvent(() => {
    if (profile !== undefined && !profile?.onboarded_at) openDialog("onboard", "new");
  });
  useEffect(() => { welcome(); }, []);
  useEffect(() => {
    const url = new URL(location.href);
    if (!url.searchParams.has("upgraded")) return;
    url.searchParams.delete("upgraded"); history.replaceState(null, "", url);
    let n = 0; const t = setInterval(() => { n++; loadPlan(); if (n > 10) clearInterval(t); }, 3000);
    return () => clearInterval(t);
  }, [loadPlan]);
  useEffect(() => { const f = () => { if (!document.hidden) loadPlan(); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [loadPlan]);

  const close = () => openDialog(null);
  return (
    <div className="shell">
      <a className="skip-link" href="#app-main">Skip to content</a>
      <Nav />
      <main className="shell-main" id="app-main" tabIndex={-1}>{children}</main>
      {dialog === "plans" && <PlanDialog onClose={close} />}
      {dialog === "memory" && <MemoryDialog onClose={close} />}
      {dialog === "password" && <PasswordDialog onClose={close} />}
      {dialog === "avatar" && <AvatarDialog onClose={close} />}
      {dialog === "delete" && <DeleteAccountDialog onClose={close} fresh={dialogArg === "fresh"} />}
      {dialog === "onboard" && <Onboarding mode={(String(dialogArg || "new").split(":")[0] as "new" | "edit" | "preview")} start={String(dialogArg || "").split(":")[1]} onClose={close} />}
      <ConfirmHost />
      <Toasts />
    </div>
  );
}

function Nav() {
  const path = usePathname();
  const { matches, me, recent, plan, openDialog, due, profile } = useApp();
  const free = plan.plan === "free";
  return (
    <nav className="side" aria-label="Main">
      <Link href="/app" className="side-brand" aria-label="JobGoblin, Discover"><Wordmark size={30} /><Mark size={34} className="side-mark" /></Link>
      <ul className="side-nav">
        {TABS.map((t) => {
          const on = t.match(path);
          return (
            <li key={t.href}>
              <Link href={t.href} className={`tab${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
                <span className="tab-ico">
                  {t.icon === "mark" ? <Mark size={24} /> : t.label === "Profile" ? <><Icon name="user" size={22} strokeWidth={on ? 2.4 : 2} className="tab-user" /><Avatar src={profile?.avatar} name={me.name} email={me.email} className="tab-av" /></> : <Icon name={t.icon} size={22} strokeWidth={on ? 2.4 : 2} />}
                  {t.label === "Matches" && matches > 0 && <span className="badge" aria-hidden="true">{matches > 99 ? "99+" : matches}</span>}
                  {t.label === "Dashboard" && due > 0 && <span className="badge gold" aria-hidden="true">{due}</span>}
                </span>
                <span className="tab-label">{t.label}</span>
                {t.label === "Matches" && matches > 0 && <span className="vh">, {matches} saved</span>}
                {t.label === "Dashboard" && due > 0 && <span className="vh">, {due} need{due === 1 ? "s" : ""} you soon</span>}
              </Link>
            </li>
          );
        })}
      </ul>

      <section className="side-sec side-recent" aria-labelledby="sr-h">
        <h2 id="sr-h"><span>Latest matches</span>{recent.length > 0 && <Link href="/app/matches">See all</Link>}</h2>
        {recent.length ? <ul>{recent.map((j) => (
          <li key={j.id}><Link href={`/app/matches?job=${j.id}`} className="srow">
            <CompanyLogo name={j.company || j.title} logo={j.logo_url} site={j.company_site} />
            <span className="sr-t"><b>{j.title}</b><small>{j.company || "Company not added"}</small></span>
            <em className={`st ${j.status}`}>{STAGE_LABEL[j.status] || ""}</em>
          </Link></li>))}
        </ul> : <p className="side-empty">Swipe right on a job and it shows up here.</p>}
      </section>

      <div className="side-fill" />
      <Strength />
      {free && (
        <button className="side-up" onClick={() => openDialog("plans")}>
          <Icon name="bolt" /><span><b>Get applications ready</b><small>Gobby tailors your resume and cover letter for every match.</small></span>
        </button>
      )}
      <Account />
    </nav>
  );
}
const STAGE_LABEL: Record<string, string> = { saved: "Saved", applied: "Applied", interview: "Interview", offer: "Offer" };

export function Strength() {
  const { profile: p, hasResume, openDialog } = useApp();
  const steps: [boolean, string, () => void, string?][] = [
    [!!p?.location, "Pick where you want to work", () => openDialog("onboard", "edit:place")],
    [!!p?.looking_for?.length, "Say what kind of job you want", () => openDialog("onboard", "edit:looking")],
    [!!(p?.careers?.length || p?.interests?.length), "Add careers or interests", () => openDialog("onboard", "edit:interests")],
    [(p?.skills?.length || 0) >= 3, "Add at least 3 skills", () => {}, "/app/profile#skills"],
    [hasResume, "Add your resume", () => {}, "/app/profile#docs"],
  ];
  const done = steps.filter((s) => s[0]).length, pct = Math.round((done / steps.length) * 100), next = steps.find((s) => !s[0]);
  return (
    <section className="side-sec side-strength" aria-label="Profile strength">
      <div className="ss-top"><b>Profile strength</b><span>{pct}%</span></div>
      <div className="ss-bar" role="progressbar" aria-label="Profile strength" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
      {next ? (next[3] ? <Link href={next[3]} className="ss-next">{next[1]}<Icon name="chevron" size={14} /></Link>
        : <button className="ss-next" onClick={next[2]}>{next[1]}<Icon name="chevron" size={14} /></button>)
        : <p className="ss-next done"><Icon name="check" size={14} strokeWidth={3} />Gobby has everything it needs</p>}
    </section>
  );
}

function Account() {
  const { me, plan, sb, openDialog, profile } = useApp();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const wrap = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("click", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const path = usePathname();
  const [shownAt, setShownAt] = useState(path);
  if (shownAt !== path) { setShownAt(path); setOpen(false); }
  return (
    <div className="side-me" ref={wrap}>
      <button ref={btn} className="me-btn" aria-expanded={open} aria-controls="acct" aria-haspopup="dialog" onClick={() => setOpen(!open)} title="Account">
        <Avatar src={profile?.avatar} name={me.name} email={me.email} className="me-av-sm" />
        <span className="me-txt"><b>{me.name || me.email.split("@")[0]}</b><small>{planLine(plan)}</small></span>
        <Icon name="dots" size={18} className="me-dots" />
      </button>
      {open && (
        <div className="acct" id="acct" role="dialog" aria-label="Account">
          <p className="acct-who"><b>{me.name || "Your account"}</b><small>{me.email}</small></p>
          <div className="acct-theme"><span id="acct-th">Appearance</span>
            <div className="seg" role="radiogroup" aria-labelledby="acct-th">{(["auto", "light", "dark"] as Theme[]).map((t) => <button key={t} role="radio" aria-checked={theme === t} onClick={() => setTheme(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
          </div>
          <Link href="/app/profile" className="acct-row"><Icon name="gear" />Profile and settings</Link>
          <button className="acct-row" onClick={() => { setOpen(false); openDialog("memory"); }}><Icon name="brain" />What Gobby remembers</button>
          {plan.plan === "free" && <button className="acct-row" onClick={() => { setOpen(false); openDialog("plans"); }}><Icon name="star" />See plans</button>}
          <button className="acct-row" onClick={() => logOut(sb)}><Icon name="out" />Log out</button>
        </div>
      )}
    </div>
  );
}

export function ScreenHead({ title, children, sub }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="screen-head">
      <div><h1>{title}</h1>{sub && <p className="screen-sub">{sub}</p>}</div>
      {children && <div className="screen-acts">{children}</div>}
    </header>
  );
}
