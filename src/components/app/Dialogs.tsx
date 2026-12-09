"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import { shortDay, reloadTo } from "@/lib/format";
import { saveBlob } from "@/lib/documents/download";
import { useApp } from "./AppContext";
import { PlanCompare, TodayLeft } from "./plans";

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="toasts" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div className="toast" key={t.id}><span>{t.text}</span>
          {t.action && <button type="button" onClick={() => { dismiss(t.id); t.onAction?.(); }}>{t.action}</button>}
        </div>
      ))}
    </div>
  );
}

export function ConfirmHost() {
  const { asking } = useApp();
  return asking ? <Confirm key={asking.title + (asking.input?.value || "")} asking={asking} /> : null;
}
function Confirm({ asking }: { asking: NonNullable<ReturnType<typeof useApp>["asking"]> }) {
  const [val, setVal] = useState(asking.input?.value || "");
  const done = (v: string | boolean | null) => asking.resolve(v);
  return (
    <Modal onClose={() => done(asking.input ? null : false)} labelledBy="ask-title">
      <form className="in" onSubmit={(e) => { e.preventDefault(); done(asking.input ? val.trim() || null : true); }}>
        <h2 id="ask-title">{asking.title}</h2>
        {asking.body && <p className="sub">{asking.body}</p>}
        {asking.input && <label className="fld">{asking.input.label}<input autoFocus value={val} maxLength={120} onChange={(e) => setVal(e.target.value)} /></label>}
        <div className="acts">
          <button type="button" className="btn" onClick={() => done(asking.input ? null : false)}>Cancel</button>
          <button className={`btn primary${asking.danger ? " danger" : ""}`} autoFocus={!asking.input}>{asking.confirm || "OK"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function PlanDialog({ onClose }: { onClose: () => void }) {
  const { plan } = useApp();
  return (
    <Modal onClose={onClose} labelledBy="plan-title" className="dlg wider">
      <div className="in">
        <h2 id="plan-title">{plan.plan === "pro" && !plan.trial ? "Your plan" : "Get more from JobGoblin"}</h2>
        <p className="sub">{plan.trial && plan.endsAt ? `Your ${plan.plan === "pro" ? "Pro" : "Plus"} trial ends ${shortDay(plan.endsAt)}. Pick a plan to keep it after that.` : "Job listings and Gobby cost money to run, so each plan comes with a daily amount."}</p>
        <TodayLeft />
        <PlanCompare />
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Close</button></div>
      </div>
    </Modal>
  );
}

export function MemoryDialog({ onClose }: { onClose: () => void }) {
  const { sb, ask } = useApp();
  const [text, setText] = useState("Loading…");
  useEffect(() => {
    sb.from("memories").select("notes").maybeSingle().then(({ data, error }) =>
      setText(error ? "Memory isn't set up yet." : (data?.notes as string)?.trim() || "Nothing yet. Chat with Gobby and it will remember useful things, like your goals and the jobs you want."));
  }, [sb]);
  const forget = async () => {
    if (!(await ask({ title: "Make Gobby forget everything?", body: "Gobby's notes about you will be erased. Your chats and documents stay.", confirm: "Forget everything", danger: true }))) return;
    const { error } = await sb.from("memories").delete().not("user_id", "is", null);
    setText(error ? "Couldn't clear memory. Try again." : "Forgotten. Gobby starts fresh.");
  };
  return (
    <Modal onClose={onClose} labelledBy="mem-title">
      <div className="in">
        <h2 id="mem-title">What Gobby remembers</h2>
        <p className="sub">Gobby keeps short notes from your chats so it can help you better next time. Only you can see them.</p>
        <pre>{text}</pre>
        <div className="acts"><button type="button" className="btn danger" onClick={forget}>Forget everything</button><button type="button" className="btn" onClick={onClose}>Close</button></div>
      </div>
    </Modal>
  );
}

export function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { sb, toast } = useApp();
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setErr("Your password needs at least 8 characters.");
    if (pw !== pw2) return setErr("Those passwords don't match.");
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(/different|same/i.test(error.message) ? "Pick a password you haven't used before." : /weak|pwned|leaked/i.test(error.message) ? "That password is too easy to guess. Pick a stronger one." : error.message || "Couldn't save that. Try again.");
    onClose(); toast("Password saved.");
  };
  return (
    <Modal onClose={onClose} labelledBy="pw-title">
      <form onSubmit={save} noValidate>
        <h2 id="pw-title">Change your password</h2>
        <p className="sub">Use at least 8 characters. You&apos;ll stay logged in.</p>
        <label className="fld">New password<input type="password" autoComplete="new-password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></label>
        <label className="fld">Type it again<input type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
        {err && <p className="errline" role="alert">{err}</p>}
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Save password</button></div>
      </form>
    </Modal>
  );
}

const PROVIDER_LABEL: Record<string, string> = { google: "Google", azure: "Microsoft" };

export function DeleteAccountDialog({ onClose, fresh = false }: { onClose: () => void; fresh?: boolean }) {
  const { api, sb } = useApp();
  const [pw, setPw] = useState(""), [word, setWord] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    sb.auth.getUser().then(({ data }) => {
      if (!live) return;
      const ids = data.user?.identities || [];
      setProvider(ids.some((i) => i.provider === "email") ? null : ids.find((i) => PROVIDER_LABEL[i.provider])?.provider || null);
    });
    return () => { live = false; };
  }, [sb]);
  const label = provider ? PROVIDER_LABEL[provider] : "";
  const confirmWithProvider = async () => {
    if (!provider) return;
    setBusy(true);
    const back = `${location.origin}/auth/callback?next=${encodeURIComponent("/app/profile?confirm=delete")}`;
    const { error } = await sb.auth.signInWithOAuth({ provider: provider as "google" | "azure", options: { redirectTo: back, ...(provider === "azure" ? { scopes: "email" } : {}) } });
    if (error) { setBusy(false); setErr(`Couldn't open ${label}. Try again.`); }
  };
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (word !== "DELETE") return setErr("Type DELETE in capital letters to confirm.");
    if (!provider && !pw) return setErr("Enter your password.");
    if (provider && !fresh) return setErr(`Confirm it's you with ${label} first.`);
    setBusy(true);
    const r = await api("/api/account/delete", provider ? { confirm: word } : { password: pw, confirm: word });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error || "Couldn't delete your account. Try again.");
    try { for (const k of Object.keys(localStorage)) if (/^jg-/.test(k)) localStorage.removeItem(k); } catch {}
    reloadTo(`/?deleted=1`);
  };
  return (
    <Modal onClose={onClose} labelledBy="del-title">
      <form onSubmit={go} noValidate>
        <h2 id="del-title">Delete your account</h2>
        <p className="sub">This erases your account, jobs, resumes, cover letters, chats and Gobby&apos;s notes. It can&apos;t be undone. Want a copy first? Use &ldquo;Download my data&rdquo; in your account menu.</p>
        <label className="fld">Type DELETE to confirm<input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoFocus /></label>
        {provider === null && <label className="fld">Your password<input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>}
        {provider && (fresh
          ? <p className="okline" role="status"><Icon name="check" size={16} />Confirmed with {label}.</p>
          : <div className="fld"><span>Confirm it&apos;s you</span><button type="button" className="btn" onClick={confirmWithProvider} disabled={busy}>Confirm with {label}</button></div>)}
        {err && <p className="errline" role="alert">{err}</p>}
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary danger" disabled={busy || provider === undefined}>{busy ? "Working…" : "Delete my account"}</button></div>
      </form>
    </Modal>
  );
}

export async function exportData(toast: (t: string) => void) {
  toast("Gathering your data…");
  try {
    const r = await fetch("/api/account/export", { method: "POST" });
    if (!r.ok) throw new Error();
    saveBlob(await r.blob(), `jobgoblin-data-${new Date().toISOString().slice(0, 10)}.json`);
  } catch { toast("Couldn't download your data. Try again."); }
}
