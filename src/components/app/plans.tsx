"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { clock } from "@/lib/format";
import { PLAN_FEATURES } from "@/lib/plans";
import { useApp } from "./AppContext";

export function usePayments() {
  const { config, me, owner, plan } = useApp();
  const paidPlan = plan.trial ? "free" : plan.plan;
  const testing = !(config.plans.plus.link || config.plans.pro.link) && !!owner;
  const link = (id: "plus" | "pro") => config.plans[id].link || (testing ? config.test[id] : null);
  const payUrl = (id: "plus" | "pro") => {
    const l = link(id);
    if (!l) return null;
    const u = new URL(l);
    u.searchParams.set("client_reference_id", `${id}_${me.id}`);
    if (me.email) u.searchParams.set("prefilled_email", me.email);
    return u.toString();
  };
  const manageUrl = () => {
    const l = config.manageLink || (testing ? config.test.portal : null);
    if (!l) return null;
    const u = new URL(l);
    if (me.email) u.searchParams.set("prefilled_email", me.email);
    return u.toString();
  };
  const planLink = (id: "plus" | "pro") => (paidPlan === "free" ? payUrl(id) : manageUrl());
  const offers = (only?: ("plus" | "pro")[]) => (["plus", "pro"] as const).filter((id) => id !== paidPlan && (!only || only.includes(id)) && planLink(id));
  return { paidPlan, testing, planLink, manageUrl, offers };
}

function PlanCards({ only }: { only?: ("plus" | "pro")[] }) {
  const { config } = useApp();
  const { paidPlan, testing, planLink, offers } = usePayments();
  const list = offers(only);
  if (!list.length) return null;
  return (
    <>
      <div className="plans">
        {list.map((id) => {
          const x = config.plans[id], name = id === "pro" ? "Pro" : "Plus";
          return (
            <div key={id} className={`plan${id === "pro" ? " best" : ""}`}>
              <div className="pname">{name}</div>
              <div className="pprice">{x.price}<span>/month</span></div>
              <ul>{PLAN_FEATURES[id].map((f) => <li key={f}>{f}</li>)}</ul>
              <a className="paybtn" href={planLink(id)!} target="_blank" rel="noopener noreferrer">{paidPlan === "free" ? "Get" : "Switch to"} {name}</a>
            </div>
          );
        })}
      </div>
      <p className="refill">Unlimited means fair use: up to 1,000 messages a day and 300 job cards an hour.</p>
      {testing && <p className="testnote"><b>Test mode.</b> Only site owners see this until Stripe takes real payments. Pay with card 4242 4242 4242 4242, any future date and any CVC. No real money moves.</p>}
    </>
  );
}

function TrialOffer() {
  const { sb, plan, loadPlan, toast } = useApp();
  const [offer, setOffer] = useState<{ plan: string; days: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    sb.rpc("trial_offer").then(({ data, error }) => { if (live && !error && data?.available) setOffer({ plan: data.plan, days: data.days }); });
    return () => { live = false; };
  }, [sb, plan.plan]);
  if (!offer || plan.trial || plan.plan !== "free") return null;
  const name = offer.plan === "plus" ? "Plus" : "Pro";
  const start = async () => {
    setBusy(true);
    const { data, error } = await sb.rpc("claim_trial");
    setBusy(false);
    if (error || !data?.granted) { setOffer(null); toast("The free trial isn't available right now."); return; }
    setOffer(null);
    await loadPlan();
    toast(`Your ${data.days}-day ${name} trial has started. Enjoy!`);
  };
  return (
    <div className="trial-offer">
      <p><b>Try {name} free for {offer.days} days.</b> No card needed. You go back to Free on your own when it ends.</p>
      <button className="btn primary sm" onClick={start} disabled={busy}>{busy ? "Starting…" : `Start free ${name} trial`}</button>
    </div>
  );
}

export function PlanCompare() {
  const { config } = useApp();
  const { paidPlan, testing, planLink } = usePayments();
  const rows: ["free" | "plus" | "pro", string, string][] = [["free", "Free", "$0"], ["plus", "Plus", config.plans.plus.price], ["pro", "Pro", config.plans.pro.price]];
  return (
    <>
      <TrialOffer />
      <div className="plans three">
        {rows.map(([id, name, price]) => {
          const mine = id === paidPlan, link = id !== "free" && !mine ? planLink(id) : null;
          return (
            <div key={id} className={`plan${id === "pro" ? " best" : ""}${mine ? " mine" : ""}`}>
              <div className="pname">{name}{mine && <span className="ptag">Your plan</span>}</div>
              <div className="pprice">{price}{id !== "free" && <span>/month</span>}</div>
              <ul>{PLAN_FEATURES[id].map((f) => <li key={f}><Icon name="check" size={14} strokeWidth={3} />{f}</li>)}</ul>
              {id === "free" ? null : mine ? <span className="paybtn ghost">You have {name}</span>
                : link ? <a className="paybtn" href={link} target="_blank" rel="noopener noreferrer">{paidPlan === "free" ? "Get" : "Switch to"} {name}</a>
                : <span className="paybtn ghost" aria-disabled="true">Coming soon</span>}
            </div>
          );
        })}
      </div>
      <p className="refill">New job cards and messages arrive 24 hours after your first one of the day. Unlimited means fair use.</p>
      {testing && <p className="testnote"><b>Test mode.</b> Only site owners see this until Stripe takes real payments. Pay with card 4242 4242 4242 4242, any future date and any CVC. No real money moves.</p>}
    </>
  );
}

export function TodayLeft() {
  const { sb, plan } = useApp();
  const [d, setD] = useState<{ cards?: { limit: number | null; left: number | null }; messages?: { limit: number; left: number } | null } | null>(null);
  useEffect(() => { sb.rpc("my_allowance").then(({ data, error }) => { if (!error && data) setD(data); }); }, [sb, plan.plan]);
  if (!d) return null;
  const bits = [d.cards?.limit != null && d.cards.left != null && `${d.cards.left} of ${d.cards.limit} job cards`, d.messages && `${d.messages.left} of ${d.messages.limit} messages`].filter(Boolean);
  return bits.length ? <p className="today-left"><b>Left today:</b> {bits.join(" · ")}</p> : null;
}

function Paywall({ msg, resetAt, only }: { msg: string; resetAt?: string; only?: ("plus" | "pro")[] }) {
  const { offers } = usePayments();
  const has = offers(only).length > 0;
  return (
    <div className="paycard">
      <p><b>{msg}</b></p>
      {has && <><p>Want more? Pick a plan:</p><PlanCards only={only} /></>}
      {resetAt && <p className="refill">{has ? "Or wait: " : ""}more at {clock(resetAt)}.</p>}
    </div>
  );
}

export interface AiErrorData { error?: string; code?: string; resetAt?: string }
export function AiErrorMessage({ data = {}, status }: { data?: AiErrorData; status: number }) {
  if (data.code === "paywall" || data.code === "upsell") return <Paywall msg={data.error || "You've reached your limit for now."} resetAt={data.resetAt} only={data.code === "upsell" ? ["pro"] : undefined} />;
  if (data.code === "limit") return <><p>{data.error}</p>{data.resetAt && <p className="refill">More at {clock(data.resetAt)}.</p>}</>;
  if (data.code === "no_key") return <p>My brain isn&apos;t plugged in yet. Whoever runs this site needs to add an AI key.</p>;
  if (status === 429) return <p>Gobby needs a short breather. Try again in a minute.</p>;
  return <p>{data.error || "Something went wrong reaching JobGoblin. Try again."}</p>;
}
