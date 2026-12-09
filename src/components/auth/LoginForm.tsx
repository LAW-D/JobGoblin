"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AuthError } from "@supabase/supabase-js";
import { browserClient } from "@/lib/supabase/client";
import { reloadTo } from "@/lib/format";
import type { Provider } from "@/lib/supabase/providers";

type Mode = "signup" | "login" | "reset" | "newpw" | "check" | "expired";
const TEXT: Record<Mode, [string, string, string]> = {
  signup: ["Create your account", "It's free and takes about 30 seconds.", "Create account"],
  login: ["Welcome back", "Log in to keep going with JobGoblin.", "Log in"],
  reset: ["Reset your password", "We'll email you a link to set a new password.", "Send reset link"],
  newpw: ["Choose a new password", "Pick something you haven't used before.", "Save new password"],
  check: ["Check your email", "", "Resend email"],
  expired: ["That link expired", "Email links work once and expire after an hour. If you already clicked one, just log in. Otherwise, we'll send you a new link.", "Send a new link"],
};
const PENDING = "jg-pending-email";
const noop = () => () => {};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function friendly(e: Partial<AuthError> | null): string {
  const t = e?.message || "", c = e?.code || "";
  if (/invalid login/i.test(t)) return "That email and password don't match. Try again, or reset your password.";
  if (/already registered|already exists/i.test(t)) return "There's already an account with that email. Try logging in.";
  if (c === "weak_password" || /weak|pwned|leaked/i.test(t)) return "That password is too easy to guess or has appeared in a data leak. Pick a stronger one.";
  if (c === "email_address_not_authorized" || /not authorized/i.test(t)) return "JobGoblin can't send email to that address yet. Ask the site owner to finish setting up email.";
  if (c === "over_email_send_rate_limit" || /email rate limit/i.test(t)) return "Too many emails went out just now. Wait a few minutes and try again.";
  if (/security purposes|after \d+ seconds/i.test(t)) return "Wait a minute before asking for another email.";
  if (/rate|too many/i.test(t)) return "Too many tries. Wait a minute and try again.";
  return t || "Something went wrong. Try again.";
}

const PROVIDER_NAME: Record<Provider, string> = { google: "Google", azure: "Microsoft" };

