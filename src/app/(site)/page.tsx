import Link from "next/link";
import { Mark } from "@/components/brand/Logo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Cite } from "@/components/marketing/Cite";
import { Shot } from "@/components/marketing/Shot";
import { SwipeDemo } from "@/components/marketing/SwipeDemo";
import { LIMITS, PLAN_FEATURES, publicConfig } from "@/lib/plans";

export const metadata = { title: { absolute: "JobGoblin: swipe right on your first job" } };

const STEPS: [IconName, string, string][] = [
  ["cards", "Swipe", "Real part-time jobs, internships and summer work near you, one card at a time. Every card shows the pay and why it fits you."],
  ["heart", "Match", "Swipe right to save. Saved jobs move from Saved to Applied to Interview to Offer, with reminders for every deadline."],
  ["bolt", "Apply with Gobby", "Your AI coach tailors your resume, writes the cover letter and drafts the form answers. You review it and hit send."],
];

const FAQ: [string, string][] = [
  ["Where do the jobs come from?", "Real listings near you from Google for Jobs and USAJOBS, refreshed daily. You can also add a job you found anywhere else."],
  ["Is JobGoblin free?", `Yes. Every day you get ${LIMITS.free.cards} job cards and ${LIMITS.free.messages} messages with Gobby, and tracking matches and the resume builder are always free. Plus and Pro add more cards, unlimited everyday messages and applications Gobby gets ready for you.`],
  ["Does Gobby apply for me?", "No. Gobby gets each application ready, but you always review it and submit it yourself. Gobby never invents jobs, dates or skills on your resume."],
  ["Who can see my information?", "Only you. Row-level security keeps every account's jobs, files and chats private, and you can download or delete everything."],
  ["Can I cancel or get a refund?", "Yes. Cancel any time from Profile, then Manage plan. You keep your plan until the month you paid for ends, and you won't be charged again. If something went wrong with a payment, write to the email on your invoice (you'll find it in Manage plan) within 14 days and we'll refund it. Under 18? Check with a parent or guardian before you subscribe."],
];

