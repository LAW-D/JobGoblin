import Link from "next/link";
import { Mark } from "@/components/brand/Logo";
import "@/styles/site.css";

export default function NotFound() {
  return (
    <main className="notfound" id="main">
      <Mark size={88} className="nf-mark" />
      <h1>This page wandered off.</h1>
      <p>The link may be old, or the page may have moved.</p>
      <div className="hero-cta"><Link className="btn primary" href="/">Go to the home page</Link><Link className="btn" href="/app">Open JobGoblin</Link></div>
    </main>
  );
}
