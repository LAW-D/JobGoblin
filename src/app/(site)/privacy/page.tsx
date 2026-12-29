import Link from "next/link";

export const metadata = { title: "Privacy", description: "What JobGoblin collects, why, and how students control it." };

export default function Privacy() {
  return (
    <>
      <header className="page-head"><div className="wrap narrow">
        <p className="eyebrow">Privacy</p>
        <h1>Your information, in plain words</h1>
        <p className="lead">JobGoblin collects only what it needs to help with your job search, and you can see, download or delete all of it.</p>
      </div></header>
      <div className="wrap narrow prose">
        <h2>What we keep</h2>
        <ul>
          <li><b>Your account:</b> email address and password (stored securely by Supabase Auth; we never see your password).</li>
          <li><b>What you tell Gobby at setup:</b> what you&apos;re looking for, interests, careers, goals, skills and the city you want to work in.</li>
          <li><b>Your work:</b> saved jobs, resumes, cover letters and their versions, applications and chats.</li>
          <li><b>Gobby&apos;s notes:</b> up to 12 short lines about your goals, which you can read and erase from your account menu.</li>
          <li><b>Your plan:</b> which plan you&apos;re on and, if you pay for one, Stripe&apos;s ID numbers for your subscription.</li>
          <li><b>Usage counts:</b> how many AI requests you made and when, to apply plan limits fairly.</li>
        </ul>
        <h2>What we never do</h2>
        <ul>
          <li>Sell your data or show you ads.</li>
          <li>Send anything to an employer without you pressing submit yourself.</li>
          <li>Ask for passwords, Social Security numbers or bank details in chat.</li>
        </ul>
        <h2>Who processes it</h2>
        <p>Supabase stores your data. Anthropic&apos;s Claude reads the messages and files you send to Gobby in order to answer, under Anthropic&apos;s commercial terms, which by default don&apos;t use it to train models. Stripe handles payments, so JobGoblin never sees card numbers.</p>
        <h2>Your choices</h2>
        <p>From the account menu you can download all your data, erase Gobby&apos;s notes, log out of every device, or delete your account and everything in it. If you pay for a plan, cancel it first; you can delete your account once the month you paid for ends. Stripe keeps its own records of payments. See <Link href="/security">Security</Link> for how this is protected.</p>
      </div>
    </>
  );
}
