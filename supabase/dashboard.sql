-- JobGoblin: dashboard, resume and cover letter builder, setup wizard, and the owner's free-trial switch.
-- Run this once in Supabase: SQL Editor → New query → paste everything → Run. Running it again is safe.

-- 1. Each student's profile: answers from the setup wizard, skills, and things to work on.
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  stage text check (stage in ('high_school', 'college', 'graduated', 'other')),
  looking_for text[] not null default '{}',
  interests text[] not null default '{}',
  careers text[] not null default '{}',
  goals text[] not null default '{}',
  skills text[] not null default '{}',
  todos jsonb not null default '[]',
  onboarded_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint profiles_size check (
    pg_column_size(looking_for) < 2000 and pg_column_size(interests) < 6000 and pg_column_size(careers) < 6000
    and pg_column_size(goals) < 3000 and pg_column_size(skills) < 12000 and pg_column_size(todos) < 30000)
);

-- 2. Jobs the student is going after, from "saved" to "offer".
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  company text not null default '' check (char_length(company) <= 200),
  location text not null default '' check (char_length(location) <= 200),
  url text not null default '' check (char_length(url) <= 1000),
  status text not null default 'saved' check (status in ('saved', 'applied', 'interview', 'offer', 'closed')),
  notes text not null default '' check (char_length(notes) <= 5000),
  posting text not null default '' check (char_length(posting) <= 20000),
  next_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_user_updated on public.jobs (user_id, updated_at desc);

-- 3. Resumes and cover letters. The current copy lives in documents; every saved version in document_versions.
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('resume', 'cover_letter')),
  title text not null default 'Untitled' check (char_length(title) between 1 and 200),
  content jsonb not null default '{}' check (pg_column_size(content) < 100000),
  job_id uuid references public.jobs on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists documents_user_updated on public.documents (user_id, updated_at desc);
create index if not exists documents_job on public.documents (job_id);

create table if not exists public.document_versions (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  content jsonb not null check (pg_column_size(content) < 100000),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists document_versions_doc on public.document_versions (document_id, id desc);
create index if not exists document_versions_user on public.document_versions (user_id);

-- Keep the newest 50 versions of each document so history can't grow forever.
create or replace function public.prune_document_versions() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.document_versions v
  where v.document_id = new.document_id
    and v.id < (select min(k.id) from (select id from public.document_versions
                 where document_id = new.document_id order by id desc limit 50) k);
  return null;
end $$;
revoke all on function public.prune_document_versions() from public, anon, authenticated;
drop trigger if exists prune_versions on public.document_versions;
create trigger prune_versions after insert on public.document_versions
  for each row execute function public.prune_document_versions();

-- 4. Owner settings: the free-trial switch. Students can't read or change this; only the server can.
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  trial_days int not null default 0 check (trial_days between 0 and 30),
  trial_plan text not null default 'pro' check (trial_plan in ('plus', 'pro')),
  trial_since timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

-- 5. Free trials sit next to paid plans. Students can read their own row but never change it.
alter table public.plans add column if not exists trial_plan text check (trial_plan in ('plus', 'pro'));
alter table public.plans add column if not exists trial_ends_at timestamptz;

-- 6. Files the AI reads (attachments, uploaded resumes) get their own small limit, apart from chat messages.
alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('tin', 'iron', 'gold', 'memory', 'file'));

-- Only signed-in students, and only their own rows.
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.app_settings enable row level security;

revoke all on table public.profiles, public.jobs, public.documents, public.document_versions, public.app_settings from anon, authenticated;
grant select, insert, update, delete on table public.profiles, public.jobs, public.documents to authenticated;
grant select, insert, delete on table public.document_versions to authenticated; -- versions can't be edited, only added or removed

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own jobs" on public.jobs;
create policy "own jobs" on public.jobs for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own documents" on public.documents;
create policy "own documents" on public.documents for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.user_id = (select auth.uid())))
  );

drop policy if exists "read own versions" on public.document_versions;
create policy "read own versions" on public.document_versions for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "add own versions" on public.document_versions;
create policy "add own versions" on public.document_versions for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.documents d where d.id = document_id and d.user_id = (select auth.uid()))
  );
drop policy if exists "remove own versions" on public.document_versions;
create policy "remove own versions" on public.document_versions for delete to authenticated
  using ((select auth.uid()) = user_id);
