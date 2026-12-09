import Link from "next/link";
import { Cite } from "@/components/marketing/Cite";

export const metadata = { title: "About", description: "JobGoblin's mission, who it serves, how it works and how it makes money." };

export default function About() {
  return (
    <>
      <header className="page-head"><div className="wrap narrow">
        <p className="eyebrow">About JobGoblin</p>
        <h1>Every student deserves a career coach.</h1>
        <p className="lead">Most students look for their first job alone, with a blank document and a dozen open tabs. JobGoblin gives them a coach, a toolkit and one organized place for the whole search.</p>
      </div></header>
      <div className="wrap narrow prose">
        <h2>Our mission</h2>
        <p>Help high school and college students land their first jobs and internships with confidence, by putting a patient, always-available career coach and the right tools in one place, free to start.</p>

        <h2>The problem</h2>
        <p>Young people looking for work face a tough market. In July 2026, 9.1% of 16- to 24-year-olds in the labor force were unemployed. <Cite id="bls-2026" /> Recruiters give a resume only a few seconds on the first screen, <Cite id="ladders-2018" /> and a first resume is exactly the document students have the least practice writing. Experience matters too: among 2026 graduates who had a paid internship and applied for jobs, 55% received an offer. <Cite id="nace-2026-paid" /></p>
        <p>School counselors help, but they serve hundreds of students each, and most job-search work happens at night and on weekends.</p>

        <h2>Who we serve</h2>
        <ul>
          <li><b>High school students</b> looking for part-time, summer and first jobs.</li>
          <li><b>College students</b> looking for internships and entry-level roles.</li>
          <li><b>Recent graduates</b> starting a full-time search.</li>
        </ul>

        <h2>What students get</h2>
        <ul>
          <li><b>Discover</b>: real jobs near them, one card at a time. Each card shows the pay and which of their preferences it matches. Swipe right to save, left to skip.</li>
          <li><b>Dashboard</b>: everything in one place: the one thing to do next, where each job stands and what&apos;s coming up.</li>
          <li><b>Matches</b>: every saved job, moving from Saved to Applied to Interview to Offer, with the next step for each.</li>
          <li><b>Gobby, an AI career coach</b> for questions about jobs, resumes, interviews and the workplace, with three levels of thinking.</li>
          <li><b>A resume and cover letter builder</b> with live preview, version history, and PDF and Word downloads.</li>
          <li><b>Prepared applications</b> (Plus and Pro): a tailored resume, a cover letter and answers to the form&apos;s likely questions. The student always reviews and submits.</li>
        </ul>

        <h2>How JobGoblin makes money</h2>
        <p>JobGoblin is free to start. Students who apply to many jobs can subscribe to <b>Plus</b> or <b>Pro</b> for unlimited everyday messages and applications that Gobby prepares for them. See <Link href="/#pricing">pricing</Link>. Payments run through Stripe, and students can cancel any time.</p>

        <h2>Our principles</h2>
        <ul>
          <li><b>Truthful.</b> Gobby never invents experience, dates or skills on a resume.</li>
          <li><b>Student in control.</b> Nothing is ever sent to an employer without the student pressing submit.</li>
          <li><b>Safe.</b> Gobby warns about job scams, <Cite id="ftc-jobs" /> keeps its language clean, and never asks for passwords or Social Security numbers.</li>
          <li><b>Private.</b> Each student&apos;s data is visible only to them, and they can download or delete it any time. Read <Link href="/security">how JobGoblin is secured</Link>.</li>
          <li><b>Accessible.</b> Built to WCAG 2.2 AA: keyboard navigation, visible focus, readable contrast, screen-reader labels and reduced-motion support. <Cite id="wcag" /></li>
        </ul>

        <h2>Technology</h2>
        <ul className="arch">
          <li><b>Next.js and React</b><span>Server-rendered pages, typed with TypeScript, deployed on Vercel.</span></li>
          <li><b>Supabase</b><span>Accounts, a Postgres database with row-level security, and edge functions.</span></li>
          <li><b>Claude by Anthropic</b><span>The AI behind Gobby, called only from JobGoblin&apos;s server.</span></li>
        </ul>
        <p>Full credits, including open-source libraries and fonts, are on the <Link href="/sources">sources and credits page</Link>.</p>
      </div>
    </>
  );
}
