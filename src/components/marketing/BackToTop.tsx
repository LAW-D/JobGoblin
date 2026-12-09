"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { scrollToTop } from "@/lib/scroll";

export function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > Math.min(600, window.innerHeight * 0.6));
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <button
      type="button"
      className={`to-top${show ? " show" : ""}`}
      onClick={() => { scrollToTop(); document.getElementById("main")?.focus({ preventScroll: true }); }}
      aria-hidden={!show}
      tabIndex={show ? 0 : -1}
      title="Back to top"
    >
      <Icon name="up" size={22} /><span className="vh">Back to top</span>
    </button>
  );
}
