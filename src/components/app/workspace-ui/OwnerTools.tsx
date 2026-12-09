"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { money, when } from "@/lib/format";
import type { OwnerSettings, Pending } from "@/lib/types";
import { useApp } from "../AppContext";

const PLAN_OPTIONS = [{ value: "pro" as const, label: "Pro" }, { value: "plus" as const, label: "Plus" }];

interface Revenue { connected?: boolean; failed?: boolean; error?: string; test?: boolean; monthly?: number; subscribers?: { total: number; plus: number; pro: number; other: number }; last30?: { gross: number; fees: number; refunds: number; net: number } }

function useOwnerCode() {
  const { sb, toast } = useApp();
  const [req, setReq] = useState<{ factorId: string; setup: { qr_code: string; secret: string } | null; done: (ok: boolean) => void } | null>(null);
  const ask = async (): Promise<boolean> => {
    const mfa = sb.auth.mfa;
    const { data: lf, error } = await mfa.listFactors();
    if (error || !lf) { toast("Couldn't reach the code check. Try again."); return false; }
    let factorId = lf.totp?.[0]?.id, setup = null;
    if (!factorId) {
      for (const f of (lf.all || []).filter((f) => f.factor_type === "totp" && f.status !== "verified")) await mfa.unenroll({ factorId: f.id });
      const { data, error: e2 } = await mfa.enroll({ factorType: "totp", friendlyName: "JobGoblin owner" });
      if (e2 || !data) { toast("Couldn't reach the code check. Try again."); return false; }
      setup = data.totp; factorId = data.id;
    }
    return new Promise((done) => setReq({ factorId: factorId!, setup, done }));
  };
  const dialog = req && <CodeDialog {...req} onClose={(ok) => { req.done(ok); setReq(null); }} />;
  return { ask, dialog };
}

function CodeDialog({ factorId, setup, onClose }: { factorId: string; setup: { qr_code: string; secret: string } | null; onClose: (ok: boolean) => void }) {
  const { sb } = useApp();
  const [code, setCode] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.replace(/\D/g, "");
    if (c.length !== 6) return setErr("Type the 6 digits the app shows.");
    setBusy(true);
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: c });
    setBusy(false);
    if (error) return setErr("That code didn't work. Codes change every 30 seconds, so check the app and try again.");
    onClose(true);
  };
  return (
    <Modal onClose={() => onClose(false)} labelledBy="code-title">
      <form className="codefm" onSubmit={go} noValidate>
        <h2 id="code-title">{setup ? "Set up your authenticator app" : "Enter your code"}</h2>
        {setup ? <>
          <p className="sub">You do this once. After that, owner changes ask for a code from your phone.</p>
          <ol className="steps">
            <li>On your phone, open an authenticator app, like Google Authenticator or Microsoft Authenticator.</li>
            <li>Add an account and scan this code.<img className="qr" src={setup.qr_code} alt="QR code to scan with your authenticator app" width={176} height={176} />
              <span className="hint">Can&apos;t scan it? Type this key into the app instead: <b className="key">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</b></span></li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
        </> : <p className="sub">Open the authenticator app on your phone and type the 6-digit code for JobGoblin.</p>}
        <label className="fld">6-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={9} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} autoFocus /></label>
        {err && <p className="errline" role="alert">{err}</p>}
        <div className="acts"><button type="button" className="btn" onClick={() => onClose(false)}>Cancel</button><button className="btn primary" disabled={busy}>{setup ? "Finish setup and save" : "Save"}</button></div>
      </form>
    </Modal>
  );
}

export function OwnerTools() {
  const { owner, admin } = useApp();
  if (owner) return <OwnerPanel owner={owner} />;
  if (admin) return <AdminPanel />;
  return null;
}

