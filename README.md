# JobGoblin

**Swipe right on your first job.** A job finder for high school and college students.

JobGoblin shows real jobs near a student one card at a time. They swipe right to save and left to skip, and Gobby, an AI career coach, gets each saved job's application ready. The app has five tabs:

- **Discover** (home): the swipe deck, with the plan's daily job cards. Tapping the city opens a city picker with suggestions as you type, "Use my location" and a map of the area. Each card shows the pay, the job type and which of the student's preferences it matches ("Matches 3 of your preferences"). Undo, filters (part-time, internships, remote, shows pay), a details sheet, keyboard shortcuts (← → ↑ Z), and an "It's a match!" moment when a job fits at least two preferences.
- **Dashboard**: everything in one place. The one thing to do next (an application ready to send, an interview to practice for, a deadline), how many jobs are at each stage, what's coming up, what's left today on the plan, this week's progress and the student's resume. Its icon shows a badge when something is due within two days.
- **Matches**: every saved job by stage (Saved → Applied → Interview → Offer → Closed), each with its next step: get the application ready, review and send, or practice the interview.
- **Gobby**: chat about jobs, resumes, interviews and the workplace. **Auto** picks the model for each message (Tin for quick questions, Iron for real work), or the student chooses Tin, Iron or Gold. Every message has tools: edit and resend, regenerate, copy as text or Markdown, branch into a new chat, delete, and a Stop button while Gobby writes. Chats name themselves and can be searched by topic, renamed and deleted. Reads attached PDFs, Word files and photos, and remembers short notes the student can read or erase. Gobby sticks to jobs and careers: it politely turns down homework, essays and other off-topic asks (the resume and letter builders stay on their document too). On the chat's home screen Gobby blinks, watches the pointer and hops and talks when clicked.
- **Profile**: the preferences that decide the deck, resumes and cover letters, skills, things to work on, and account settings. Students can add a profile picture (cropped and resized in the browser, stored privately with their profile and visible only to them) and pick a light or dark look and one of six color themes, each checked for readable contrast.
- **First visit**: the setup questions open with a short GIF of the app, and the first time Discover opens, a four-step walkthrough shows each move (save, skip, save and apply, undo) as a GIF recorded from the real app. GIFs pause on request, and stay still when the device asks for reduced motion.
- **Sign in** with email and password, or with Google or Microsoft when they are switched on in Supabase.
- Listings come from Google for Jobs (via JSearch) and USAJOBS.
- **Resume and cover letter builder**: live preview, three templates, version history, one-click undo of AI edits, and PDF and Word downloads that match the preview exactly.
- **Prepared applications** (Plus and Pro): a tailored resume, a cover letter and answers to the form's likely questions. The student always reviews and submits.
- **Autopilot** (Pro, switched on in Matches): once a day, when the student opens Matches or their dashboard, Gobby saves up to 3 strong matches and prepares each application.
- **Account controls**: download all data, delete the account, log out everywhere.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, React 19, TypeScript, strict mode) |
| Accounts and data | Supabase: Auth (cookie sessions via `@supabase/ssr`), Postgres with row-level security, Edge Functions |
| AI | Claude (Anthropic API), called only from server route handlers |
| Payments | Stripe Payment Links and Customer Portal, verified webhooks |
| Files | `pdfmake` and `docx`, loaded on demand from JobGoblin's own server |
| Fonts | Gabarito and Instrument Sans, self-hosted (SIL Open Font License) |
| Tests | Vitest unit tests, a local mock backend, Playwright and axe-core checks |

## Project structure

```
src/
  proxy.ts                 Per-request CSP nonce, session refresh, sign-in redirects
  app/
    (site)/                Public pages: overview, about, security, sources, privacy
    login/                 Sign up, log in, password reset
    auth/                  Email-link callbacks and sign-out
    app/                   The signed-in app (Discover, matches, profile, chat, docs, invite)
    api/                   chat, doc, extract, logo (company logos, checked and cached), account/export, account/delete
  components/
    marketing/             Landing page sections and the offline demo
    app/                   App shell (sidebar, rail and tab bar), discover, matches, profile, chat, builder, onboarding
    jobs/                  Company logo, the illustrated card banners, the city picker and its map
    ui/                    Icon, Modal, Menu, Markdown, Initials
  lib/
    documents/             Resume and letter shape, layout model, PDF and Word output
    server/                Auth guard, credits, Claude client, prompts, memory
    supabase/              Browser and server clients
  styles/                  tokens, base, site, login, app-shell, jobs, workspace, discover, matches, profile, builder, onboarding
public/geo/                 US cities and state shapes for the maps (built by `npm run geo`)
scripts/                   build-geo.mjs, which builds public/geo
supabase/                  SQL migrations and Edge Functions
tests/unit/                Vitest tests
tests/mock/                Local stand-in for Supabase and Claude
brand/                     Logo files and brand images
```

