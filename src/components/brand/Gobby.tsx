"use client";
import { useEffect, useId, useRef, useState } from "react";

const HEAD = "M24 12c7 0 12.6 4.6 13.7 10.8L41 30c-1.4 6.9-8.6 12-17 12S8.4 36.9 7 30l3.3-7.2C11.4 16.6 17 12 24 12Z";
const EAR_L = "M10.3 22.8 1 18.5 7 30 11.5 27Z";
const EAR_R = "M37.7 22.8 47 18.5 41 30 36.5 27Z";
const EYE_L = "M14.8 26.6l6.6 1.2-.4 2.8a3.1 3.1 0 0 1-6.2-1.1Z";
const EYE_R = "M33.2 26.6l-.1 2.9a3.1 3.1 0 0 1-6.2 1.1l-.4-2.8Z";

const LINES = [
  (n: string) => `Hi${n ? `, ${n}` : ""}! Ready to go job hunting?`,
  () => "Hehe, that tickles.",
  () => "Psst. Swipe right on jobs you like in Discover.",
  () => "Want to practice an interview? I'll play the manager.",
  () => "Gold is shiny. A first paycheck is shinier.",
  () => "Goblin tip: apply early, then follow up politely.",
  () => "I can make your resume sparkle. Just ask!",
];
const DIZZY = "Whoa, whoa! Okay, I'm awake!";

const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

type Props = {
  size?: number;
  className?: string;
  interactive?: boolean;
  busy?: boolean;
  name?: string;
  logo?: boolean;
};

