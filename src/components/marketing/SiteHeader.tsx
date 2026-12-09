"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Wordmark } from "@/components/brand/Logo";
import { scrollToTop } from "@/lib/scroll";

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [tucked, setTucked] = useState(false);
  const head = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    const short = matchMedia("(max-height: 520px)");
    let last = scrollY, frame = 0;
    const read = () => {
      frame = 0;
      const y = scrollY;
      if (!short.matches || y < 80 || head.current?.querySelector(":focus-visible")) { setTucked(false); last = y; return; }
      if (Math.abs(y - last) < 8) return;
      setTucked(y > last);
      last = y;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(read); };
    addEventListener("scroll", onScroll, { passive: true });
    short.addEventListener("change", read);
    return () => { removeEventListener("scroll", onScroll); short.removeEventListener("change", read); cancelAnimationFrame(frame); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const away = (e: PointerEvent) => { if (!(e.target as Element)?.closest?.(".site-head")) setOpen(false); };
    document.addEventListener("keydown", esc);
    document.addEventListener("pointerdown", away);
    return () => { document.removeEventListener("keydown", esc); document.removeEventListener("pointerdown", away); };
  }, [open]);
  return (
    <header ref={head} className={`site-head${tucked && !open ? " tucked" : ""}`} onFocus={(e) => { if (e.target.matches(":focus-visible")) setTucked(false); }}>
      <div className="wrap head-row">
        <Link href="/" className="brandlink" aria-label="JobGoblin home" onClick={(e) => { if (path === "/") { e.preventDefault(); setOpen(false); scrollToTop(); } }}><Wordmark size={30} live /></Link>
        <nav className={`site-nav${open ? " open" : ""}`} id="site-nav" aria-label="Main">
          <ul>
            {NAV.map((n, i) => (
              <li key={n.href} style={{ ["--i" as string]: i } as React.CSSProperties}><Link href={n.href} aria-current={path === n.href ? "page" : undefined} onClick={() => setOpen(false)}>{n.label}</Link></li>
            ))}
          </ul>
          <div className="nav-cta" style={{ ["--i" as string]: NAV.length } as React.CSSProperties}>
            <Link className="btn" href="/login">Log in</Link>
            <Link className="btn primary" href="/login?mode=signup">Start free</Link>
          </div>
        </nav>
        <button className="iconbtn nav-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen(!open)}>
          <span className="burger" aria-hidden="true"><i /><i /><i /></span><span className="vh">{open ? "Close menu" : "Open menu"}</span>
        </button>
      </div>
    </header>
  );
}