## Running it locally

Copy `.env.example` to `.env.local`, fill in the values (see the table below), then start the site at http://localhost:3000:

```bash
npm install
cp .env.example .env.local
npm run dev
```

| Variable | What it's for |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The site's public address, for search results and link previews |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase, from Project Settings, API. The anon key is public by design; row-level security protects the data |
| `ANTHROPIC_API_KEY` | Claude, used only on the server and never sent to the browser |
| `CLAUDE_LOW`, `CLAUDE_MEDIUM`, `CLAUDE_HIGH` | Optional model overrides for Tin, Iron and Gold |
| `PRICE_PLUS`, `PRICE_PRO` | Optional. The prices shown on the plan cards. The Stripe payment links are in `src/lib/plans.ts` |
| `ALLOWED_ORIGINS` | Extra origins allowed to call the API, comma separated (for example a preview domain) |
| `NEXT_PUBLIC_BRANDFETCH_CLIENT_ID` | Optional. Sharper company logos from Brandfetch's free Logo API. Without it, logos come from the listings and the companies' own site icons |

On Vercel, set the same variables in Project, Settings, Environment Variables.

### Signing in with Google or Microsoft

The login page shows a "Continue with" button for each provider that is switched on in Supabase, and hides the rest, so nothing changes in the code. For each one you want:

1. In Supabase, open Authentication, URL Configuration, and add `https://your-domain/auth/callback` (and `http://localhost:3000/auth/callback` for local work) to the redirect URLs.
2. Create the app with the provider, using the callback URL Supabase shows on that provider's page (it ends in `/auth/v1/callback`):
   - **Google**: Google Cloud Console, APIs and Services, Credentials, an OAuth client ID of type Web application. Set the consent screen's app name to JobGoblin.
   - **Microsoft**: Microsoft Entra admin center, App registrations, New registration, with "Accounts in any organizational directory and personal Microsoft accounts" so school and personal accounts both work. Add a client secret.
3. In Supabase, open Authentication, Sign In / Providers, switch the provider on, and paste in its client ID and secret.

A student who signs in with a provider gets the same account as one who signs up with the same email, and their name comes from the provider.

To try everything without real accounts or AI keys, run the demo. It starts a stand-in backend with sample jobs and a pretend Gobby, plus the site, in one command. Open http://localhost:3000 and log in with any email and password:

```bash
npm install
npm run demo
```

Add `MOCK_PLAN=free` (PowerShell: `$env:MOCK_PLAN="free"`) before `npm run demo` to try the free plan's daily limits. Add `MOCK_NEW=1` (PowerShell: `$env:MOCK_NEW="1"`) to see the first-visit setup and walkthrough again.

Checks: `npm run typecheck`, `npm run lint`, `npm test`, or all three with `npm run check`.

The map data in `public/geo` is committed. To rebuild it after updating `all-the-cities` or `us-atlas`, run `npm run geo`.

## Setting up Supabase

Open the Supabase SQL editor, paste in `supabase/all-in-one.sql`, and run it. It works on a brand-new project and on a database from the first version of JobGoblin (including one that already ran `job-match.sql`, `trial-offer.sql` and `swipe-undo.sql` from it), runs as one transaction (so it either all applies or nothing changes), and is safe to run again. It is the files below joined in order; after changing one of them, run `npm run sql` to rebuild it.

1. `chats-and-memory.sql` 2. `usage-limits.sql` 3. `dashboard.sql` 4. `usage-credit.sql` 5. `owner-and-trial.sql` 6. `trial-2fa.sql` 7. `admins.sql` 8. `applications.sql` 9. `job-swipe.sql` 10. `account.sql` 11. `company-logos.sql` 12. `job-match.sql` 13. `fair-plans.sql` 14. `chat-tools.sql` 15. `profile-photo.sql`

