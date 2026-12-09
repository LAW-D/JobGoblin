"use client";
import Link from "next/link";
import { useEffect } from "react";
import "@/styles/site.css";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="notfound" id="main">
      <h1>Something went wrong.</h1>
      <p>Gobby tripped over something. Try again, and if it keeps happening, refresh the page.</p>
      <div className="hero-cta"><button className="btn primary" onClick={reset}>Try again</button><Link className="btn" href="/">Go to the home page</Link></div>
    </main>
  );
}
