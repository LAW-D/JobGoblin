"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mark } from "@/components/brand/Logo";
import { Banner } from "@/components/jobs/Banner";
import { CityField, usePlaces } from "@/components/jobs/CityField";
import { PlaceMap } from "@/components/jobs/PlaceMap";
import { find } from "@/lib/geo";
import { CompanyLogo } from "@/components/jobs/CompanyLogo";
import { TutorialGif } from "@/components/ui/TutorialGif";
import { Icon, type IconName } from "@/components/ui/Icon";
import { LIMITS } from "@/lib/plans";
import { Modal } from "@/components/ui/Modal";
import { clock, postedAgo, safeUrl } from "@/lib/format";
import { useEdgeFade, useLocalStorage, useReducedMotion } from "@/lib/hooks";
import { companyHue, sceneFor } from "@/lib/company";
import { isStrongMatch, matchReasons, type Reason } from "@/lib/match";
import type { Listing } from "@/lib/types";
import { useApp } from "../AppContext";

type State = "loading" | "looking" | "error" | "place" | "cards" | "empty" | "out";
interface Allowance { limit: number | null; left: number | null; resetAt: string | null }
const PILLS = [["all", "For you"], ["part", "Part-time"], ["intern", "Internships"], ["full", "Full-time"], ["remote", "Remote"], ["pay", "Shows pay"]] as const;
type Pill = (typeof PILLS)[number][0];
const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
interface Last { job: Listing; liked: boolean; jobId: string | null }

export function Discover() {
  const { profile, plan } = useApp();
  return <DiscoverDeck key={`${plan.plan} ${profile?.location || ""}`} />;
}

