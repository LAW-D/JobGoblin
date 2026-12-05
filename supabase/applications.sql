-- JobGoblin: applications that JobGoblin prepares for a saved job (tailored resume, cover letter, answers).
--   Plus: the student asks for one ("semi-automatic").   Pro: autopilot also picks matching jobs and prepares them.
-- The plan check and daily caps live in start_application(), which is the only way to create a row.
-- The student always presses the final submit on the employer's site themselves.

alter table public.profiles add column if not exists autopilot boolean not null default false;

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  job_id uuid not null references public.jobs on delete cascade,
  status text not null default 'preparing' check (status in ('preparing', 'ready', 'applied', 'failed')),
  auto boolean not null default false,
  resume_doc uuid references public.documents on delete set null,
  letter_doc uuid references public.documents on delete set null,
  answers jsonb not null default '[]'::jsonb check (pg_column_size(answers) < 20000),
  apply_email text not null default '' check (char_length(apply_email) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);
create index if not exists applications_user on public.applications (user_id, created_at desc);
create index if not exists applications_job on public.applications (job_id);
create index if not exists applications_resume on public.applications (resume_doc);
create index if not exists applications_letter on public.applications (letter_doc);
alter table public.applications enable row level security;
revoke all on table public.applications from anon, authenticated;
grant select, update, delete on table public.applications to authenticated; -- no insert: rows start in start_application()
drop policy if exists "own applications read" on public.applications;
drop policy if exists "own applications update" on public.applications;
drop policy if exists "own applications delete" on public.applications;
create policy "own applications read" on public.applications for select to authenticated using ((select auth.uid()) = user_id);
create policy "own applications update" on public.applications for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own applications delete" on public.applications for delete to authenticated using ((select auth.uid()) = user_id);

-- Start (or restart) preparing an application. Checks the plan and the daily caps under a per-student lock.
--   Plus: 10 a day.   Pro (and Pro trials): 25 a day, of which autopilot may start 3.
create or replace function public.start_application(job uuid, by_autopilot boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p record; plan text := 'free'; a public.applications%rowtype; cap int; n int;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('jg-apply:' || uid::text, 0));
  select pl.plan, pl.trial_plan, pl.trial_ends_at into p from public.plans pl where pl.user_id = uid;
  if found and p.plan in ('plus', 'pro') then plan := p.plan;
  elsif found and p.trial_plan in ('plus', 'pro') and p.trial_ends_at > now() then plan := p.trial_plan; end if;
  if plan = 'free' then return jsonb_build_object('ok', false, 'why', 'plan', 'plan', plan); end if;
  if coalesce(by_autopilot, false) and plan <> 'pro' then return jsonb_build_object('ok', false, 'why', 'pro', 'plan', plan); end if;
  if not exists (select 1 from public.jobs j where j.id = job and j.user_id = uid) then raise exception 'That job isn''t in your list' using errcode = '22023'; end if;
  select * into a from public.applications x where x.user_id = uid and x.job_id = job;
  if found and (a.status in ('ready', 'applied') or (a.status = 'preparing' and a.updated_at > now() - interval '3 minutes')) then
    return jsonb_build_object('ok', false, 'why', 'exists', 'id', a.id, 'status', a.status, 'plan', plan);
  end if;
  cap := case when plan = 'pro' then 25 else 10 end;
  select count(*) into n from public.applications x where x.user_id = uid and x.created_at > now() - interval '1 day';
  if n >= cap then return jsonb_build_object('ok', false, 'why', 'cap', 'limit', cap, 'plan', plan); end if;
  if coalesce(by_autopilot, false) then
    select count(*) into n from public.applications x where x.user_id = uid and x.auto and x.created_at > now() - interval '1 day';
    if n >= 3 then return jsonb_build_object('ok', false, 'why', 'autocap', 'limit', 3, 'plan', plan); end if;
  end if;
  insert into public.applications (user_id, job_id, auto) values (uid, job, coalesce(by_autopilot, false))
    on conflict (user_id, job_id) do update set status = 'preparing', updated_at = now()
    returning * into a;
  return jsonb_build_object('ok', true, 'id', a.id, 'plan', plan);
end $$;
revoke all on function public.start_application(uuid, boolean) from public, anon;
grant execute on function public.start_application(uuid, boolean) to authenticated;
