"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Mark } from "@/components/brand/Logo";
import { Banner } from "@/components/jobs/Banner";
import { Icon } from "@/components/ui/Icon";
import type { Scene } from "@/lib/company";
import { useReducedMotion } from "@/lib/hooks";

interface Sample { title: string; company: string; place: string; pay: string; type: string; hue: number; scene: Scene; logo: React.ReactNode; why: string[]; blurb: string }
const SAMPLES: Sample[] = [
  { title: "Barista", company: "Blue Door Coffee", place: "Austin, TX", pay: "$14 to $16 an hour", type: "Part-time", hue: 214, scene: "cafe", why: ["Part-time", "Food and restaurants", "Near you"], blurb: "Make drinks, keep the café welcoming and learn latte art. Weekend shifts. No experience needed.",
    logo: <svg viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#e8f0fe" /><path d="M13 33V17a7 7 0 0 1 14 0v16z" fill="#1e40af" /><circle cx="23.5" cy="25" r="1.4" fill="#fbbf24" /></svg> },
  { title: "Camp counselor", company: "City Parks & Rec", place: "Austin, TX", pay: "$15 an hour", type: "Summer", hue: 140, scene: "outdoors", why: ["Summer job", "Kids and teaching"], blurb: "Lead games and crafts for kids ages 6 to 12. CPR training provided. Must be 16 or older.",
    logo: <svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#166534" /><path d="M20 7l-8 13h4l-6 10h20l-6-10h4z" fill="#bbf7d0" /><rect x="18.5" y="30" width="3" height="4" fill="#bbf7d0" /></svg> },
  { title: "IT help desk intern", company: "Lakeside Clinic", place: "Remote", pay: "$17 an hour", type: "Internship", hue: 350, scene: "tech", why: ["Internship", "Tech and computers", "IT support"], blurb: "Help staff reset passwords, set up laptops and fix printers. A great first step toward tech.",
    logo: <svg viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#fff" /><path d="M20 32 8.5 20.5a6.5 6.5 0 0 1 11.5-6 6.5 6.5 0 0 1 11.5 6z" fill="#e11d48" /><path d="M11 21h4l2-4 3 7 2-3h7" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinejoin="round" /></svg> },
  { title: "Library page", company: "Public Library", place: "Austin, TX", pay: "$15 an hour", type: "Part-time", hue: 216, scene: "school", why: ["Part-time", "Near you"], blurb: "Shelve books and help visitors find what they need. Quiet, organized work, 10 to 15 hours a week.",
    logo: <svg viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#1d4f91" /><path d="M20 13 9 11v17l11 2z" fill="#fff" /><path d="M20 13l11-2v17l-11 2z" fill="#dfe9f7" /></svg> },
];

export function SwipeDemo() {
  const [deck, setDeck] = useState(SAMPLES);
  const [saved, setSaved] = useState<Sample[]>([]);
  const [last, setLast] = useState<{ job: Sample; liked: boolean } | null>(null);
  const [match, setMatch] = useState<{ job: Sample; ready: boolean } | null>(null);
  const [info, setInfo] = useState(false);
  const [drag, setDrag] = useState({ dx: 0, on: false });
  const [fly, setFly] = useState<null | boolean>(null);
  const d = useRef({ x0: 0, down: false, moved: false });
  const still = useReducedMotion();
  const top = deck[0];

  const decide = (liked: boolean, ready = false) => {
    if (!top || fly !== null) return;
    setInfo(false);
    const done = () => {
      setFly(null); setDrag({ dx: 0, on: false });
      setDeck((s) => s.slice(1)); setLast({ job: top, liked });
      if (liked) { setSaved((s) => [...s, top]); if (ready || top.why.length >= 3) setMatch({ job: top, ready }); }
    };
    if (still) return done();
    setFly(liked); setTimeout(done, 220);
  };
  const undo = () => {
    if (!last) return;
    setDeck((s) => [last.job, ...s]);
    if (last.liked) setSaved((s) => s.filter((x) => x !== last.job));
    setLast(null); setMatch(null);
  };
  const k = Math.min(1, Math.abs(drag.dx) / 100);
  const topStyle = {
    ...(fly !== null ? { transition: "transform .22s ease-in, opacity .22s", transform: `translateX(${fly ? 140 : -140}%) rotate(${fly ? 16 : -16}deg)`, opacity: 0 }
      : drag.on ? { transition: "none", transform: `translateX(${drag.dx}px) rotate(${drag.dx / 18}deg)` } : {}),
    ["--yes" as string]: fly === true ? 1 : drag.dx > 0 ? k : 0, ["--no" as string]: fly === false ? 1 : drag.dx < 0 ? k : 0,
  } as React.CSSProperties;

  return (
    <div className="phone" id="try">
      <div className="phone-screen" role="group" aria-roledescription="demo" aria-label="Try it: swipe through sample jobs" tabIndex={0}
        onKeyDown={(e) => {
          if (match) return;
          if (info && e.key === "Escape") { e.preventDefault(); setInfo(false); return; }
          const m: Record<string, () => void> = { ArrowLeft: () => decide(false), ArrowRight: () => decide(true), ArrowUp: () => setInfo(true), z: undo };
          if (m[e.key]) { e.preventDefault(); m[e.key](); }
        }}>
        <div className="sd-top"><span className="sd-place"><Icon name="pin" size={14} />Austin, TX</span><span className="sd-saved" aria-live="polite"><Icon name="heart" size={14} strokeWidth={2.4} />{saved.length} saved</span></div>
        <div className="sd-deck">
          {top ? deck.slice(0, 3).reverse().map((j) => {
            const i = deck.indexOf(j);
            return (
              <article key={j.title} className={`sd-card d${i}`} style={{ ["--h" as string]: j.hue, ...(i === 0 ? topStyle : {}) } as React.CSSProperties} aria-hidden={i ? true : undefined}
                {...(i === 0 ? {
                  onPointerDown: (e: React.PointerEvent) => { if ((e.target as Element).closest("button")) return; d.current = { x0: e.clientX, down: true, moved: false }; },
                  onPointerMove: (e: React.PointerEvent) => {
                    if (!d.current.down) return; const dx = e.clientX - d.current.x0;
                    if (!d.current.moved && Math.abs(dx) > 8) { d.current.moved = true; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch {} }
                    if (d.current.moved) setDrag({ dx, on: true });
                  },
                  onPointerUp: () => { if (!d.current.down) return; d.current.down = false; if (!d.current.moved) return; if (Math.abs(drag.dx) > 90) decide(drag.dx > 0); else setDrag({ dx: 0, on: false }); },
                  onPointerCancel: () => { d.current.down = false; setDrag({ dx: 0, on: false }); },
                } : {})}>
                <span className="stamp yes" aria-hidden="true">SAVE</span><span className="stamp no" aria-hidden="true">SKIP</span>
                <div className="sd-hero"><Banner scene={j.scene} /><span className="sd-tag">{j.type}</span></div>
                <span className="sd-logo" aria-hidden="true">{j.logo}</span>
                <div className="sd-body">
                  <p className="sd-co">{j.company}</p>
                  <p className="sd-title">{j.title}</p>
                  <p className="sd-pay">{j.pay}<span><Icon name="pin" size={12} />{j.place}</span></p>
                  <p className="sd-why"><Icon name="sliders" size={13} />Matches {j.why.length} of your preferences</p>
                  <ul>{j.why.map((w) => <li key={w}>{w}<Icon name="check" size={12} strokeWidth={3} /></li>)}</ul>
                  <p className="sd-blurb">{j.blurb}</p>
                </div>
              </article>
            );
          }) : (
            <div className="sd-done">
              <Mark size={44} />
              <p className="sd-title">That&apos;s the sample deck</p>
              <p>You saved {saved.length} job{saved.length === 1 ? "" : "s"}. Make an account to swipe real jobs near you.</p>
              <Link className="btn primary" href="/login?mode=signup">See real jobs</Link>
              <button type="button" className="btn quiet" onClick={() => { setDeck(SAMPLES); setSaved([]); setLast(null); }}>Start over</button>
            </div>
          )}
          {top && info && (
            <div className="sd-info" role="dialog" aria-label={`${top.title} details`}>
              <div className="sd-info-head" style={{ ["--h" as string]: top.hue } as React.CSSProperties}><Banner scene={top.scene} /><span className="sd-logo">{top.logo}</span>
                <button type="button" className="sd-x" onClick={() => setInfo(false)} aria-label="Close details" autoFocus><Icon name="x" size={16} /></button></div>
              <div className="sd-info-body">
                <p className="sd-co">{top.company} · {top.place}</p>
                <p className="sd-title">{top.title}</p>
                <p className="sd-pay">{top.pay}<span>{top.type}</span></p>
                <p className="sd-blurb full">{top.blurb}</p>
                <p className="sd-why"><Icon name="sliders" size={13} />Why it&apos;s on your deck</p>
                <ul>{top.why.map((w) => <li key={w}>{w}<Icon name="check" size={12} strokeWidth={3} /></li>)}</ul>
              </div>
            </div>
          )}
          {top && !match && <div className="sd-acts">
            <button type="button" className="act undo" onClick={undo} disabled={!last} aria-label="Undo" title="Undo"><Icon name="undo" size={16} /></button>
            <button type="button" className="act skip" onClick={() => decide(false)} aria-label={`Skip ${top.title}`} title="Skip"><Icon name="x" size={22} strokeWidth={2.8} /></button>
            <button type="button" className="act ready" onClick={() => decide(true, true)} aria-label={`Save ${top.title} and get the application ready`} title="Save and get it ready"><Icon name="bolt" size={16} /></button>
            <button type="button" className="act save" onClick={() => decide(true)} aria-label={`Save ${top.title}`} title="Save"><Icon name="heart" size={22} strokeWidth={2.6} /></button>
            <button type="button" className="act info" onClick={() => setInfo(!info)} aria-label={info ? "Hide details" : `Details for ${top.title}`} aria-expanded={info} title="Details"><Icon name="up" size={16} strokeWidth={2.6} /></button>
          </div>}
          {match && (
            <div className="sd-match" role="status" style={{ ["--h" as string]: match.job.hue } as React.CSSProperties}>
              <span className="sd-mh"><Icon name={match.ready ? "bolt" : "heart"} size={22} strokeWidth={2.6} /></span>
              <b>{match.ready ? "Saved and on it!" : "It's a match!"}</b>
              <span>{match.ready ? `In the app, Gobby now tailors your resume and a cover letter for ${match.job.company}, ready for you to check and send.`
                : `${match.job.title} lines up with ${match.job.why.length} things you picked. Gobby can get the application ready.`}</span>
              <button type="button" className="btn sm" onClick={() => setMatch(null)} autoFocus>Keep swiping</button>
            </div>
          )}
        </div>
        <div className="sd-tabs" aria-hidden="true"><span className="on"><Icon name="cards" size={18} /></span><span><Icon name="dash" size={18} /></span><span><Icon name="heart" size={18} /></span><span><Mark size={18} /></span><span><Icon name="user" size={18} /></span></div>
      </div>
    </div>
  );
}
