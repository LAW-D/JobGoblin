import Link from "next/link";
import { Mark, Wordmark } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { LoginForm } from "@/components/auth/LoginForm";
import { accountsEnabled } from "@/lib/supabase/env";
import { signInProviders } from "@/lib/supabase/providers";
import { safeNext } from "@/lib/auth";
import "@/styles/login.css";

export const metadata = { title: "Log in or sign up", description: "Make a free JobGoblin account or log in." };

type Mode = "signup" | "login" | "reset" | "newpw" | "expired";
const MODES: Mode[] = ["signup", "login", "reset", "newpw", "expired"];

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const m = typeof q.mode === "string" && MODES.includes(q.mode as Mode) ? (q.mode as Mode) : q.error_code || q.error ? "expired" : "login";
  const next = safeNext(typeof q.next === "string" ? q.next : null);
  const providers = await signInProviders();
  const notice = q.notice === "provider" ? "That sign-in didn't finish. Try again, or use your email instead." : undefined;
  return (
    <div className="auth">
      <a className="skip-link" href="#auth-main">Skip to the form</a>
      <aside className="auth-side" aria-label="About JobGoblin">
        <Link href="/" className="auth-home" aria-label="JobGoblin home"><Wordmark size={30} /></Link>
        <div className="auth-pitch">
          <Mark size={84} className="auth-mark" />
          <h1>Swipe right on your first job.</h1>
          <p>Make a free account to see real jobs near you, save the ones you like, and get help from Gobby, your AI career coach.</p>
          <ul>
            <li><Icon name="check" />Real part-time jobs and internships near you</li>
            <li><Icon name="check" />See why each job fits you</li>
            <li><Icon name="check" />A tailored resume and cover letter for every match</li>
          </ul>
        </div>
      </aside>
      <main className="auth-main" id="auth-main" tabIndex={-1}>
        <LoginForm initialMode={m} next={next} enabled={accountsEnabled()} providers={providers} notice={notice} />
      </main>
    </div>
  );
}