export function Gobby({ size = 92, className, interactive, busy, name = "", logo }: Props) {
  const mask = `gb${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const hop = useRef<HTMLSpanElement>(null);
  const tilt = useRef<SVGGElement>(null);
  const look = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const earL = useRef<SVGPathElement>(null);
  const earR = useRef<SVGPathElement>(null);
  const [say, setSay] = useState<{ text: string; n: number } | null>(null);
  const clicks = useRef({ n: 0, at: 0, line: 0 });

  const blink = (twice = false, squint = false) => {
    const e = eyes.current; if (!e || calm()) return;
    const k = squint
      ? [{ transform: "scaleY(1)" }, { transform: "scaleY(.3)", offset: .2 }, { transform: "scaleY(.3)", offset: .8 }, { transform: "scaleY(1)" }]
      : [{ transform: "scaleY(1)" }, { transform: "scaleY(.08)", offset: .5 }, { transform: "scaleY(1)" }];
    e.animate(k, { duration: squint ? 700 : 150, iterations: twice ? 2 : 1, easing: "ease-in-out" });
  };
  const flick = (ear: SVGPathElement | null, deg: number) => {
    if (!ear || calm()) return;
    ear.animate([{ transform: "rotate(0)" }, { transform: `rotate(${deg}deg)`, offset: .35 }, { transform: `rotate(${-deg / 2}deg)`, offset: .7 }, { transform: "rotate(0)" }], { duration: 420, easing: "ease-out" });
  };

  useEffect(() => {
    if (calm()) return;
    let tb = 0, te = 0, t0 = 0;
    const [b0, b1, e0, e1] = logo ? [7000, 16000, 14000, 30000] : [2200, 5600, 5000, 11000];
    const nextBlink = () => { tb = window.setTimeout(() => { blink(Math.random() < .25); nextBlink(); }, rand(b0, b1)); };
    const nextEar = () => { te = window.setTimeout(() => { const r = Math.random() < .5; flick(r ? earR.current : earL.current, r ? -11 : 11); nextEar(); }, rand(e0, e1)); };
    if (logo) t0 = window.setTimeout(() => blink(true), 650);
    nextBlink(); nextEar();
    const link = logo ? hop.current?.closest("a") : null;
    const poke = () => { blink(); flick(earL.current, 12); flick(earR.current, -12); };
    link?.addEventListener("click", poke);
    return () => { clearTimeout(tb); clearTimeout(te); clearTimeout(t0); link?.removeEventListener("click", poke); };
  }, [logo]);

  useEffect(() => {
    if (!interactive || calm()) return;
    let raf = 0, idle = 0, at = { x: 0, y: 0 };
    const aim = (dx: number, dy: number) => {
      if (look.current) look.current.style.transform = `translate(${dx * 1.5}px, ${dy * 1}px)`;
      if (tilt.current) tilt.current.style.transform = `rotate(${dx * 4}deg)`;
    };
    const rest = () => { idle = window.setTimeout(() => aim(0, 0), 3500); };
    const follow = () => {
      raf = 0;
      const svg = hop.current; if (!svg) return;
      const r = svg.getBoundingClientRect();
      const x = at.x - (r.left + r.width / 2), y = at.y - (r.top + r.height * .58);
      const d = Math.hypot(x, y) || 1, pull = Math.min(1, d / 220);
      aim((x / d) * pull, (y / d) * pull);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      at = { x: e.clientX, y: e.clientY };
      clearTimeout(idle); rest();
      if (!raf) raf = requestAnimationFrame(follow);
    };
    const leave = (e: PointerEvent) => { if (!e.relatedTarget) aim(0, 0); };
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.(".composer")) return;
      aim(0, 1); clearTimeout(idle); rest();
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerout", leave);
    document.addEventListener("keydown", typing);
    return () => {
      window.removeEventListener("pointermove", move); document.removeEventListener("pointerout", leave); document.removeEventListener("keydown", typing);
      cancelAnimationFrame(raf); clearTimeout(idle);
    };
  }, [interactive]);

  useEffect(() => {
    if (!say) return;
    const t = window.setTimeout(() => setSay(null), 3600);
    return () => clearTimeout(t);
  }, [say]);

  function poke() {
    const c = clicks.current, now = Date.now();
    c.n = now - c.at < 600 ? c.n + 1 : 1; c.at = now;
    const dizzy = c.n >= 5;
    if (dizzy) c.n = 0;
    const text = dizzy ? DIZZY : LINES[c.line++ % LINES.length](name);
    setSay((s) => ({ text, n: (s?.n || 0) + 1 }));
    const el = hop.current; if (!el || calm()) return;
    el.getAnimations().forEach((a) => a.cancel());
    if (dizzy) {
      el.animate([{ transform: "translateY(0) rotate(0)" }, { transform: "translateY(-22%) rotate(180deg)", offset: .45 }, { transform: "translateY(0) rotate(360deg)" }], { duration: 750, easing: "cubic-bezier(.3,.7,.4,1)" });
    } else {
      el.animate([
        { transform: "translateY(0) scale(1,1)" },
        { transform: "translateY(4%) scale(1.12,.86)", offset: .15 },
        { transform: "translateY(-20%) scale(.93,1.08)", offset: .45 },
        { transform: "translateY(0) scale(1.08,.9)", offset: .75 },
        { transform: "translateY(0) scale(1,1)" },
      ], { duration: 620, easing: "ease-out" });
    }
    flick(earL.current, 12); flick(earR.current, -12);
    blink(false, true);
  }

  const art = (
    <span ref={hop} className="gb-hop" style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" width={size} height={size} fill="currentColor" overflow="visible" aria-hidden="true" focusable="false">
        <defs>
          <mask id={mask} maskUnits="userSpaceOnUse" x="-8" y="-8" width="64" height="64">
            <rect x="-8" y="-8" width="64" height="64" fill="#fff" />
            <g ref={look} className="gb-look"><g ref={eyes} className={`gb-eyes${busy ? " think" : ""}`}><path d={EYE_L} fill="#000" /><path d={EYE_R} fill="#000" /></g></g>
          </mask>
        </defs>
        <g ref={tilt} className="gb-tilt">
          <g className={logo ? undefined : `gb-breathe${busy ? " busy" : ""}`} mask={`url(#${mask})`}>
            <path ref={earL} className="gb-ear l" d={EAR_L} />
            <path ref={earR} className="gb-ear r" d={EAR_R} />
            <path d={HEAD} />
          </g>
        </g>
      </svg>
    </span>
  );

  if (!interactive) return <span className={`gobby${className ? " " + className : ""}`} aria-hidden="true">{art}</span>;
  return (
    <div className={`gobby talk${className ? " " + className : ""}`}>
      <div className="gb-say" role="status">{say && <p key={say.n} className="gb-bubble">{say.text}</p>}</div>
      <button type="button" className="gb-btn" onClick={poke} aria-label="Gobby. Say hi">{art}</button>
    </div>
  );
}