function OwnerPanel({ owner: raw }: { owner: OwnerSettings }) {
  const { sb, toast, setOwner, setPending, pending, ask, openDialog } = useApp();
  const code = useOwnerCode();
  const num = (v: unknown) => (Number.isFinite(+(v as number)) ? Math.max(0, Math.round(+(v as number))) : 0);
  const o = { ...raw, trialDays: num(raw.trialDays) || 7, accounts: num(raw.accounts), setUp: num(raw.setUp), onTrial: num(raw.onTrial), paying: num(raw.paying) };
  const [on, setOn] = useState(o.trialOn), [days, setDays] = useState(o.trialDays), [plan, setPlan] = useState(o.trialPlan || "pro");
  const [busy, setBusy] = useState(false), [revenue, setRevenue] = useState<Revenue | null>(null), [invite, setInvite] = useState<string | null>(null);
  useEffect(() => {
    sb.functions.invoke("owner-revenue", { method: "POST" }).then(({ data, error }) => setRevenue(error || !data ? { failed: true } : data)).catch(() => setRevenue({ failed: true }));
  }, [sb]);
  const label = plan === "plus" ? "Plus" : "Pro";
  const since = o.trialSince ? when(o.trialSince) : "";
  const save = async () => {
    setBusy(true);
    if (!(await code.ask())) { setBusy(false); return; }
    const d = Math.max(1, Math.min(30, Math.round(days) || 7));
    const { data, error } = await sb.rpc("set_trial", { turn_on: on, days: d, plan_name: plan });
    setBusy(false);
    if (error) return toast(error.code === "JG2FA" ? "That code ran out. Save again and enter a new one." : error.message || "Couldn't save that.");
    setOwner(data as OwnerSettings); toast(on ? `Free trial is on: ${d} days for new accounts.` : "Free trial is off.");
  };
  const decide = async (kind: "req" | "adm", id: string, yes: boolean, email?: string, approved?: boolean) => {
    if (kind === "adm" && !yes && approved && !(await ask({ title: `Remove ${email} as an admin?`, confirm: "Remove", danger: true }))) return;
    if (!(await code.ask())) return;
    const { data, error } = kind === "req" ? await sb.rpc("decide_trial_request", { request: id, approve: yes }) : await sb.rpc("decide_admin", { target: id, approve: yes });
    if (error) {
      toast(error.code === "JG2FA" ? "That code ran out. Try again and enter a new one." : error.message || "Couldn't save that.");
      const p = await sb.rpc("owner_pending"); if (!p.error && p.data) setPending(p.data as Pending);
      return;
    }
    if (kind === "req") { setOwner(data.settings); setPending(data.pending); toast(yes ? `Approved. The free trial is now ${data.settings.trialOn ? "on" : "off"}.` : "Denied. Nothing changed."); }
    else { setPending(data as Pending); toast(yes ? `${email || "They"} can now ask to change the free trial.` : "Done. They are not an admin."); }
  };
  const makeInvite = async () => {
    const { data, error } = await sb.rpc("create_admin_invite");
    if (error || !data) return toast(error?.message || "Couldn't make an invite link.");
    setInvite(`${location.origin}/app/invite/${data.token}`);
  };
  const r = revenue, waiting = [...pending.requests.map((x) => ({ ...x, k: "req" as const })), ...pending.admins.filter((a) => a.status === "pending").map((a) => ({ ...a, k: "adm" as const }))];
  return (
    <div className="owner">
      <div className="sechead"><h2>Owner tools</h2></div>
      <label className="switch"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />Free trial for new accounts</label>
      <div className="row3">
        <label className="fld">Days<NumberField min={1} max={30} value={days} onChange={setDays} /></label>
        <label className="fld">Plan<Select value={plan} onChange={setPlan} options={PLAN_OPTIONS} /></label>
        <button className="btn sm primary" onClick={save} disabled={busy}>Save</button>
      </div>
      <p className="stat">{o.trialOn ? `On since ${since}. Accounts made after that get ${o.trialDays} days of ${label}, once.` : "Off. New accounts start on the free plan."}</p>
      <p className="stat">{o.accounts} account{o.accounts === 1 ? "" : "s"}. {o.setUp} finished setup, {o.onTrial} on a trial, {o.paying} paying.</p>
      <p className="stat">{o.twoFactor ? "Saving asks for a code from your authenticator app." : "Saving asks for a code from an authenticator app on your phone. You'll set that up the first time you save."}</p>
      <div className="btns" style={{ marginTop: 10 }}><button className="btn sm" onClick={() => openDialog("onboard", "preview")}><Icon name="eye" />Preview the setup screens</button></div>
      {waiting.length > 0 && (
        <div className="osub wait"><h3>Waiting for your approval</h3><ul className="olist">{waiting.map((x) => (
          <li key={x.k + ("id" in x ? x.id : x.userId)}>
            <span><b>{x.email}</b> {x.k === "req" ? `wants to turn the free trial ${"turnOn" in x && x.turnOn ? `on: ${+x.days} days of ${x.plan === "plus" ? "Plus" : "Pro"}` : "off"}.` : "wants to be an admin."}<small>{when(x.at)}</small></span>
            <span className="btns">
              <button className="btn sm primary" onClick={() => decide(x.k, "id" in x ? x.id : x.userId, true, x.email)}>Approve</button>
              <button className="btn sm" onClick={() => decide(x.k, "id" in x ? x.id : x.userId, false, x.email)}>Deny</button>
            </span>
          </li>))}</ul></div>
      )}
      <div className="osub"><h3>Admins</h3>
        <p className="stat" style={{ marginTop: 0 }}>Admins can ask to turn the free trial on or off. Nothing changes until you approve it with your authenticator code.</p>
        {pending.admins.some((a) => a.status === "approved") && <ul className="olist">{pending.admins.filter((a) => a.status === "approved").map((a) => <li key={a.userId}><span>{a.email}</span><span className="btns"><button className="btn sm" onClick={() => decide("adm", a.userId, false, a.email, true)}>Remove</button></span></li>)}</ul>}
        <div className="btns" style={{ marginTop: 10 }}><button className="btn sm" onClick={makeInvite}><Icon name="plus" />Invite an admin</button></div>
      </div>
      <div className="osub"><h3>Revenue</h3>
        {!r ? <p className="stat">Loading…</p>
          : r.failed || r.error ? <p className="stat">{r.error || "Couldn't load revenue right now."}</p>
          : !r.connected ? <p className="stat">Not connected to Stripe yet. Once it is, your monthly revenue shows here, only for you.</p>
          : <>
            <p className="rev"><b>{money(r.monthly || 0)}</b> a month from {r.subscribers?.total || 0} subscriber{r.subscribers?.total === 1 ? "" : "s"}</p>
            <p className="stat">{r.subscribers?.pro || 0} on Pro, {r.subscribers?.plus || 0} on Plus{r.subscribers?.other ? `, ${r.subscribers.other} other` : ""}.</p>
            <p className="stat">Last 30 days: {money(r.last30?.gross || 0)} paid, {money(r.last30?.fees || 0)} Stripe fees{r.last30?.refunds ? `, ${money(r.last30.refunds)} refunded` : ""}. You keep {money(r.last30?.net || 0)}.</p>
            {r.test && <p className="stat">These are Stripe test-mode numbers, not real money.</p>}
          </>}
      </div>
      {invite && <InviteDialog link={invite} onClose={() => setInvite(null)} />}
      {code.dialog}
    </div>
  );
}