export default function Home() {
  const P = publicConfig().plans;
  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">For high school and college students</p>
            <h1>Swipe right on your <em>first job.</em></h1>
            <p className="lead">JobGoblin shows real jobs near you, one card at a time. Save the ones you like, and Gobby, your AI career coach, gets each application ready.</p>
            <div className="hero-cta">
              <Link className="btn primary lg" href="/login?mode=signup">Start swiping free<Icon name="arrow" /></Link>
              <Link className="btn lg" href="#how">How it works</Link>
            </div>
            <p className="hero-fine"><Icon name="lock" size={15} />Free to start. No card needed. Only you can see your data.</p>
          </div>
          <div className="hero-demo">
            <SwipeDemo />
            <p className="demo-hint" aria-hidden="true"><Icon name="back" size={14} />Try it: drag a card<Icon name="arrow" size={14} /></p>
          </div>
        </div>
      </section>

      <section className="stats" aria-labelledby="why">
        <div className="wrap">
          <h2 id="why" className="vh">Why students need help</h2>
          <ul className="stat-row">
            <li><b>9.1%</b><span>of young people ages 16 to 24 who wanted a job in July 2026 couldn&apos;t find one. <Cite id="bls-2026" /></span></li>
            <li><b>7.4 sec</b><span>is how long recruiters spent on a resume&apos;s first screen in an eye-tracking study. <Cite id="ladders-2018" /></span></li>
            <li><b>55%</b><span>of 2026 graduates who had a paid internship and applied for jobs got an offer. <Cite id="nace-2026-paid" /></span></li>
          </ul>
        </div>
      </section>

      <section className="section" id="how" aria-labelledby="how-h">
        <div className="wrap">
          <p className="eyebrow">How it works</p>
          <h2 id="how-h" className="sec-title">Swipe. Match. Apply.</h2>
          <ol className="steps3">{STEPS.map(([ic, t, d], i) => <li key={t}><span className={`step-ico s${i}`}><Icon name={ic} size={26} strokeWidth={2.2} /></span><h3><span>{i + 1}</span>{t}</h3><p>{d}</p></li>)}</ol>
        </div>
      </section>

      <section className="section alt inside" aria-labelledby="inside-h">
        <div className="wrap">
          <p className="eyebrow">A look inside</p>
          <h2 id="inside-h" className="sec-title">Everything after the swipe, in one place.</h2>
          <p className="sec-lead">Screens from the real app, shown with a sample account.</p>
          <Shot name="dashboard" className="wide" sizes="(max-width: 1160px) calc(100vw - 48px), 1112px"
            alt="The JobGoblin dashboard: an application ready to review, counts of saved and applied jobs, upcoming interviews and deadlines, and the student's resume." />
          <div className="tour">
            <div className="tour-row">
              <div className="tour-copy">
                <h3>A resume that&apos;s ready in minutes</h3>
                <p>Fill in the blanks, or tell Gobby what you did and it writes the bullets. The preview updates as you type, and it downloads as a PDF or Word file.</p>
              </div>
              <Shot name="resume" sizes="(max-width: 860px) calc(100vw - 48px), 640px" alt="The resume builder, with contact and experience fields on the left and a live preview of the finished resume on the right." />
            </div>
            <div className="tour-row flip">
              <div className="tour-copy">
                <h3>A coach that&apos;s up when you are</h3>
                <p>Practice interview questions one at a time, ask what to wear, or figure out how to ask for a reference. Gobby sticks to jobs and careers and remembers your goals.</p>
              </div>
              <Shot name="chat" sizes="(max-width: 860px) calc(100vw - 48px), 640px" alt="A chat with Gobby practicing a barista interview, asking one question at a time." />
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="pricing" aria-labelledby="price-h">
        <div className="wrap">
          <p className="eyebrow">Pricing</p>
          <h2 id="price-h" className="sec-title">Start free. Pay only when you want more.</h2>
          <p className="sec-lead">Job listings and Gobby cost money to run, so free accounts get a daily amount of each. Tracking matches and building your resume are always free.</p>
          <ul className="price-grid">
            <li><h3>Free</h3><p className="price">$0</p><ul>{PLAN_FEATURES.free.map((f) => <li key={f}>{f}</li>)}</ul><Link className="btn" href="/login?mode=signup">Start free</Link></li>
            <li><h3>Plus</h3><p className="price">{P.plus.price}<span>/month</span></p><ul>{PLAN_FEATURES.plus.map((f) => <li key={f}>{f}</li>)}</ul><Link className="btn" href="/login?mode=signup&next=/app/profile">Get Plus</Link></li>
            <li className="best"><span className="tag-best">Most help</span><h3>Pro</h3><p className="price">{P.pro.price}<span>/month</span></p><ul>{PLAN_FEATURES.pro.map((f) => <li key={f}>{f}</li>)}</ul><Link className="btn primary" href="/login?mode=signup&next=/app/profile">Get Pro</Link></li>
          </ul>
          <p className="fine">New job cards and messages arrive 24 hours after your first one of the day. Job cards depend on what&apos;s open near you. &ldquo;Unlimited&rdquo; means fair use (up to 1,000 messages a day and 300 cards an hour). Payments are handled by Stripe; JobGoblin never sees card numbers.</p>
        </div>
      </section>

      <section className="section alt" aria-labelledby="faq-h">
        <div className="wrap narrow">
          <h2 id="faq-h" className="sec-title">Questions students ask</h2>
          <div className="faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div>
      </section>

      <section className="cta-band">
        <div className="wrap cta-row">
          <Mark size={56} />
          <div><h2>Your next job is a swipe away.</h2><p>Make a free account in about 30 seconds.</p></div>
          <Link className="btn primary lg" href="/login?mode=signup">Start swiping</Link>
        </div>
      </section>
    </>
  );
}