function DiscoverDeck() {
  const app = useApp();
  const router = useRouter();
  const { sb, profile, saveProfile, toast, plan, setMatches, setRecent, openDialog, api, dialog } = app;
  const [stack, setStack] = useState<Listing[]>([]);
  const [state, setState] = useState<State>("loading");
  const [place, setPlace] = useState(profile?.location || "");
  const [note, setNote] = useState("");
  const [pill, setPill] = useLocalStorage<Pill>("jg-pill", "all", PILLS.map((p) => p[0]));
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Last | null>(null);
  const [details, setDetails] = useState<Listing | null>(null);
  const [matched, setMatched] = useState<{ job: Listing; reasons: Reason[]; jobId: string } | null>(null);
  const [tip, setTip] = useLocalStorage<"seen" | "new">("jg-swipe-tip", "new", ["seen", "new"]);
  const [allow, setAllow] = useState<Allowance | null>(null);
  const takeAllowance = useCallback((a: unknown) => { if (a && typeof a === "object" && "limit" in a) setAllow(a as Allowance); }, []);
  const refreshed = useRef(false), more = useRef(true);
  const paid = plan.plan === "plus" || plan.plan === "pro";

  const fetchFeed = useCallback(() => sb.rpc("job_feed", { lim: 40 }), [sb]);
  const takeFeed = useCallback(({ data, error }: Awaited<ReturnType<typeof fetchFeed>>, append = false): State => {
    if (error || !data) return "error";
    takeAllowance(data.allowance);
    if (data.needsLocation) return "place";
    setPlace(data.location || "");
    const fresh = (data.jobs || []) as Listing[];
    const out = data.allowance?.left === 0;
    more.current = fresh.length >= 40;
    let n = 0;
    setStack((s) => { const next = append ? [...s, ...fresh.filter((j) => !s.some((x) => x.id === j.id))] : fresh; n = next.length; return next; });
    return (append ? n : fresh.length) ? "cards" : out ? "out" : "empty";
  }, [takeAllowance]);
  const load = useCallback(async (append = false) => takeFeed(await fetchFeed(), append), [fetchFeed, takeFeed]);
  const refresh = useCallback(async () => {
    refreshed.current = true;
    const { data, error } = await sb.functions.invoke("jobs-refresh", { method: "POST" }).catch(() => ({ data: null, error: true }));
    setNote(!error && data?.connected === false ? "off" : "");
    return !error && data?.fetched > 0;
  }, [sb]);
  const settle = useCallback(async (first: State) => {
    let s = first;
    if ((s === "empty" || s === "cards") && !refreshed.current) {
      if (s === "empty") setState("looking");
      const got = await refresh();
      if (got || s === "empty") s = await load(s === "cards");
    }
    setState(s);
  }, [load, refresh]);
  const start = useCallback(async () => {
    setState("loading");
    await settle(await load());
  }, [load, settle]);
  useEffect(() => {
    let live = true;
    fetchFeed().then((r) => { if (live) settle(takeFeed(r)); });
    return () => { live = false; };
  }, [fetchFeed, takeFeed, settle]);

  const shown = useMemo(() => stack.filter((j) =>
    pill === "all" ? true : pill === "remote" ? j.remote : pill === "pay" ? !!j.salary : letters(j.type).includes(pill)), [stack, pill]);
  const top = shown[0];
  const showTip = tip === "new" && state === "cards" && !!top && !dialog && !!profile?.onboarded_at;

  const decide = useCallback(async (j: Listing, liked: boolean, ready = false) => {
    if (busy) return;
    setBusy(true);
    const { data, error } = await sb.rpc("swipe_job", { listing: j.id, liked });
    setBusy(false);
    if (error) { toast(error.message || "Couldn't save that. Try again."); return; }
    takeAllowance(data?.allowance);
    if (data?.out) { setDetails(null); setStack([]); setState("out"); return; }
    setStack((s) => s.filter((x) => x.id !== j.id));
    setDetails(null);
    const jobId: string | null = data?.jobId || null;
    setLast({ job: j, liked, jobId });
    if (!liked) return;
    if (data?.saved) {
      setMatches((n) => n + 1);
      if (jobId) setRecent((r) => [{ id: jobId, title: j.title, company: j.company, status: "saved", logo_url: j.logo || "", company_site: j.site || "" }, ...r].slice(0, 5));
    }
    if (ready && jobId) {
      if (!paid) { toast("Saved. Gobby gets applications ready on Plus and Pro.", { action: "See plans", onAction: () => openDialog("plans") }); return; }
      const key = "ready-" + jobId;
      toast(`Saved. Getting your application for ${j.company || j.title} ready…`, { key, ms: 60000 });
      api("/api/doc", { mode: "apply", jobId }).then((r) => toast(r.ok ? `Your application for ${j.company || j.title} is ready.` : r.data.error || "Couldn't get that application ready.",
        r.ok ? { key, action: "Review", onAction: () => router.push(`/app/matches?job=${jobId}`) } : { key }));
      return;
    }
    const reasons = matchReasons(j, profile);
    if (jobId && isStrongMatch(reasons)) setMatched({ job: j, reasons, jobId });
  }, [busy, sb, toast, setMatches, setRecent, paid, openDialog, api, profile, router, takeAllowance]);

  const undo = useCallback(async () => {
    if (!last) return;
    const r = await sb.rpc("unswipe_job", last.jobId ? { listing: last.job.id, job: last.jobId } : { listing: last.job.id });
    if (r.error) return toast("Couldn't undo that.");
    takeAllowance(r.data?.allowance);
    if (r.data?.undone === false) { setLast(null); return toast("That swipe is too old to undo."); }
    if (last.jobId && r.data?.jobRemoved !== false) { setMatches((n) => Math.max(0, n - 1)); setRecent((x) => x.filter((y) => y.id !== last.jobId)); }
    else if (last.jobId) toast("Gobby already started on that one, so it stays in your matches.");
    setStack((s) => [last.job, ...s.filter((x) => x.id !== last.job.id)]);
    setLast(null); setState("cards");
  }, [last, sb, toast, setMatches, setRecent, takeAllowance]);

  useEffect(() => {
    if (state !== "cards") return;
    if (!stack.length) {
      (async () => {
        setState("loading");
        let s: State = more.current || allow?.left === 0 ? await load() : "empty";
        if (s === "empty" && !refreshed.current) { setState("looking"); await refresh(); s = await load(); }
        setState(s as State);
      })();
    } else if (stack.length <= 3 && more.current) load(true);
  }, [stack.length, state, load, refresh, allow?.left]);

  const [picking, setPicking] = useState(false);
  const [recentPlaces, setRecentPlaces] = useLocalStorage<string>("jg-places", "");
  const goTo = async (raw: string) => {
    const v = raw.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!/[a-z0-9]/i.test(v)) return false;
    setPicking(false);
    const list = [v, place, ...recentPlaces.split("\n")].filter((x, i, all) => x && all.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i).slice(0, 5);
    setRecentPlaces(list.join("\n"));
    if (v === profile?.location) { setPlace(v); if (state === "place") { setStack([]); refreshed.current = false; start(); } return true; }
    return saveProfile({ location: v });
  };
  const [firstPlace, setFirstPlace] = useState(place);
  const savePlace = async (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); await goTo(firstPlace); };

  const actions = state === "cards" && top && (
    <div className="actions" role="group" aria-label="Choose">
      <button className="act undo" onClick={undo} disabled={!last || busy} aria-label="Undo the last choice" title="Undo (Z)"><Icon name="undo" size={20} /></button>
      <button className="act skip" onClick={() => decide(top, false)} disabled={busy} aria-label={`Skip ${top.title}`} title="Skip (←)"><Icon name="x" size={28} strokeWidth={2.8} /></button>
      <button className="act ready" onClick={() => decide(top, true, true)} disabled={busy} aria-label={`Save ${top.title} and get the application ready`} title="Save and get it ready"><Icon name="bolt" size={20} /></button>
      <button className="act save" onClick={() => decide(top, true)} disabled={busy} aria-label={`Save ${top.title}`} title="Save (→)"><Icon name="heart" size={28} strokeWidth={2.6} /></button>
      <button className="act info" onClick={() => setDetails(top)} aria-label={`Details for ${top.title}`} title="Details (↑)"><Icon name="up" size={20} strokeWidth={2.4} /></button>
    </div>
  );

  return (
    <div className="discover">
      <div className="disc-main">
        <header className="disc-head">
          <div className="disc-top">
            <h1 className="vh">Discover jobs</h1>
            <div className="place-wrap">
              <button className="place-chip" onClick={() => (place ? setPicking(!picking) : setState("place"))} aria-expanded={place ? picking : undefined} aria-controls={place ? "place-pop" : undefined}
                aria-label={place ? `Jobs near ${place}. Change city` : "Set your city"}>
                <Icon name="pin" size={18} /><span>{place || "Set your city"}</span><Icon name="downc" size={14} />
              </button>
              {picking && <PlacePicker current={place} recent={recentPlaces.split("\n").filter((x) => x && x !== place)} onPick={goTo} onClose={() => setPicking(false)} />}
            </div>
            {allow?.limit != null && allow.left != null && state !== "out" && (plan.plan === "free" || allow.left <= 20) && (
              <button className={`cards-left${allow.left <= 5 ? " low" : ""}`} onClick={() => openDialog("plans")} title="Job cards left today. See plans for more.">
                <Icon name="cards" size={16} /><b>{allow.left}</b><span> left today</span>
              </button>
            )}
            <button className="iconbtn" onClick={() => openDialog("onboard", profile?.onboarded_at ? "edit" : "new")} aria-label="Edit what you're looking for" title="What you're looking for"><Icon name="sliders" size={20} /></button>
          </div>
          {(state === "cards" || state === "empty") && <Pills pill={pill} setPill={setPill} />}
        </header>

        <div className="deck-area">
          {state === "loading" || state === "looking" ? <DeckNote title={state === "looking" ? "Finding jobs near you…" : "Shuffling your deck…"} text={state === "looking" ? "This can take a few seconds the first time." : ""} spinner />
            : state === "error" ? <DeckNote title="Jobs couldn't load." text="Check your connection and try again."><button className="btn primary" onClick={() => { refreshed.current = false; start(); }}>Try again</button></DeckNote>
            : state === "place" ? (
              <form className="deck-note place-note" autoComplete="off" onSubmit={savePlace}>
                <h2>Where do you want to work?</h2>
                <p>Gobby finds part-time jobs, internships and entry-level work near there.</p>
                <CityField value={firstPlace} onChange={setFirstPlace} onSubmit={(x) => goTo(x)} autoFocus />
                <div className="btns">{place && <button type="button" className="btn" onClick={() => setState(stack.length ? "cards" : "empty")}>Cancel</button>}<button className="btn primary" disabled={!firstPlace.trim()}>Show me jobs</button></div>
              </form>)
            : state === "out" ? (
              <DeckNote title={allow?.limit ? `That's your ${allow.limit} job cards for today` : "That's all for today"} text={`New cards arrive at ${allow?.resetAt ? clock(allow.resetAt) : "this time tomorrow"}. Until then, get your saved jobs ready.`} icon="cards">
                <Link className="btn primary" href="/app/matches">Go to my matches</Link>
                {plan.plan !== "pro" && <button className="btn" onClick={() => openDialog("plans")}>{plan.plan === "plus" ? "No daily limit with Pro" : `Get up to ${LIMITS.plus.cards} a day with Plus`}</button>}
              </DeckNote>)
            : !top ? (
              <DeckNote title={note === "off" ? "Job listings aren't connected yet." : state === "empty" ? "You've seen every job near you." : "No jobs match that filter."}
                text={note === "off" ? "They'll show up here as soon as they are." : state === "empty" ? `New jobs near ${place} arrive every day. Check your matches, or try a bigger city nearby.` : "Try another filter, or see all jobs for you."}>
                {state === "empty" ? <><Link className="btn primary" href="/app/matches">See my matches</Link><button className="btn" onClick={() => setState("place")}>Change city</button></>
                  : <button className="btn primary" onClick={() => setPill("all")}>Show all jobs</button>}
              </DeckNote>)
            : <div className="deck-wrap"><Deck key={top.id} list={shown} decide={decide} busy={busy} profile={profile} openDetails={setDetails} />{actions}</div>}
          <Keys enabled={state === "cards" && !!top && !details && !matched && !dialog && !showTip && !picking} onLeft={() => top && decide(top, false)} onRight={() => top && decide(top, true)} onUp={() => top && setDetails(top)} onUndo={undo} />
        </div>
      </div>

      {state === "cards" && top && <UpNext jobs={shown.slice(1, 5)} total={shown.length} place={place} open={setDetails} edit={() => openDialog("onboard", "edit")} replay={() => setTip("new")} />}

      {details && <Details job={details} reasons={matchReasons(details, profile)} onClose={() => setDetails(null)} onSkip={() => decide(details, false)} onSave={() => decide(details, true)} busy={busy} />}
      {matched && <Matched {...matched} paid={paid} onClose={() => setMatched(null)} />}
      {showTip && <Tip onDone={() => setTip("seen")} />}
    </div>
  );
}