function ProviderLogo({ p }: { p: Provider }) {
  if (p === "google") return (
    <svg viewBox="0 0 18 18" width="20" height="20" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.96 10.71a5.4 5.4 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.46 3.44 1.35l2.58-2.58A8.65 8.65 0 0 0 9 0 9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
  return (
    <svg viewBox="0 0 21 21" width="19" height="19" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" /><rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" /><rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

export function LoginForm({ initialMode, next, enabled, providers = [], notice }: { initialMode: Exclude<Mode, "check">; next: string; enabled: boolean; providers?: Provider[]; notice?: string }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const stored = useSyncExternalStore(noop, () => { try { return localStorage.getItem(PENDING) || ""; } catch { return ""; } }, () => "");
  const [typed, setEmail] = useState<string | null>(null);
  const email = typed ?? stored;
  const [pw, setPw] = useState("");
  const [name, setName] = useState("");
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(!enabled ? { text: "Accounts aren't switched on for this site yet." } : notice ? { text: notice } : null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<Provider | null>(null);
  const [wait, setWait] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => { if (first.current) { first.current = false; return; } title.current?.focus(); }, [mode]);

  const go = (m: Mode) => { setMode(m); setMsg(null); setPw(""); };
  const callback = (to = next) => `${location.origin}/auth/callback?next=${encodeURIComponent(to)}`;
  const pending = (v: string | null) => { try { if (v) localStorage.setItem(PENDING, v); else localStorage.removeItem(PENDING); } catch {} };
  const enter = () => { pending(null); reloadTo(next); };

  async function withProvider(p: Provider) {
    const sb = browserClient();
    if (!sb || leaving) return;
    setLeaving(p); setMsg(null);
    const { error } = await sb.auth.signInWithOAuth({
      provider: p,
      options: { redirectTo: callback(), ...(p === "azure" ? { scopes: "email" } : {}), ...(p === "google" ? { queryParams: { prompt: "select_account" } } : {}) },
    });
    if (error) { setLeaving(null); setMsg({ text: friendly(error) }); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sb = browserClient();
    if (!sb || busy) return;
    const em = email.trim();
    if (mode !== "newpw" && mode !== "check" && !EMAIL.test(em)) return setMsg({ text: "Enter a real email address." });
    if (mode === "signup" && !name.trim()) return setMsg({ text: "Enter your name." });
    if ((mode === "signup" || mode === "newpw") && pw.length < 8) return setMsg({ text: "Your password needs at least 8 characters." });
    if (mode === "login" && !pw) return setMsg({ text: "Enter your password." });
    setBusy(true); setMsg(null);
    try {
      if (mode === "signup") {
        const { data, error } = await sb.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: callback(), data: { name: name.replace(/\s+/g, " ").trim().slice(0, 80) } } });
        if (error) throw error;
        if (data.session) return enter();
        if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) { go("login"); setMsg({ text: "There's already an account with that email. Log in, or reset your password." }); return; }
        pending(em); go("check"); setWait(60);
      } else if (mode === "check" || mode === "expired") {
        const { error } = await sb.auth.resend({ type: "signup", email: em, options: { emailRedirectTo: callback() } });
        if (error) throw error;
        pending(em); setWait(60); setMode("check"); setMsg({ text: "Sent! Look for the newest email from JobGoblin.", ok: true });
      } else if (mode === "login") {
        const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
        if (error && (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message))) { pending(em); go("check"); setMsg({ text: "You still need to confirm your email. Click the link we sent, or resend it." }); return; }
        if (error) throw error;
        return enter();
      } else if (mode === "newpw") {
        const { error } = await sb.auth.updateUser({ password: pw });
        if (error) throw error;
        setMsg({ text: "Password saved! Taking you to JobGoblin…", ok: true });
        setTimeout(() => reloadTo(`/app`), 1000);
      } else if (mode === "reset") {
        const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: callback("/login?mode=newpw") });
        if (error) throw error;
        setMsg({ text: "If that email has an account, a reset link is on its way.", ok: true });
      }
    } catch (err) { setMsg({ text: friendly(err as AuthError) }); }
    finally { setBusy(false); }
  }

  const [h, sub, cta] = TEXT[mode];
  const tabs = mode === "signup" || mode === "login";
  const showEmail = mode !== "newpw" && mode !== "check";
  const showPw = mode === "signup" || mode === "login" || mode === "newpw";
  const resendLocked = (mode === "check" || mode === "expired") && wait > 0;

  return (
    <div className="auth-card">
      {tabs && (
        <div className="auth-tabs" role="tablist" aria-label="Account">
          <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => go("signup")}>Sign up</button>
          <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => go("login")}>Log in</button>
        </div>
      )}
      <h2 ref={title} tabIndex={-1}>{h}</h2>
      <p className="sub">{mode === "check" ? <>We sent a link to <b>{email.trim()}</b>. Click it to finish making your account. It can take a minute, so check your spam folder too.</> : sub}</p>
      {tabs && enabled && providers.length > 0 && (
        <>
          <div className="oauth">
            {providers.map((p) => (
              <button key={p} type="button" className="btn lg oauth-btn" disabled={!!leaving} onClick={() => withProvider(p)}>
                <ProviderLogo p={p} />{leaving === p ? `Opening ${PROVIDER_NAME[p]}…` : `Continue with ${PROVIDER_NAME[p]}`}
              </button>
            ))}
          </div>
          <p className="or" aria-hidden="true"><span>or with email</span></p>
        </>
      )}
      <form onSubmit={submit} noValidate className="auth-form">
        {mode === "signup" && (
          <label className="fld">Name
            <input type="text" autoComplete="name" placeholder="Your first and last name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={msg && !msg.ok && /name/i.test(msg.text) ? true : undefined} />
          </label>
        )}
        {showEmail && (
          <label className="fld">Email
            <input type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={msg && !msg.ok && /email/i.test(msg.text) ? true : undefined} />
          </label>
        )}
        {showPw && (
          <label className="fld">
            <span>Password {(mode === "signup" || mode === "newpw") && <small>At least 8 characters</small>}</span>
            <span className="pwfield">
              <input type={show ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} />
              <button type="button" className="peek" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}<span className="vh"> password</span></button>
            </span>
          </label>
        )}
        {msg && <p className={msg.ok ? "okmsg" : "errline"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
        <button className="btn primary lg auth-go" type="submit" disabled={!enabled || busy || resendLocked}>{busy ? "One moment…" : resendLocked ? `Resend in ${wait}s` : cta}</button>
        <div className="auth-alt">
          {mode === "login" && <button type="button" className="linkbtn" onClick={() => go("reset")}>Forgot your password?</button>}
          {mode === "check" && <><button type="button" className="linkbtn" onClick={() => go("login")}>I clicked it. Log me in</button><button type="button" className="linkbtn" onClick={() => go("signup")}>Use a different email</button></>}
          {(mode === "expired" || mode === "reset") && <button type="button" className="linkbtn" onClick={() => go("login")}>Back to log in</button>}
        </div>
      </form>
      <p className="auth-foot">By signing up you agree to use JobGoblin kindly. Never share private info like passwords in chat. Read our <Link href="/privacy">privacy page</Link>.</p>
    </div>
  );
}
