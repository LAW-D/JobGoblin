-- JobGoblin: per-student AI limits (protects your API credits from abuse).
-- One row per AI request. Students can add and read their own rows but can never edit or delete them,
-- so nobody can reset their own limit.
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('tin', 'iron', 'gold', 'memory')),
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_created on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;
revoke all on table public.ai_usage from anon, authenticated;
grant select, insert on table public.ai_usage to authenticated;

drop policy if exists "read own usage" on public.ai_usage;
create policy "read own usage" on public.ai_usage for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "add own usage" on public.ai_usage;
create policy "add own usage" on public.ai_usage for insert to authenticated
  with check ((select auth.uid()) = user_id and created_at > now() - interval '1 minute');

-- Which plan each student is on. Students can only READ their own plan.
-- Only the server (via the Stripe webhook, using the secret key) can change it, so nobody can give themselves a paid plan.
create table if not exists public.plans (
  user_id uuid primary key references auth.users on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus', 'pro')),
  stripe_customer_id text,
  stripe_subscription_id text unique,
  updated_at timestamptz not null default now()
);
alter table public.plans enable row level security;
revoke all on table public.plans from anon, authenticated;
grant select on table public.plans to authenticated;

drop policy if exists "read own plan" on public.plans;
create policy "read own plan" on public.plans for select to authenticated
  using ((select auth.uid()) = user_id);