After running it, redeploy the `jobs-refresh` edge function so searches follow each student's interests and careers.

Then:

- **Auth → URL configuration**: set the Site URL to your domain, and add `https://YOUR-DOMAIN/auth/callback` to the redirect URLs.
- **Auth → Email templates** (recommended, so links work in any browser): use `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` for confirmation and `...&type=recovery` for password reset.
- **Auth → Passwords**: turn on leaked-password protection.
- **Edge Functions**: deploy `jobs-refresh`, `notify-owner`, `owner-revenue` and `stripe-webhook` (the webhook with "Verify JWT" off). Secrets are listed at the top of each file. Set `STRIPE_WEBHOOK_SECRET` (live) and `STRIPE_WEBHOOK_SECRET_TEST` (sandbox) for `stripe-webhook`. If you make new payment links or prices, add their IDs with `STRIPE_PLAN_LINKS` and `STRIPE_PLAN_PRICES` (for example `plink_abc:plus,plink_def:pro`).
- Make yourself the owner: `insert into public.app_owners (user_id) select id from auth.users where email = 'you@example.com';`

## Upgrading the live site from the first version

Nothing needs renaming. The new site reads the old Vercel variables (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ANTHROPIC_API_KEY`, the Stripe links and prices, `ALLOWED_ORIGINS`, `CLAUDE_LOW`, `CLAUDE_MEDIUM`, `CLAUDE_HIGH`) as they are.

1. In Supabase, run `supabase/all-in-one.sql` (see above).
2. Push the `jobgoblin-upgrade` branch to `main` (or merge it). Vercel builds it as a Next.js app.
3. That's it. Sign-in links keep working: Supabase allows any address on the Site URL's domain, so `/auth/callback` needs no new setting there (add it to the redirect URLs only for Vercel preview domains). Old links still land in the right place: `/login.html`, `/index.html`, `/#/chat`, `/#/doc/…`, `/#/jobs`, `/#/owner`, admin invites (`/#/admin-invite/…`) and sign-in emails sent by the old site.

The four Edge Functions from the first version keep working as they are. Redeploying them adds company logos to new job listings (`jobs-refresh`), points owner emails at the new owner page (`notify-owner`), and lets you set live Stripe links with secrets instead of code (`stripe-webhook`).

## Deploying on Vercel

Import the repository, set the variables from `.env.example`, and deploy. `vercel.json` tells Vercel this is a Next.js app, so an existing project switches over by itself. Before going live:

- run `supabase/all-in-one.sql` once;
- deploy the four Edge Functions with their secrets;
- set `NEXT_PUBLIC_SITE_URL` to your domain;
- optionally set `NEXT_PUBLIC_BRANDFETCH_CLIENT_ID` for sharper company logos.

 Older deployments that set `SUPABASE_URL` and `SUPABASE_ANON_KEY` keep working. In Stripe, set each payment link's success URL to `https://YOUR-DOMAIN/app?upgraded=1`.

## Security

See the in-app **Security** page (`/security`) for the full list. In short:

- Row-level security on every table; plans, usage and listings can only be changed by the server or locked database functions.
- A strict, per-request nonce Content-Security-Policy with no third-party scripts, plus HSTS, `X-Frame-Options`, `nosniff`, a referrer policy and `Cross-Origin-Opener-Policy`.
- Same-origin checks on every API request (CSRF), size limits on every body, and safe redirects after login.
- Chat history is read from the database, never trusted from the browser; memory updates happen on the server.
- AI output is rendered as text by React, never as HTML.
- Maps are drawn from files JobGoblin serves itself, and "Use my location" is matched to a city on the device, so no map or location service learns where a student is looking for work.
- Owner actions need a fresh authenticator-app code, checked again by the database.
- Stripe webhooks are signature-checked with a replay window.

## Accessibility

Built to WCAG 2.2 AA: semantic landmarks and headings, skip links, visible focus, native dialogs, keyboard support for menus and job swiping, `prefers-reduced-motion` and `prefers-color-scheme`, and contrast checked with axe-core in light and dark mode.

## Credits

Data sources, open-source libraries and fonts are listed on the **Sources and credits** page (`/sources`).