function InviteDialog({ link, onClose }: { link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal onClose={onClose} labelledBy="inv-title">
      <div className="in">
        <h2 id="inv-title">Invite an admin</h2>
        <p className="sub">Send this link to one person. It works once and expires in 7 days. After they open it, you still approve them here.</p>
        <label className="fld">Invite link<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
        <p className="stat" style={{ fontSize: 13, color: "var(--mute)", margin: 0 }}>This link is only shown now, so copy it before closing.</p>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Done</button>
          <button type="button" className="btn primary" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch {} }}><Icon name="copy" />{copied ? "Copied" : "Copy link"}</button></div>
      </div>
    </Modal>
  );
}

function AdminPanel() {
  const { admin: a, sb, toast, setAdmin } = useApp();
  const [on, setOn] = useState(!!a?.trialOn), [days, setDays] = useState(Math.max(1, Math.min(30, Math.round(+(a?.trialDays || 7)) || 7))), [plan, setPlan] = useState(a?.trialPlan || "pro");
  const [busy, setBusy] = useState(false);
  if (!a) return null;
  if (a.admin === "pending") return <div className="owner"><div className="sechead"><h2>Admin tools</h2></div><p className="stat" style={{ marginTop: 0 }}>You asked to be an admin. The owner has to approve you first.</p></div>;
  const r = a.request, said = r && ({ pending: "Waiting for the owner to approve it.", approved: "The owner approved it.", denied: "The owner said no.", cancelled: "Cancelled." } as Record<string, string>)[r.status];
  const send = async () => {
    setBusy(true);
    const { data, error } = await sb.rpc("request_trial_change", { turn_on: on, days, plan_name: plan });
    setBusy(false);
    if (error) return toast(error.message || "Couldn't send that.");
    setAdmin(data); sb.functions.invoke("notify-owner", { method: "POST" }).catch(() => {});
    toast("Sent. Nothing changes until the owner approves it.");
  };
  return (
    <div className="owner">
      <div className="sechead"><h2>Admin tools</h2></div>
      <p className="stat" style={{ marginTop: 0 }}>The free trial for new accounts is <b>{a.trialOn ? `on (${a.trialDays} days of ${a.trialPlan === "plus" ? "Plus" : "Pro"})` : "off"}</b>.</p>
      <label className="switch" style={{ marginTop: 10 }}><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />Free trial for new accounts</label>
      <div className="row3">
        <label className="fld">Days<NumberField min={1} max={30} value={days} onChange={setDays} /></label>
        <label className="fld">Plan<Select value={plan} onChange={setPlan} options={PLAN_OPTIONS} /></label>
        <button className="btn sm primary" onClick={send} disabled={busy}>Ask the owner</button>
      </div>
      <p className="stat">Nothing changes until the owner approves it.</p>
      {r && said && <p className="stat">Your last request, {when(r.at)}: turn it {r.turnOn ? "on" : "off"}. {said}</p>}
    </div>
  );
}