function PlacePicker({ current, recent, onPick, onClose }: { current: string; recent: string[]; onPick: (v: string) => Promise<boolean>; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [v, setV] = useState(current);
  useEffect(() => {
    const wrap = () => box.current?.closest(".place-wrap");
    const out = (e: MouseEvent) => { if (!wrap()?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); (wrap()?.querySelector(".place-chip") as HTMLElement | null)?.focus(); onClose(); } };
    document.addEventListener("mousedown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  const changed = v.trim() && v.trim().toLowerCase() !== current.toLowerCase();
  return (
    <div ref={box} id="place-pop" className="place-pop" role="dialog" aria-label="Change city">
      <form className="pp-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (changed) onPick(v); }}>
        <label className="pp-label" htmlFor="pp-in">Show jobs near</label>
        <CityField id="pp-in" value={v} onChange={setV} onSubmit={(x) => { if (x.trim() && x.trim().toLowerCase() !== current.toLowerCase()) onPick(x); else onClose(); }} recent={recent} autoFocus />
        <div className="pp-acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!changed}>Show jobs here</button></div>
      </form>
    </div>
  );
}

function Pills({ pill, setPill }: { pill: Pill; setPill: (p: Pill) => void }) {
  const [ref, fade] = useEdgeFade<HTMLDivElement>();
  return (
    <div ref={ref} className={`pills ${fade}`} role="radiogroup" aria-label="Show">
      {PILLS.map(([id, label]) => <button key={id} role="radio" aria-checked={pill === id} className="fpill" onClick={() => setPill(id)}>{label}</button>)}
    </div>
  );
}

function UpNext({ jobs, total, place, open, edit, replay }: { jobs: Listing[]; total: number; place: string; open: (j: Listing) => void; edit: () => void; replay: () => void }) {
  const { profile } = useApp();
  const all = usePlaces();
  const based = [...(profile?.careers || []), ...(profile?.interests || [])].slice(0, 5);
  return (
    <aside className="disc-side" aria-label="Up next">
      <section>
        <h2>Up next <span>{total - 1 > 0 ? `${total - 1} more` : ""}</span></h2>
        {jobs.length ? <ul className="upnext">{jobs.map((j) => (
          <li key={j.id}><button onClick={() => open(j)}>
            <CompanyLogo name={j.company || j.title} logo={j.logo} site={j.site} className="sm" />
            <span className="un-t"><b>{j.title}</b><small>{j.company || "Company not listed"}{j.salary ? ` · ${j.salary}` : ""}</small></span>
          </button></li>))}
        </ul> : <p className="side-note">This is the last card for now.</p>}
      </section>
      <section className="side-card">
        <h2>Your deck</h2>
        {find(all, place) && <PlaceMap place={find(all, place)} all={all} className="mini" />}
        <p>Jobs near <b>{place}</b>{based.length ? <>, picked for {based.join(", ")}</> : null}.</p>
        <button className="btn sm" onClick={edit}><Icon name="sliders" />Change what I see</button>
      </section>
      <section className="side-keys" aria-label="Keyboard shortcuts">
        <h2>Shortcuts</h2>
        <dl><div><dt><kbd>←</kbd></dt><dd>Skip</dd></div><div><dt><kbd>→</kbd></dt><dd>Save</dd></div><div><dt><kbd>↑</kbd></dt><dd>Details</dd></div><div><dt><kbd>Z</kbd></dt><dd>Undo</dd></div></dl>
        <button className="btn sm" onClick={replay}><Icon name="play" />Watch how it works</button>
      </section>
    </aside>
  );
}

function DeckNote({ title, text, spinner, icon, children }: { title: string; text?: string; spinner?: boolean; icon?: IconName; children?: React.ReactNode }) {
  return (
    <div className="deck-note" role="status">
      {spinner ? <span className="note-ico spin"><Mark size={34} /></span> : <span className="note-ico">{icon ? <Icon name={icon} size={30} /> : <Mark size={34} />}</span>}
      <h2>{title}</h2>{text && <p>{text}</p>}
      {children && <div className="btns">{children}</div>}
    </div>
  );
}

function Keys({ enabled, onLeft, onRight, onUp, onUndo }: { enabled: boolean; onLeft: () => void; onRight: () => void; onUp: () => void; onUndo: () => void }) {
  useEffect(() => {
    if (!enabled) return;
    const k = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.target as Element)?.closest?.("input,textarea,select,dialog,[contenteditable]") || document.querySelector("dialog[open]")) return;
      const map: Record<string, () => void> = { ArrowLeft: onLeft, ArrowRight: onRight, ArrowUp: onUp, z: onUndo, Z: onUndo };
      if (map[e.key]) { e.preventDefault(); map[e.key](); }
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [enabled, onLeft, onRight, onUp, onUndo]);
  return null;
}

function Deck({ list, decide, busy, profile, openDetails }: { list: Listing[]; decide: (j: Listing, liked: boolean) => void; busy: boolean; profile: ReturnType<typeof useApp>["profile"]; openDetails: (j: Listing) => void }) {
  const [top, second, third] = list;
  const card = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState({ dx: 0, dy: 0, on: false });
  const [fly, setFly] = useState<null | boolean>(null);
  const d = useRef({ x0: 0, y0: 0, down: false, moved: false });
  const still = useReducedMotion();
  const go = (liked: boolean) => {
    if (busy) return;
    if (still) return decide(top, liked);
    setFly(liked); setTimeout(() => decide(top, liked), 220);
  };
  const k = Math.min(1, Math.abs(drag.dx) / 110);
  const style = (fly !== null
    ? { transition: "transform .24s ease-in, opacity .24s ease-in", transform: `translate(${fly ? 150 : -150}%, ${drag.dy * 0.3}px) rotate(${fly ? 18 : -18}deg)`, opacity: 0 }
    : drag.on ? { transition: "none", transform: `translate(${drag.dx}px, ${drag.dy * 0.3}px) rotate(${drag.dx / 20}deg)` } : { transition: "transform .25s cubic-bezier(.2,.9,.3,1.2)" }) as React.CSSProperties;
  const stamps = { ["--yes" as string]: fly === true ? 1 : drag.dx > 0 ? k : 0, ["--no" as string]: fly === false ? 1 : drag.dx < 0 ? k : 0 } as React.CSSProperties;
  return (
    <div className="deck">
      {third && <JobCard j={third} depth={2} profile={profile} />}
      {second && <JobCard j={second} depth={1} profile={profile} />}
      <JobCard j={top} depth={0} profile={profile} refEl={card} style={{ ...style, ...stamps }} onInfo={() => openDetails(top)}
        handlers={{
          onPointerDown: (e) => { if (busy || e.button > 0 || (e.target as Element).closest("a,button")) return; d.current = { x0: e.clientX, y0: e.clientY, down: true, moved: false }; },
          onPointerMove: (e) => {
            if (!d.current.down) return;
            const dx = e.clientX - d.current.x0, dy = e.clientY - d.current.y0;
            if (!d.current.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { d.current.moved = true; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch {} }
            if (d.current.moved) setDrag({ dx, dy, on: true });
          },
          onPointerUp: () => {
            if (!d.current.down) return; d.current.down = false;
            if (!d.current.moved) return;
            const w = card.current?.offsetWidth || 400;
            if (Math.abs(drag.dx) > Math.min(130, w / 3)) go(drag.dx > 0); else setDrag({ dx: 0, dy: 0, on: false });
          },
          onPointerCancel: () => { d.current.down = false; setDrag({ dx: 0, dy: 0, on: false }); },
        }} />
    </div>
  );
}

function JobCard({ j, depth, profile, refEl, style, handlers, onInfo }: {
  j: Listing; depth: number; profile: ReturnType<typeof useApp>["profile"]; refEl?: React.RefObject<HTMLElement | null>; style?: React.CSSProperties;
  handlers?: Partial<React.DOMAttributes<HTMLElement>>; onInfo?: () => void;
}) {
  const reasons = matchReasons(j, profile);
  const [tint, setTint] = useState<number | null>(null);
  const top = depth === 0;
  const name = j.company || j.title;
  return (
    <article ref={refEl} className={`jobcard d${depth}`} style={{ ["--h" as string]: tint ?? companyHue(name), ...style } as React.CSSProperties} aria-hidden={top ? undefined : true}
      aria-label={top ? `${j.title}${j.company ? " at " + j.company : ""}${j.salary ? ", " + j.salary : ""}` : undefined} {...(top ? handlers : {})}>
      <span className="stamp yes" aria-hidden="true">SAVE</span><span className="stamp no" aria-hidden="true">SKIP</span>
      <div className="jc-hero">
        <Banner scene={sceneFor(j)} />
        <div className="jc-tags">{j.type && <span>{j.type}</span>}{j.remote && <span>Remote</span>}{j.posted && <span>{postedAgo(j.posted).replace("Posted ", "")}</span>}</div>
      </div>
      <div className="jc-id">
        <CompanyLogo name={name} logo={j.logo} site={j.site} className="jc-logo" onTint={setTint} eager={depth < 2} />
        {top && onInfo && <button className="jc-info" onClick={onInfo} aria-label={`Details for ${j.title}`} title="Details (↑)"><Icon name="up" size={18} strokeWidth={2.6} /></button>}
      </div>
      <div className="jc-body">
        <p className="jc-co">{j.company || "Company not listed"}</p>
        <h2>{j.title}</h2>
        <p className="jc-meta"><span className={`jc-pay${j.salary ? "" : " none"}`}>{j.salary || "Pay not listed"}</span><span className="jc-where"><Icon name="pin" size={14} />{j.remote ? "Remote" : j.location || "Location not listed"}</span></p>
        {reasons.length > 0 && (
          <div className="jc-match">
            <p><Icon name="sliders" size={15} />Matches {reasons.length} of your preference{reasons.length === 1 ? "" : "s"}</p>
            <ul>{reasons.slice(0, 4).map((r) => <li key={r.label}>{r.label}<Icon name="check" size={13} strokeWidth={3} /></li>)}</ul>
          </div>
        )}
        <p className="jc-desc">{j.description || "No description was given. Open the details to see the full posting."}</p>
      </div>
    </article>
  );
}

function Details({ job: j, reasons, onClose, onSkip, onSave, busy }: { job: Listing; reasons: Reason[]; onClose: () => void; onSkip: () => void; onSave: () => void; busy: boolean }) {
  const url = safeUrl(j.applyUrl, true);
  const [tint, setTint] = useState<number | null>(null);
  const name = j.company || j.title;
  return (
    <Modal onClose={onClose} className="sheet" labelledBy="det-title">
      <div className="sheet-banner" style={{ ["--h" as string]: tint ?? companyHue(name) } as React.CSSProperties}>
        <Banner scene={sceneFor(j)} />
        <button className="iconbtn sheet-x" onClick={onClose} aria-label="Close details"><Icon name="x" /></button>
        <CompanyLogo name={name} logo={j.logo} site={j.site} className="sheet-logo" onTint={setTint} eager />
      </div>
      <div className="sheet-in has-banner">
        <div className="det-head2"><p>{j.company || "Company not listed"}</p><h2 id="det-title">{j.title}</h2></div>
        <div className="det-facts">
          <div><small>Pay</small><b>{j.salary || "Not listed"}</b></div>
          <div><small>Type</small><b>{j.type || "Not listed"}</b></div>
          <div><small>Where</small><b>{j.remote ? "Remote" : j.location || "Not listed"}</b></div>
        </div>
        {reasons.length > 0 && <div className="jc-match"><p><Icon name="sliders" size={15} />Why it&apos;s on your deck</p><ul>{reasons.map((r) => <li key={r.label}>{r.label}<Icon name="check" size={13} strokeWidth={3} /></li>)}</ul></div>}
        <p className="det-desc">{j.description || "No description was given."}</p>
        <p className="det-src">{[j.source === "usajobs" ? "From USAJOBS. JobGoblin is not a government site." : j.publisher ? `Found on ${j.publisher}` : "", postedAgo(j.posted)].filter(Boolean).join(" · ")}</p>
        <div className="det-acts">
          <button className="btn lg" onClick={onSkip} disabled={busy}><Icon name="x" />Skip</button>
          {url && <a className="btn lg" href={url} target="_blank" rel="noopener noreferrer">Full posting<Icon name="link" /></a>}
          <button className="btn lg primary" onClick={onSave} disabled={busy}><Icon name="heart" />Save</button>
        </div>
      </div>
    </Modal>
  );
}

function Matched({ job, reasons, jobId, paid, onClose }: { job: Listing; reasons: Reason[]; jobId: string; paid: boolean; onClose: () => void }) {
  const { api, toast, openDialog } = useApp();
  const [busy, setBusy] = useState(false);
  const [tint, setTint] = useState<number | null>(null);
  const ready = async () => {
    if (!paid) { onClose(); return openDialog("plans"); }
    setBusy(true);
    const r = await api("/api/doc", { mode: "apply", jobId });
    setBusy(false); onClose();
    toast(r.ok ? `Your application for ${job.company || job.title} is ready in Matches.` : r.data.error || "Couldn't get that application ready.");
  };
  return (
    <Modal onClose={onClose} className="matchdlg" labelledBy="match-title">
      <div className="match-in" style={{ ["--h" as string]: tint ?? companyHue(job.company || job.title) } as React.CSSProperties}>
        <div className="match-cards" aria-hidden="true">
          <span className="mc you"><Mark size={56} /></span>
          <span className="mc job"><Banner scene={sceneFor(job)} /><CompanyLogo name={job.company || job.title} logo={job.logo} site={job.site} className="mc-logo" onTint={setTint} eager /></span>
          <span className="mc-heart"><Icon name="heart" size={22} strokeWidth={2.6} /></span>
        </div>
        <h2 id="match-title">It&apos;s a match!</h2>
        <p><b>{job.title}</b>{job.company ? ` at ${job.company}` : ""} lines up with {reasons.length} things you told Gobby.</p>
        <ul className="match-why">{reasons.slice(0, 4).map((r) => <li key={r.label}>{r.label}</li>)}</ul>
        <div className="match-acts">
          <button className="btn lg primary" onClick={ready} disabled={busy}><Icon name="bolt" />{busy ? "Getting it ready…" : paid ? "Get my application ready" : "Get it ready with Plus"}</button>
          <Link className="btn lg" href="/app/matches" onClick={onClose}>See my matches</Link>
          <button className="btn quiet" onClick={onClose} autoFocus>Keep swiping</button>
        </div>
      </div>
    </Modal>
  );
}

const TIPS = [
  { gif: "save", title: "Swipe right to save", text: "Saved jobs go to Matches, where Gobby helps you apply.", alt: "A finger drags a Barista job card to the right. A Save stamp appears and the card flies away." },
  { gif: "skip", title: "Swipe left to skip", text: "Nobody sees what you skip.", alt: "A finger drags a job card to the left. A Skip stamp appears and the next job slides in." },
  { gif: "ready", title: "Tap the lightning to save and apply", text: "Gobby tailors your resume, cover letter and answers for that job.", alt: "A finger taps the lightning button and a message says the application is ready to review." },
  { gif: "undo", title: "Changed your mind?", text: "Undo brings the last card back.", alt: "A finger taps Skip, then taps Undo, and the skipped job comes back." },
];

function Tip({ onDone }: { onDone: () => void }) {
  const [at, setAt] = useState(0);
  const t = TIPS[at], last = at === TIPS.length - 1;
  return (
    <Modal onClose={onDone} className="tipdlg" labelledBy="tip-title">
      <div className="tip-in">
        <TutorialGif key={t.gif} name={t.gif} alt={t.alt} className="tip-gif" />
        <div className="tip-copy" aria-live="polite">
          <p className="tip-step">How Discover works, {at + 1} of {TIPS.length}</p>
          <h2 id="tip-title">{t.title}</h2>
          <p className="tip-text">{t.text}</p>
          {last && <p className="tip-keys">On a keyboard: ← skip, → save, ↑ details, Z undo.</p>}
        </div>
        <div className="tip-dots" aria-hidden="true">{TIPS.map((x, i) => <i key={x.gif} className={i === at ? "on" : undefined} />)}</div>
        <div className="tip-nav">
          {at > 0 ? <button type="button" className="btn quiet" onClick={() => setAt(at - 1)}>Back</button> : <button type="button" className="btn quiet" onClick={onDone}>Skip</button>}
          <button type="button" className="btn primary" onClick={() => (last ? onDone() : setAt(at + 1))} autoFocus>{last ? "Start swiping" : "Next"}</button>
        </div>
      </div>
    </Modal>
  );
}
