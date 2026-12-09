import { Cite } from "@/components/marketing/Cite";

export const metadata = { title: "Security", description: "How JobGoblin protects students' accounts and data." };

const ROWS: [string, string, string][] = [
  ["Broken access control", "Row-level security on every table: the database itself only returns a student's own rows. Paid plans and usage limits can only be changed by the server.", "supabase/*.sql"],
  ["Injection and cross-site scripting", "React escapes all text, and AI replies are rendered as plain text plus bullets and bold, never as HTML. A per-request nonce Content-Security-Policy blocks any script JobGoblin didn't ship.", "src/proxy.ts, src/lib/markdown.ts"],
  ["Cross-site request forgery", "Every request that changes data must come from JobGoblin's own pages (Origin check), and cookies are same-site.", "src/lib/server/http.ts"],
  ["Identification and authentication", "Supabase Auth with email confirmation. The server checks each login with Supabase rather than trusting the cookie. Owner tools need a fresh code from an authenticator app.", "src/lib/server/student.ts, supabase/trial-2fa.sql"],
  ["Cryptographic failures and secrets", "The AI key, Stripe keys and database secret key live only on the server. Error messages are scrubbed so a key can never leak into a response.", "src/lib/server/http.ts"],
  ["Abuse and cost attacks", "Every AI request is counted and checked against the student's plan in one locked database step, so limits can't be skipped by sending many requests at once.", "supabase/usage-credit.sql"],
  ["Prompt injection", "The conversation history comes from the database, not the browser. Job postings, files and resumes are passed to the AI as material, never as instructions.", "src/app/api/chat/route.ts"],
  ["Payments", "Stripe webhooks are verified with signatures and a 5-minute replay window. The plan comes from the payment link that was actually paid.", "supabase/functions/stripe-webhook"],
];

export default function Security() {
  return (
    <>
      <header className="page-head"><div className="wrap narrow">
        <p className="eyebrow">Security</p>
        <h1>How JobGoblin keeps students safe</h1>
        <p className="lead">JobGoblin is built for students, many of them under 18, so security and privacy are part of the design, not an add-on. This page maps each defense to the risks in the OWASP Top 10. <Cite id="owasp" /></p>
      </div></header>
      <div className="wrap prose">
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Risk</th><th scope="col">What JobGoblin does</th><th scope="col">Where in the code</th></tr></thead>
          <tbody>{ROWS.map(([r, d, w]) => <tr key={r}><th scope="row">{r}</th><td>{d}</td><td><code>{w}</code></td></tr>)}</tbody>
        </table></div>
        <h2>Your controls</h2>
        <ul>
          <li><b>Download my data</b> gives you every job, document, chat and note as one file.</li>
          <li><b>Delete my account</b> removes your account and everything in it, after you confirm your password.</li>
          <li><b>Log out everywhere</b> ends your sessions on every device at once.</li>
          <li><b>What Gobby remembers</b> shows the notes Gobby keeps, and lets you erase them.</li>
        </ul>
        <h2>Found a problem?</h2>
        <p>Please report security issues privately to the site owner rather than posting them publicly. We will fix confirmed issues quickly and credit you if you like.</p>
      </div>
    </>
  );
}
