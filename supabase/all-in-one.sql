begin;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists conversations_user_updated on public.conversations (user_id, updated_at desc);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_created on public.messages (conversation_id, created_at);
create index if not exists messages_user on public.messages (user_id);

create table if not exists public.memories (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.memories enable row level security;

revoke all on table public.conversations, public.messages, public.memories from anon;
grant select, insert, update, delete on table public.conversations, public.messages, public.memories to authenticated;

drop policy if exists "own conversations" on public.conversations;
create policy "own conversations" on public.conversations for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own messages" on public.messages;
create policy "own messages" on public.messages for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid()))
  );

drop policy if exists "own memory" on public.memories;
create policy "own memory" on public.memories for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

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

create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  trial_days int not null default 0 check (trial_days between 0 and 30),
  trial_plan text not null default 'pro' check (trial_plan in ('plus', 'pro')),
  trial_since timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

alter table public.plans add column if not exists trial_plan text check (trial_plan in ('plus', 'pro'));
alter table public.plans add column if not exists trial_ends_at timestamptz;

alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('tin', 'iron', 'gold', 'memory', 'file'));

alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.app_settings enable row level security;

revoke all on table public.profiles, public.jobs, public.documents, public.document_versions, public.app_settings from anon, authenticated;
grant select, insert, update, delete on table public.profiles, public.jobs, public.documents to authenticated;
grant select, insert, delete on table public.document_versions to authenticated;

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

revoke insert, update, delete on table public.ai_usage from anon, authenticated;
drop policy if exists "add own usage" on public.ai_usage;

create or replace function public.use_credit(k text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p record;
  plan text := 'free';
  chat5 int; gold5 int; perday int;
  n int; first_at timestamptz;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if k is null or k not in ('tin', 'iron', 'gold', 'memory', 'file') then raise exception 'Unknown kind' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('jg-credit:' || uid::text, 0));

  select pl.plan, pl.trial_plan, pl.trial_ends_at into p from public.plans pl where pl.user_id = uid;
  if found and p.plan in ('plus', 'pro') then plan := p.plan;
  elsif found and p.trial_plan in ('plus', 'pro') and p.trial_ends_at > now() then plan := p.trial_plan;
  end if;
  if plan = 'pro' then chat5 := null; gold5 := 60; perday := 1000;
  elsif plan = 'plus' then chat5 := null; gold5 := 20; perday := 1000;
  else chat5 := 25; gold5 := 5; perday := 60;
  end if;

  if k = 'memory' then
    select count(*) into n from public.ai_usage u where u.user_id = uid and u.kind = 'memory' and u.created_at > now() - interval '1 hour';
    if n >= 40 then return jsonb_build_object('ok', false, 'which', 'memory', 'plan', plan, 'limit', 40); end if;
  elsif k = 'file' then
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind = 'file' and u.created_at > now() - interval '1 hour';
    if n >= 20 then return jsonb_build_object('ok', false, 'which', 'file', 'plan', plan, 'limit', 20, 'resetAt', first_at + interval '1 hour'); end if;
  else
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind in ('tin', 'iron', 'gold') and u.created_at > now() - interval '5 hours';
    if chat5 is not null and n >= chat5 then return jsonb_build_object('ok', false, 'which', 'chat5h', 'plan', plan, 'limit', chat5, 'resetAt', first_at + interval '5 hours'); end if;
    if k = 'gold' then
      select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind = 'gold' and u.created_at > now() - interval '5 hours';
      if n >= gold5 then return jsonb_build_object('ok', false, 'which', 'gold5h', 'plan', plan, 'limit', gold5, 'resetAt', first_at + interval '5 hours'); end if;
    end if;
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind in ('tin', 'iron', 'gold') and u.created_at > now() - interval '24 hours';
    if n >= perday then return jsonb_build_object('ok', false, 'which', 'day', 'plan', plan, 'limit', perday, 'resetAt', first_at + interval '24 hours'); end if;
  end if;

  insert into public.ai_usage (user_id, kind) values (uid, k);
  return jsonb_build_object('ok', true, 'plan', plan);
end $$;
revoke all on function public.use_credit(text) from public, anon;
grant execute on function public.use_credit(text) to authenticated;

alter table public.messages drop constraint if exists messages_content_size;
alter table public.messages add constraint messages_content_size check (char_length(content) <= 200000);
alter table public.conversations drop constraint if exists conversations_title_size;
alter table public.conversations add constraint conversations_title_size check (char_length(title) <= 200);
alter table public.memories drop constraint if exists memories_notes_size;
alter table public.memories add constraint memories_notes_size check (char_length(notes) <= 8000);

create table if not exists public.app_owners (
  user_id uuid primary key references auth.users on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.app_owners enable row level security;
revoke all on table public.app_owners from anon, authenticated;

alter table public.app_settings add column if not exists trial_on boolean not null default false;
update public.app_settings set trial_days = 7 where trial_days < 1;
alter table public.app_settings alter column trial_days set default 7;
alter table public.app_settings drop constraint if exists app_settings_trial_days_check;
alter table public.app_settings add constraint app_settings_trial_days_check check (trial_days between 1 and 30);

create or replace function public.app_settings_trial_clock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.trial_on and not old.trial_on then new.trial_since := now(); end if;
  if new.trial_on and new.trial_since is null then new.trial_since := now(); end if;
  if not new.trial_on then new.trial_since := null; end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.app_settings_trial_clock() from public, anon, authenticated;
drop trigger if exists trial_clock on public.app_settings;
create trigger trial_clock before update on public.app_settings
  for each row execute function public.app_settings_trial_clock();

create or replace function public.claim_trial() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.app_settings%rowtype;
  ends timestamptz;
begin
  if uid is null then return jsonb_build_object('granted', false); end if;
  select * into s from public.app_settings where id = 1;
  if not found or not s.trial_on then return jsonb_build_object('granted', false); end if;
  if exists (select 1 from public.plans p where p.user_id = uid and (p.plan <> 'free' or p.trial_ends_at is not null)) then
    return jsonb_build_object('granted', false);
  end if;
  ends := now() + make_interval(days => s.trial_days);
  insert into public.plans (user_id, trial_plan, trial_ends_at, updated_at) values (uid, s.trial_plan, ends, now())
    on conflict (user_id) do update set trial_plan = excluded.trial_plan, trial_ends_at = excluded.trial_ends_at, updated_at = now()
    where public.plans.plan = 'free' and public.plans.trial_ends_at is null;
  return jsonb_build_object('granted', true, 'plan', s.trial_plan, 'days', s.trial_days, 'endsAt', ends);
end $$;

create or replace function public.trial_offer() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.app_settings%rowtype;
begin
  if uid is null then return jsonb_build_object('available', false); end if;
  select * into s from public.app_settings where id = 1;
  if not found or not s.trial_on
     or exists (select 1 from public.plans p where p.user_id = uid and (p.plan <> 'free' or p.trial_ends_at is not null)) then
    return jsonb_build_object('available', false);
  end if;
  return jsonb_build_object('available', true, 'plan', s.trial_plan, 'days', s.trial_days);
end $$;

create or replace function public.owner_settings() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.app_settings%rowtype;
begin
  if auth.uid() is null or not exists (select 1 from public.app_owners o where o.user_id = auth.uid()) then
    return jsonb_build_object('owner', false);
  end if;
  select * into s from public.app_settings where id = 1;
  return jsonb_build_object('owner', true, 'trialOn', coalesce(s.trial_on, false), 'trialDays', coalesce(s.trial_days, 7),
    'trialPlan', coalesce(s.trial_plan, 'pro'), 'trialSince', s.trial_since,
    'accounts', (select count(*) from auth.users),
    'setUp', (select count(*) from public.profiles where onboarded_at is not null),
    'onTrial', (select count(*) from public.plans where plan = 'free' and trial_ends_at > now()),
    'paying', (select count(*) from public.plans where plan <> 'free'));
end $$;

create or replace function public.set_trial(turn_on boolean, days integer default 7, plan_name text default 'pro') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.app_owners o where o.user_id = auth.uid()) then
    raise exception 'Only site owners can change the free trial' using errcode = '42501';
  end if;
  if days is null or days < 1 or days > 30 then raise exception 'Pick between 1 and 30 days' using errcode = '22023'; end if;
  if plan_name is null or plan_name not in ('plus', 'pro') then raise exception 'The trial plan must be plus or pro' using errcode = '22023'; end if;
  update public.app_settings s set trial_on = coalesce(turn_on, false), trial_days = days, trial_plan = plan_name where s.id = 1;
  return public.owner_settings();
end $$;

revoke all on function public.claim_trial(), public.trial_offer() from public, anon;
revoke all on function public.owner_settings() from public, anon;
revoke all on function public.set_trial(boolean, integer, text) from public, anon;
grant execute on function public.claim_trial(), public.trial_offer() to authenticated;
grant execute on function public.owner_settings() to authenticated;
grant execute on function public.set_trial(boolean, integer, text) to authenticated;

create or replace function public.fresh_two_factor() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
    where a ->> 'method' = 'totp' and (a ->> 'timestamp') ~ '^[0-9]+$'
      and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '10 minutes');
$$;
revoke all on function public.fresh_two_factor() from public, anon;
grant execute on function public.fresh_two_factor() to authenticated;

create or replace function public.owner_settings() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.app_settings%rowtype;
begin
  if auth.uid() is null or not exists (select 1 from public.app_owners o where o.user_id = auth.uid()) then
    return jsonb_build_object('owner', false);
  end if;
  select * into s from public.app_settings where id = 1;
  return jsonb_build_object('owner', true, 'trialOn', coalesce(s.trial_on, false), 'trialDays', coalesce(s.trial_days, 7),
    'trialPlan', coalesce(s.trial_plan, 'pro'), 'trialSince', s.trial_since,
    'twoFactor', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified' and f.factor_type = 'totp'),
    'accounts', (select count(*) from auth.users),
    'setUp', (select count(*) from public.profiles where onboarded_at is not null),
    'onTrial', (select count(*) from public.plans where plan = 'free' and trial_ends_at > now()),
    'paying', (select count(*) from public.plans where plan <> 'free'));
end $$;

create or replace function public.set_trial(turn_on boolean, days integer default 7, plan_name text default 'pro') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.app_owners o where o.user_id = auth.uid()) then
    raise exception 'Only site owners can change the free trial' using errcode = '42501';
  end if;
  if not public.fresh_two_factor() then
    raise exception 'Enter the code from your authenticator app to change the free trial' using errcode = 'JG2FA';
  end if;
  if days is null or days < 1 or days > 30 then raise exception 'Pick between 1 and 30 days' using errcode = '22023'; end if;
  if plan_name is null or plan_name not in ('plus', 'pro') then raise exception 'The trial plan must be plus or pro' using errcode = '22023'; end if;
  update public.app_settings s set trial_on = coalesce(turn_on, false), trial_days = days, trial_plan = plan_name where s.id = 1;
  return public.owner_settings();
end $$;
revoke all on function public.owner_settings() from public, anon;
revoke all on function public.set_trial(boolean, integer, text) from public, anon;
grant execute on function public.owner_settings() to authenticated;
grant execute on function public.set_trial(boolean, integer, text) to authenticated;

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  notified_at timestamptz
);
create table if not exists public.admin_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_by uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users on delete set null,
  used_at timestamptz
);
create table if not exists public.trial_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users on delete cascade,
  turn_on boolean not null,
  days integer not null check (days between 1 and 30),
  plan_name text not null check (plan_name in ('plus', 'pro')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  notified_at timestamptz
);
create index if not exists trial_requests_pending on public.trial_requests (status, created_at desc);
create index if not exists trial_requests_by on public.trial_requests (requested_by, created_at desc);
create index if not exists admin_invites_by on public.admin_invites (created_by);
create index if not exists admin_invites_used_by on public.admin_invites (used_by);
alter table public.app_admins enable row level security;
alter table public.admin_invites enable row level security;
alter table public.trial_requests enable row level security;
revoke all on table public.app_admins, public.admin_invites, public.trial_requests from anon, authenticated;

create or replace function public.jg_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.app_owners o where o.user_id = auth.uid());
$$;

create or replace function public.create_admin_invite() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.jg_is_owner() then raise exception 'Only the site owner can invite admins' using errcode = '42501'; end if;
  if (select count(*) from public.admin_invites i where i.created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of invites for one day. Try again tomorrow.' using errcode = '22023';
  end if;
  insert into public.admin_invites (token_hash, created_by) values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), auth.uid());
  return jsonb_build_object('token', tok, 'expiresAt', now() + interval '7 days');
end $$;

create or replace function public.accept_admin_invite(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); inv public.admin_invites%rowtype; cur text;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if token is null or token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('status', 'invalid'); end if;
  if exists (select 1 from public.app_owners o where o.user_id = uid) then return jsonb_build_object('status', 'owner'); end if;
  select a.status into cur from public.app_admins a where a.user_id = uid;
  if cur = 'approved' then return jsonb_build_object('status', 'approved'); end if;
  select * into inv from public.admin_invites i where i.token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex') for update;
  if not found or inv.used_at is not null or inv.expires_at < now() then return jsonb_build_object('status', 'invalid'); end if;
  update public.admin_invites i set used_by = uid, used_at = now() where i.id = inv.id;
  insert into public.app_admins (user_id, status) values (uid, 'pending')
    on conflict (user_id) do update set status = 'pending', requested_at = now(), decided_at = null, notified_at = null;
  return jsonb_build_object('status', 'pending');
end $$;

create or replace function public.admin_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); st text; s public.app_settings%rowtype; r public.trial_requests%rowtype;
begin
  if uid is null then return jsonb_build_object('admin', 'none'); end if;
  select a.status into st from public.app_admins a where a.user_id = uid;
  if st is null then return jsonb_build_object('admin', 'none'); end if;
  if st <> 'approved' then return jsonb_build_object('admin', st); end if;
  select * into s from public.app_settings where id = 1;
  select * into r from public.trial_requests t where t.requested_by = uid order by t.created_at desc limit 1;
  return jsonb_build_object('admin', 'approved', 'trialOn', coalesce(s.trial_on, false), 'trialDays', coalesce(s.trial_days, 7), 'trialPlan', coalesce(s.trial_plan, 'pro'),
    'request', case when r.id is null then null else jsonb_build_object('status', r.status, 'turnOn', r.turn_on, 'days', r.days, 'plan', r.plan_name, 'at', r.created_at) end);
end $$;

create or replace function public.request_trial_change(turn_on boolean, days integer default 7, plan_name text default 'pro') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from public.app_admins a where a.user_id = uid and a.status = 'approved') then
    raise exception 'Only approved admins can ask to change the free trial' using errcode = '42501';
  end if;
  if turn_on is null then raise exception 'Say on or off' using errcode = '22023'; end if;
  if days is null or days < 1 or days > 30 then raise exception 'Pick between 1 and 30 days' using errcode = '22023'; end if;
  if plan_name is null or plan_name not in ('plus', 'pro') then raise exception 'The trial plan must be plus or pro' using errcode = '22023'; end if;
  if (select count(*) from public.trial_requests t where t.requested_by = uid and t.created_at > now() - interval '1 day') >= 5 then
    raise exception 'You''ve sent 5 requests today. Wait for the owner to answer.' using errcode = '22023';
  end if;
  update public.trial_requests t set status = 'cancelled', decided_at = now() where t.requested_by = uid and t.status = 'pending';
  insert into public.trial_requests (requested_by, turn_on, days, plan_name) values (uid, turn_on, days, plan_name);
  return public.admin_status();
end $$;

create or replace function public.owner_pending() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.jg_is_owner() then raise exception 'Only the site owner can see this' using errcode = '42501'; end if;
  return jsonb_build_object(
    'admins', coalesce((select jsonb_agg(jsonb_build_object('userId', a.user_id, 'email', u.email, 'status', a.status, 'at', a.requested_at) order by a.requested_at desc)
      from public.app_admins a join auth.users u on u.id = a.user_id where a.status in ('pending', 'approved')), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'email', u.email, 'turnOn', t.turn_on, 'days', t.days, 'plan', t.plan_name, 'at', t.created_at) order by t.created_at desc)
      from public.trial_requests t join auth.users u on u.id = t.requested_by where t.status = 'pending'), '[]'::jsonb));
end $$;

create or replace function public.decide_admin(target uuid, approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.jg_is_owner() then raise exception 'Only the site owner can approve admins' using errcode = '42501'; end if;
  if not public.fresh_two_factor() then raise exception 'Enter the code from your authenticator app' using errcode = 'JG2FA'; end if;
  update public.app_admins a set status = case when approve then 'approved' else 'denied' end, decided_at = now() where a.user_id = target;
  if not found then raise exception 'That person hasn''t asked to be an admin' using errcode = '22023'; end if;
  if not coalesce(approve, false) then
    update public.trial_requests t set status = 'cancelled', decided_at = now() where t.requested_by = target and t.status = 'pending';
  end if;
  return public.owner_pending();
end $$;

create or replace function public.decide_trial_request(request uuid, approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.trial_requests%rowtype;
begin
  if not public.jg_is_owner() then raise exception 'Only the site owner can approve trial changes' using errcode = '42501'; end if;
  if not public.fresh_two_factor() then raise exception 'Enter the code from your authenticator app' using errcode = 'JG2FA'; end if;
  select * into r from public.trial_requests t where t.id = request and t.status = 'pending' for update;
  if not found then raise exception 'That request was already answered or cancelled' using errcode = '22023'; end if;
  if coalesce(approve, false) then
    if not exists (select 1 from public.app_admins a where a.user_id = r.requested_by and a.status = 'approved') then
      update public.trial_requests t set status = 'cancelled', decided_at = now() where t.id = r.id;
      raise exception 'That person is no longer an admin' using errcode = '22023';
    end if;
    update public.app_settings s set trial_on = r.turn_on, trial_days = r.days, trial_plan = r.plan_name where s.id = 1;
    update public.trial_requests t set status = 'approved', decided_at = now() where t.id = r.id;
  else
    update public.trial_requests t set status = 'denied', decided_at = now() where t.id = r.id;
  end if;
  return jsonb_build_object('settings', public.owner_settings(), 'pending', public.owner_pending());
end $$;

revoke all on function public.jg_is_owner(), public.create_admin_invite(), public.accept_admin_invite(text), public.admin_status(),
  public.request_trial_change(boolean, integer, text), public.owner_pending(), public.decide_admin(uuid, boolean), public.decide_trial_request(uuid, boolean) from public, anon;
grant execute on function public.jg_is_owner(), public.create_admin_invite(), public.accept_admin_invite(text), public.admin_status(),
  public.request_trial_change(boolean, integer, text), public.owner_pending(), public.decide_admin(uuid, boolean), public.decide_trial_request(uuid, boolean) to authenticated;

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
grant select, update, delete on table public.applications to authenticated;
drop policy if exists "own applications read" on public.applications;
drop policy if exists "own applications update" on public.applications;
drop policy if exists "own applications delete" on public.applications;
create policy "own applications read" on public.applications for select to authenticated using ((select auth.uid()) = user_id);
create policy "own applications update" on public.applications for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own applications delete" on public.applications for delete to authenticated using ((select auth.uid()) = user_id);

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

alter table public.profiles add column if not exists location text not null default '';
alter table public.profiles drop constraint if exists profiles_location_size;
alter table public.profiles add constraint profiles_location_size check (char_length(location) <= 120);

create table if not exists public.job_listings (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('jsearch', 'usajobs')),
  source_id text not null check (char_length(source_id) between 1 and 300),
  title text not null check (char_length(title) between 1 and 200),
  company text not null default '' check (char_length(company) <= 200),
  location text not null default '' check (char_length(location) <= 200),
  remote boolean not null default false,
  job_type text not null default '' check (char_length(job_type) <= 60),
  salary text not null default '' check (char_length(salary) <= 120),
  description text not null default '' check (char_length(description) <= 8000),
  apply_url text not null check (apply_url ~ '^https://' and char_length(apply_url) <= 1000),
  publisher text not null default '' check (char_length(publisher) <= 80),
  search_key text not null default '' check (char_length(search_key) <= 200),
  posted_at timestamptz,
  fetched_at timestamptz not null default now(),
  unique (source, source_id)
);
create index if not exists job_listings_key on public.job_listings (search_key, fetched_at desc);
create table if not exists public.job_searches (
  key text primary key check (char_length(key) <= 200),
  fetched_at timestamptz not null default now(),
  results integer not null default 0,
  requested_by uuid references auth.users on delete set null
);
create index if not exists job_searches_by on public.job_searches (requested_by, fetched_at desc);
create table if not exists public.job_api_calls (
  id bigint generated always as identity primary key,
  source text not null,
  at timestamptz not null default now()
);
create index if not exists job_api_calls_at on public.job_api_calls (source, at desc);
create table if not exists public.job_swipes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  listing_id uuid not null references public.job_listings on delete cascade,
  liked boolean not null,
  at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index if not exists job_swipes_listing on public.job_swipes (listing_id);
alter table public.job_listings enable row level security;
alter table public.job_searches enable row level security;
alter table public.job_api_calls enable row level security;
alter table public.job_swipes enable row level security;
revoke all on table public.job_listings, public.job_searches, public.job_api_calls, public.job_swipes from anon, authenticated;

create or replace function public.jg_place(loc text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(loc, '')), '[^a-z0-9, ]+', ' ', 'g'), '\s+', ' ', 'g'));
$$;

create or replace function public.job_feed(lim integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.profiles%rowtype; place text; terms text[];
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into p from public.profiles where user_id = uid;
  place := public.jg_place(p.location);
  if place = '' then return jsonb_build_object('needsLocation', true, 'jobs', '[]'::jsonb); end if;
  select coalesce(array_agg(distinct lower(btrim(t))), '{}') into terms
    from unnest(coalesce(p.careers, '{}') || coalesce(p.interests, '{}') || coalesce(p.skills, '{}')) t where char_length(btrim(t)) between 3 and 40;
  return jsonb_build_object('needsLocation', false, 'location', p.location, 'jobs', coalesce((
    select jsonb_agg(to_jsonb(x) - 'score' order by x.score desc, x.posted desc nulls last) from (
      select l.id, l.title, l.company, l.location, l.remote, l.job_type as "type", l.salary, l.description, l.apply_url as "applyUrl", l.publisher, l.source,
        coalesce(l.posted_at, l.fetched_at) as posted,
        (select count(*) filter (where position(t in lower(l.title)) > 0) * 3 + count(*) filter (where position(t in lower(l.description)) > 0) from unnest(terms) t) as score
      from public.job_listings l
      where left(l.search_key, char_length(place) + 1) = place || '|'
        and l.fetched_at > now() - interval '21 days'
        and not exists (select 1 from public.job_swipes s where s.user_id = uid and s.listing_id = l.id)
      order by score desc, coalesce(l.posted_at, l.fetched_at) desc nulls last
      limit least(greatest(coalesce(lim, 20), 1), 40)
    ) x), '[]'::jsonb));
end $$;

create or replace function public.swipe_job(listing uuid, liked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); l public.job_listings%rowtype; fresh boolean; jid uuid;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if liked is null then raise exception 'Say save or skip' using errcode = '22023'; end if;
  select * into l from public.job_listings where id = listing;
  if not found then raise exception 'That job is no longer listed' using errcode = '22023'; end if;
  if (select count(*) from public.job_swipes s where s.user_id = uid and s.at > now() - interval '1 hour') >= 300 then
    raise exception 'That''s a lot of swiping. Take a short break.' using errcode = '22023';
  end if;
  insert into public.job_swipes (user_id, listing_id, liked) values (uid, listing, liked)
    on conflict (user_id, listing_id) do nothing returning true into fresh;
  if liked and coalesce(fresh, false) then
    if (select count(*) from public.jobs j where j.user_id = uid) < 500 then
      insert into public.jobs (user_id, title, company, location, url, posting, notes)
        values (uid, l.title, l.company, l.location, l.apply_url, left(l.description, 20000), 'Saved from Find jobs' || case when l.publisher <> '' then ' (found on ' || l.publisher || ')' else '' end)
        returning id into jid;
    end if;
  end if;
  return jsonb_build_object('saved', jid is not null, 'jobId', jid);
end $$;

revoke all on function public.jg_place(text), public.job_feed(integer), public.swipe_job(uuid, boolean) from public, anon;
grant execute on function public.jg_place(text), public.job_feed(integer), public.swipe_job(uuid, boolean) to authenticated;

create or replace function public.delete_my_account() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if not exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
    where a ->> 'method' in ('password', 'oauth') and (a ->> 'timestamp') ~ '^[0-9]+$' and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '5 minutes'
  ) then return jsonb_build_object('ok', false, 'why', 'fresh'); end if;
  if exists (select 1 from public.app_owners o where o.user_id = uid) then return jsonb_build_object('ok', false, 'why', 'owner'); end if;
  if exists (select 1 from public.plans p where p.user_id = uid and p.plan <> 'free' and p.stripe_subscription_id is not null) then
    return jsonb_build_object('ok', false, 'why', 'paid');
  end if;
  delete from auth.users where id = uid;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

create or replace function public.unswipe_job(listing uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  delete from public.job_swipes s where s.user_id = uid and s.listing_id = listing and s.at > now() - interval '10 minutes';
  return jsonb_build_object('undone', found);
end $$;
revoke all on function public.unswipe_job(uuid) from public, anon;
grant execute on function public.unswipe_job(uuid) to authenticated;

drop policy if exists "read own usage" on public.ai_usage;
create policy "read own usage" on public.ai_usage for select to authenticated using ((select auth.uid()) = user_id);

alter table public.job_listings add column if not exists logo_url text not null default '';
alter table public.job_listings add column if not exists company_site text not null default '';
alter table public.job_listings drop constraint if exists job_listings_logo_ok;
alter table public.job_listings add constraint job_listings_logo_ok check (logo_url = '' or (logo_url ~ '^https://' and char_length(logo_url) <= 1000));
alter table public.job_listings drop constraint if exists job_listings_site_ok;
alter table public.job_listings add constraint job_listings_site_ok check (company_site = '' or company_site ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$');

alter table public.jobs add column if not exists logo_url text not null default '';
alter table public.jobs add column if not exists company_site text not null default '';
alter table public.jobs drop constraint if exists jobs_logo_ok;
alter table public.jobs add constraint jobs_logo_ok check (logo_url = '' or (logo_url ~ '^https://' and char_length(logo_url) <= 1000));
alter table public.jobs drop constraint if exists jobs_site_ok;
alter table public.jobs add constraint jobs_site_ok check (company_site = '' or (char_length(company_site) <= 253 and company_site ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$'));

create or replace function public.job_feed(lim integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.profiles%rowtype; place text; terms text[];
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into p from public.profiles where user_id = uid;
  place := public.jg_place(p.location);
  if place = '' then return jsonb_build_object('needsLocation', true, 'jobs', '[]'::jsonb); end if;
  select coalesce(array_agg(distinct lower(btrim(t))), '{}') into terms
    from unnest(coalesce(p.careers, '{}') || coalesce(p.interests, '{}') || coalesce(p.skills, '{}')) t where char_length(btrim(t)) between 3 and 40;
  return jsonb_build_object('needsLocation', false, 'location', p.location, 'jobs', coalesce((
    select jsonb_agg(to_jsonb(x) - 'score' order by x.score desc, x.posted desc nulls last) from (
      select l.id, l.title, l.company, l.location, l.remote, l.job_type as "type", l.salary, l.description, l.apply_url as "applyUrl", l.publisher, l.source,
        l.logo_url as "logo", l.company_site as "site",
        coalesce(l.posted_at, l.fetched_at) as posted,
        (select count(*) filter (where position(t in lower(l.title)) > 0) * 3 + count(*) filter (where position(t in lower(l.description)) > 0) from unnest(terms) t) as score
      from public.job_listings l
      where left(l.search_key, char_length(place) + 1) = place || '|'
        and l.fetched_at > now() - interval '21 days'
        and not exists (select 1 from public.job_swipes s where s.user_id = uid and s.listing_id = l.id)
      order by score desc, coalesce(l.posted_at, l.fetched_at) desc nulls last
      limit least(greatest(coalesce(lim, 20), 1), 40)
    ) x), '[]'::jsonb));
end $$;

create or replace function public.swipe_job(listing uuid, liked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); l public.job_listings%rowtype; fresh boolean; jid uuid;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if liked is null then raise exception 'Say save or skip' using errcode = '22023'; end if;
  select * into l from public.job_listings where id = listing;
  if not found then raise exception 'That job is no longer listed' using errcode = '22023'; end if;
  if (select count(*) from public.job_swipes s where s.user_id = uid and s.at > now() - interval '1 hour') >= 300 then
    raise exception 'That''s a lot of swiping. Take a short break.' using errcode = '22023';
  end if;
  insert into public.job_swipes (user_id, listing_id, liked) values (uid, listing, liked)
    on conflict (user_id, listing_id) do nothing returning true into fresh;
  if liked and coalesce(fresh, false) then
    if (select count(*) from public.jobs j where j.user_id = uid) < 500 then
      insert into public.jobs (user_id, title, company, location, url, posting, notes, logo_url, company_site)
        values (uid, l.title, l.company, l.location, l.apply_url, left(l.description, 20000), 'Saved from Discover' || case when l.publisher <> '' then ' (found on ' || l.publisher || ')' else '' end,
          l.logo_url, l.company_site)
        returning id into jid;
    end if;
  end if;
  return jsonb_build_object('saved', jid is not null, 'jobId', jid);
end $$;

revoke all on function public.job_feed(integer), public.swipe_job(uuid, boolean) from public, anon;
grant execute on function public.job_feed(integer), public.swipe_job(uuid, boolean) to authenticated;

create or replace function public.jg_rx_escape(t text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(t, ''), '([][(){}.*+?^$|\\])', '\\\1', 'g');
$$;

create or replace function public.jg_terms_rx(terms text[]) returns text
language sql immutable set search_path = '' as $$
  select case when count(*) = 0 then null else '\m(?:' || string_agg(
      case when right(t, 1) = '*' then public.jg_rx_escape(left(t, -1)) else public.jg_rx_escape(t) || '(?:s|es)?\M' end, '|' order by t) || ')' end
  from (select distinct lower(btrim(x)) as t from unnest(coalesce(terms, '{}')) x where char_length(btrim(x)) between 2 and 40) s;
$$;

create or replace function public.jg_stopwords() returns text[]
language sql immutable set search_path = '' as $$
  select array['and','the','for','with','from','your','will','have','this','that','into','like','some','about','more','other',
    'job','jobs','work','working','career','careers','stuff','things','part','time','full','team','member','members','associate',
    'associates','hiring','needed','wanted','immediate','immediately','urgent','level','entry','position','positions','opening',
    'openings','shift','shifts','temporary','seasonal','summer','remote','hybrid','onsite','weekend','weekends','evening','evenings'];
$$;

create or replace function public.jg_label_rx(label text) returns text
language sql immutable set search_path = '' as $$
  select public.jg_terms_rx(array(select w from regexp_split_to_table(lower(coalesce(label, '')), '[^a-z0-9+#]+') w
    where char_length(w) >= 3 and w <> all (public.jg_stopwords())));
$$;

create table if not exists public.job_terms (
  label text primary key check (label = lower(label) and char_length(label) between 1 and 60),
  kind text not null check (kind in ('interest', 'career')),
  tag text not null check (char_length(tag) between 1 and 24),
  query text not null check (char_length(query) between 1 and 60),
  terms text[] not null,
  rx text not null
);
alter table public.job_terms enable row level security;
revoke all on table public.job_terms from anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant select on table public.job_terms to service_role; end if;
end $$;

insert into public.job_terms (label, kind, tag, query, terms, rx)
select v.label, v.kind, v.tag, v.query, v.terms, public.jg_terms_rx(v.terms) from (values
  ('tech and computers', 'interest', 'Tech', 'computer technician', array['technology','computer*','software','developer*','programm*','coding','help desk','helpdesk','it support','tech support','network*','electronics','web','geek squad']),
  ('healthcare', 'interest', 'Healthcare', 'medical assistant', array['medical','health*','hospital*','clinic*','patient*','nurs*','pharmac*','dental','caregiver*','cna','emt','phlebotom*']),
  ('art and design', 'interest', 'Art & design', 'graphic design', array['art','arts','artist*','design*','graphic*','creative','illustrat*','photograph*','studio','craft*']),
  ('business and money', 'interest', 'Business', 'bank teller', array['business','bank*','financ*','accounting','bookkeep*','teller*','marketing','office assistant*','administrative','receptionist*','clerk*']),
  ('retail and customer service', 'interest', 'Retail', 'retail sales associate', array['retail','store','stores','cashier*','sales associate*','customer service','customer*','merchandis*','stock*','shop']),
  ('food and restaurants', 'interest', 'Food', 'restaurant', array['restaurant*','food','barista*','coffee','cafe','cook','cooks','cooking','kitchen','server','servers','host','hosts','hostess*','dishwash*','baker*','bakery','baking','crew member*','chef*','catering','pizza','grill']),
  ('sports and fitness', 'interest', 'Sports', 'gym', array['sport*','fitness','gym','gyms','athletic*','coach*','lifeguard*','swim*','recreation','referee*','umpire*','golf','tennis','ymca']),
  ('kids and teaching', 'interest', 'Kids', 'childcare', array['child*','kid','kids','tutor*','teach*','camp counselor*','camp','school','daycare','babysit*','nanny','nannies','youth','education','classroom','after school','preschool']),
  ('building and trades', 'interest', 'Trades', 'construction helper', array['construct*','carpent*','electrician*','electrical','plumb*','hvac','weld*','laborer*','trade','trades','maintenance','helper*','apprentice*','handyman','install*']),
  ('science', 'interest', 'Science', 'lab assistant', array['lab','labs','laborator*','science*','scientif*','research*','chemist*','biolog*','environmental','stem','engineer*']),
  ('writing and media', 'interest', 'Writing & media', 'social media', array['writer*','writing','editor*','content creat*','social media','journalis*','blog*','copywrit*','video*','podcast*','media']),
  ('music and performing', 'interest', 'Music', 'music', array['music*','singer*','singing','performer*','performing','theater','theatre','actor*','acting','dance*','dancer*','audio','sound','entertainment','stage']),
  ('animals', 'interest', 'Animals', 'veterinary assistant', array['animal*','pet','pets','petsmart','petco','veterinar*','vet tech*','vet assistant*','kennel*','groom*','zoo','zoos','shelter*','dog*','cat','cats','aquarium*','wildlife','banfield']),
  ('outdoors and nature', 'interest', 'Outdoors', 'park aide', array['outdoor*','park','parks','nature','garden*','landscap*','environment*','forest*','wildlife','camp','conservation','trail*','farm*','ranger*','lawn']),
  ('law and government', 'interest', 'Law & government', 'government', array['law','legal','government','city of','county','state of','federal','paralegal*','court*','police','public service','firefight*','attorney*','office of']),
  ('cars and mechanics', 'interest', 'Cars', 'auto technician', array['automotive','auto','autos','auto parts','car','cars','car wash','vehicle*','mechanic*','tire*','lube','oil change','detailer*','detailing','dealership*']),
  ('travel and hospitality', 'interest', 'Hospitality', 'hotel front desk', array['hotel*','hospitality','resort*','travel*','tourism','front desk','guest*','airline*','airport*','event*','concierge*','housekeep*','valet*']),
  ('helping people', 'interest', 'Helping people', 'community center', array['nonprofit*','non-profit*','volunteer*','community','social','caregiver*','mentor*','outreach','counsel*','charity','food bank*','human services']),
  ('software developer', 'career', 'Software', 'junior software developer', array['software','developer*','programm*','coding','web developer*']),
  ('it support', 'career', 'IT support', 'it support help desk', array['it support','help desk','helpdesk','technical support','tech support','desktop support','computer*']),
  ('cybersecurity analyst', 'career', 'Cybersecurity', 'cybersecurity intern', array['cyber*','security analyst*','information security','soc analyst*']),
  ('game designer', 'career', 'Games', 'game tester', array['game','games','gaming','esports','video game*']),
  ('data analyst', 'career', 'Data', 'data entry', array['data','analyst*','excel','spreadsheet*']),
  ('nurse', 'career', 'Nursing', 'nursing assistant', array['nurs*','cna','patient care']),
  ('medical assistant', 'career', 'Medical', 'medical assistant', array['medical assistant*','medical','clinic*','patient*']),
  ('physical therapist', 'career', 'Physical therapy', 'physical therapy aide', array['physical therap*','rehab*','therapy aide*']),
  ('pharmacy technician', 'career', 'Pharmacy', 'pharmacy technician', array['pharmac*']),
  ('emt', 'career', 'EMT', 'emt', array['emt','emergency medical','paramedic*','ambulance']),
  ('graphic designer', 'career', 'Design', 'graphic design intern', array['graphic*','design*']),
  ('animator', 'career', 'Animation', 'animation', array['animat*','motion graphic*']),
  ('ux designer', 'career', 'UX design', 'ux design intern', array['ux','ui','user experience','product design*']),
  ('photographer', 'career', 'Photography', 'photography assistant', array['photo*','camera*','studio']),
  ('interior designer', 'career', 'Interior design', 'interior design assistant', array['interior*','furniture','decor','home design']),
  ('accountant', 'career', 'Accounting', 'accounting clerk', array['accounting','accountant*','bookkeep*','payroll','tax']),
  ('marketing specialist', 'career', 'Marketing', 'marketing assistant', array['marketing','brand*','promot*','advertis*']),
  ('business owner', 'career', 'Business', 'business assistant', array['business','entrepreneur*','startup*','small business']),
  ('financial analyst', 'career', 'Finance', 'finance intern', array['financ*','bank*','teller*','investment*']),
  ('real estate agent', 'career', 'Real estate', 'real estate assistant', array['real estate','leasing','property','properties','realty']),
  ('store manager', 'career', 'Retail', 'retail associate', array['retail','store','stores','shift lead*','key holder*']),
  ('sales associate', 'career', 'Sales', 'sales associate', array['sales associate*','sales','cashier*','retail']),
  ('customer success rep', 'career', 'Customer service', 'customer service representative', array['customer service','customer success','customer support','call center','representative*']),
  ('chef', 'career', 'Cooking', 'line cook', array['cook','cooks','cooking','chef*','kitchen','culinary','prep']),
  ('restaurant manager', 'career', 'Restaurants', 'restaurant host', array['restaurant*','host','hosts','hostess*','server','servers','food service']),
  ('barista', 'career', 'Coffee', 'barista', array['barista*','coffee','cafe','starbucks']),
  ('baker', 'career', 'Baking', 'bakery', array['baker*','bakery','baking','pastry','pastries']),
  ('personal trainer', 'career', 'Fitness', 'gym front desk', array['fitness','gym','gyms','trainer*','personal train*']),
  ('coach', 'career', 'Coaching', 'youth sports coach', array['coach*','sports','athletic*']),
  ('athletic trainer', 'career', 'Athletics', 'athletic trainer aide', array['athletic*','sports medicine','trainer*']),
  ('sports marketer', 'career', 'Sports marketing', 'sports marketing intern', array['sports','marketing','event*']),
  ('teacher', 'career', 'Teaching', 'teacher assistant', array['teach*','classroom','education','school','schools']),
  ('childcare worker', 'career', 'Childcare', 'childcare', array['child*','daycare','babysit*','nanny','nannies','kid','kids','preschool']),
  ('tutor', 'career', 'Tutoring', 'tutor', array['tutor*','homework','learning center*']),
  ('school counselor', 'career', 'Counseling', 'camp counselor', array['counsel*','mentor*','youth']),
  ('electrician', 'career', 'Electrical', 'electrician helper', array['electrician*','electrical']),
  ('plumber', 'career', 'Plumbing', 'plumber helper', array['plumb*']),
  ('hvac technician', 'career', 'HVAC', 'hvac helper', array['hvac','heating','air conditioning']),
  ('carpenter', 'career', 'Carpentry', 'carpenter helper', array['carpent*','woodwork*','framing','construction']),
  ('welder', 'career', 'Welding', 'welder helper', array['weld*','fabricat*']),
  ('lab technician', 'career', 'Lab work', 'lab assistant', array['lab','labs','laborator*']),
  ('engineer', 'career', 'Engineering', 'engineering intern', array['engineer*','cad','drafting']),
  ('environmental scientist', 'career', 'Environment', 'environmental technician', array['environment*','sustainab*','conservation','recycl*']),
  ('researcher', 'career', 'Research', 'research assistant', array['research*']),
  ('journalist', 'career', 'Journalism', 'journalism intern', array['journalis*','reporter*','news*','writer*']),
  ('content creator', 'career', 'Content', 'content creator', array['content','creator*','social media','video*']),
  ('social media manager', 'career', 'Social media', 'social media assistant', array['social media','instagram','tiktok']),
  ('video editor', 'career', 'Video', 'video editor', array['video*','film*','editing','editor*']),
  ('musician', 'career', 'Music', 'music store', array['music*','musician*','instrument*']),
  ('sound engineer', 'career', 'Audio', 'audio technician', array['audio','sound','av technician*']),
  ('actor', 'career', 'Acting', 'theater', array['actor*','acting','theater','theatre','drama','performer*']),
  ('music teacher', 'career', 'Music teaching', 'music instructor', array['music*','lesson*','instructor*']),
  ('veterinarian', 'career', 'Vet', 'veterinary assistant', array['veterinar*','animal hospital*','vet clinic*','animal*']),
  ('vet tech', 'career', 'Vet tech', 'vet tech assistant', array['vet tech*','veterinar*','vet assistant*','animal*']),
  ('dog trainer', 'career', 'Dogs', 'dog daycare', array['dog*','canine','kennel*','pet','pets']),
  ('zookeeper', 'career', 'Zoo', 'zoo', array['zoo','zoos','aquarium*','wildlife','animal*']),
  ('park ranger', 'career', 'Parks', 'park aide', array['park','parks','ranger*','recreation','trail*']),
  ('marine biologist', 'career', 'Marine life', 'aquarium', array['marine','aquarium*','ocean*','beach*','coastal']),
  ('landscaper', 'career', 'Landscaping', 'landscaping', array['landscap*','lawn','garden*','grounds']),
  ('lawyer', 'career', 'Law', 'law office assistant', array['law','legal','attorney*','law firm*']),
  ('paralegal', 'career', 'Legal', 'legal assistant', array['paralegal*','legal','law firm*']),
  ('police officer', 'career', 'Public safety', 'police explorer', array['police','law enforcement','security officer*','public safety']),
  ('firefighter', 'career', 'Fire service', 'fire department', array['fire','firefight*','rescue']),
  ('auto technician', 'career', 'Auto', 'auto technician', array['automotive','auto','mechanic*','tire*','lube','oil change']),
  ('mechanical engineer', 'career', 'Mechanical', 'mechanical engineering intern', array['mechanical','engineer*','machin*']),
  ('hotel manager', 'career', 'Hotels', 'hotel front desk', array['hotel*','front desk','hospitality','resort*']),
  ('flight attendant', 'career', 'Airlines', 'airline', array['airline*','airport*','flight*','aviation']),
  ('event planner', 'career', 'Events', 'event staff', array['event*','wedding*','banquet*','catering']),
  ('social worker', 'career', 'Social work', 'community center', array['social work*','case aide*','community','human services']),
  ('therapist', 'career', 'Therapy', 'behavior technician', array['therap*','behavior technician*','rbt','mental health']),
  ('nonprofit coordinator', 'career', 'Nonprofit', 'nonprofit', array['nonprofit*','non-profit*','volunteer*','foundation','charity']),
  ('nursing', 'career', 'Nursing', 'nursing assistant', array['nurs*','cna','patient care']),
  ('engineering', 'interest', 'Engineering', 'engineering intern', array['engineer*','cad','drafting','technical']),
  ('coding', 'interest', 'Coding', 'junior software developer', array['software','developer*','programm*','coding','web']),
  ('programming', 'interest', 'Coding', 'junior software developer', array['software','developer*','programm*','coding','web']),
  ('computer science', 'interest', 'Tech', 'computer technician', array['software','developer*','programm*','computer*','it support']),
  ('medicine', 'interest', 'Healthcare', 'medical assistant', array['medical','health*','hospital*','clinic*','patient*']),
  ('cooking', 'interest', 'Cooking', 'line cook', array['cook','cooks','cooking','chef*','kitchen','culinary']),
  ('gaming', 'interest', 'Games', 'game tester', array['game','games','gaming','esports']),
  ('fashion', 'interest', 'Fashion', 'clothing store', array['fashion','clothing','apparel','boutique*','stylist*']),
  ('marketing', 'interest', 'Marketing', 'marketing assistant', array['marketing','brand*','promot*','advertis*','social media'])
) as v(label, kind, tag, query, terms)
on conflict (label) do update set kind = excluded.kind, tag = excluded.tag, query = excluded.query, terms = excluded.terms, rx = excluded.rx;

create or replace function public.job_queries(labels text[]) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(q order by o), '{}') from (
    select q, min(o) as o from (
      select coalesce(t.query, nullif(left(btrim(regexp_replace(regexp_replace(lower(u.label), '[^a-z0-9 &+-]+', ' ', 'g'), '\s+', ' ', 'g')), 60), '')) as q, u.o
      from unnest(coalesce(labels, '{}')) with ordinality as u(label, o)
      left join public.job_terms t on t.label = lower(btrim(u.label))
      where u.o <= 30 and char_length(btrim(coalesce(u.label, ''))) between 1 and 60
    ) a where q is not null group by q order by min(o) limit 6
  ) b;
$$;

revoke all on function public.jg_rx_escape(text), public.jg_terms_rx(text[]), public.jg_stopwords(), public.jg_label_rx(text), public.job_queries(text[]) from public, anon;
revoke all on function public.jg_rx_escape(text), public.jg_terms_rx(text[]), public.jg_stopwords(), public.jg_label_rx(text), public.job_queries(text[]) from authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.job_queries(text[]), public.jg_terms_rx(text[]), public.jg_rx_escape(text), public.jg_stopwords(), public.jg_label_rx(text) to service_role;
  end if;
end $$;

create or replace function public.jg_plan(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when p.plan in ('plus', 'pro') then p.plan
                when p.trial_plan in ('plus', 'pro') and p.trial_ends_at > now() then p.trial_plan end
    from public.plans p where p.user_id = uid), 'free');
$$;
revoke all on function public.jg_plan(uuid) from public, anon, authenticated;

create or replace function public.jg_daily_cards(plan text) returns integer
language sql immutable set search_path = '' as $$
  select case plan when 'pro' then null when 'plus' then 150 else 25 end;
$$;

create table if not exists public.swipe_days (
  user_id uuid primary key references auth.users on delete cascade,
  day_start timestamptz not null default now(),
  used integer not null default 0 check (used >= 0)
);
alter table public.swipe_days enable row level security;
revoke all on table public.swipe_days from anon, authenticated;

create or replace function public.jg_cards_left(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare plan text := public.jg_plan(uid); cap integer := public.jg_daily_cards(plan); d public.swipe_days%rowtype;
begin
  if cap is null then return jsonb_build_object('plan', plan, 'limit', null, 'left', null, 'resetAt', null); end if;
  select * into d from public.swipe_days where user_id = uid;
  if not found or d.day_start <= now() - interval '24 hours' then
    return jsonb_build_object('plan', plan, 'limit', cap, 'left', cap, 'resetAt', null);
  end if;
  return jsonb_build_object('plan', plan, 'limit', cap, 'left', greatest(cap - d.used, 0), 'resetAt', d.day_start + interval '24 hours');
end $$;
revoke all on function public.jg_cards_left(uuid) from public, anon, authenticated;

create or replace function public.job_feed(lim integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); p public.profiles%rowtype; place text; allow jsonb; n integer;
  lf text; st text; gl text; sks text[]; liked text[]; skipped text[];
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into p from public.profiles where user_id = uid;
  place := public.jg_place(p.location);
  allow := public.jg_cards_left(uid);
  if place = '' then return jsonb_build_object('needsLocation', true, 'jobs', '[]'::jsonb, 'allowance', allow); end if;
  n := least(greatest(coalesce(lim, 20), 1), 40, coalesce((allow->>'left')::integer, 40));
  if n <= 0 then return jsonb_build_object('needsLocation', false, 'location', p.location, 'jobs', '[]'::jsonb, 'allowance', allow); end if;
  lf := lower(array_to_string(coalesce(p.looking_for, '{}'), ' | '));
  st := coalesce(p.stage, '');
  gl := lower(array_to_string(coalesce(p.goals, '{}'), ' | '));
  select coalesce(array_agg(distinct lower(btrim(t))), '{}') into sks
    from unnest(coalesce(p.skills, '{}')) t where char_length(btrim(t)) between 3 and 40;
  select coalesce(array_agg(z.w) filter (where z.yes > 0 and z.nope = 0), '{}'), coalesce(array_agg(z.w) filter (where z.nope > 0 and z.yes = 0), '{}')
    into liked, skipped from (
      select ww.w, count(*) filter (where s.liked) as yes, count(*) filter (where not s.liked) as nope
      from public.job_swipes s join public.job_listings l on l.id = s.listing_id
      cross join lateral regexp_split_to_table(lower(l.title), '[^a-z0-9]+') as ww(w)
      where s.user_id = uid and s.at > now() - interval '90 days' and char_length(ww.w) between 3 and 30 and ww.w <> all (public.jg_stopwords())
      group by ww.w order by count(*) desc limit 40
    ) z;

  return jsonb_build_object('needsLocation', false, 'location', p.location, 'allowance', allow, 'jobs', coalesce((
    with lab as materialized (
      select row_number() over (order by y.k, y.o) as ord, y.tag, y.rx, y.wt from (
        select coalesce(t.tag, left(initcap(btrim(v.label)), 24)) as tag, coalesce(t.rx, public.jg_label_rx(v.label)) as rx, v.wt, v.k, v.o
        from (select c.label, 1.2 as wt, 0 as k, c.o from unnest(coalesce(p.careers, '{}')) with ordinality as c(label, o)
              union all select i.label, 1.0, 1, i.o from unnest(coalesce(p.interests, '{}')) with ordinality as i(label, o)) v
        left join public.job_terms t on t.label = lower(btrim(v.label))
      ) y where y.rx is not null order by y.k, y.o limit 16
    ),
    cand as materialized (
      select l.id, l.title, l.company, l.location, l.remote, l.job_type, l.salary, l.description, l.apply_url, l.publisher, l.source, l.logo_url, l.company_site,
        coalesce(l.posted_at, l.fetched_at) as pdate, lower(l.title) as lt, lower(left(l.description, 1500)) as ld
      from public.job_listings l
      where left(l.search_key, char_length(place) + 1) = place || '|'
        and l.fetched_at > now() - interval '21 days'
        and not exists (select 1 from public.job_swipes s where s.user_id = uid and s.listing_id = l.id)
    ),
    m as materialized (
      select h.id, least(60, sum(h.pts))::int as pts, array_agg(h.tag order by h.pts desc, h.ord) filter (where h.pts > 0) as tags
      from (select c.id, b.tag, b.ord, case when c.lt ~ b.rx then 30 * b.wt when c.ld ~ b.rx then 15 * b.wt else 0 end as pts from cand c cross join lab b) h
      group by h.id
    ),
    s as (
      select c.*, coalesce(m.pts, 0) as ip, coalesce(m.tags, '{}') as tags,
        case when lf like '%part%' and (c.job_type ilike 'part%' or c.lt ~ '\mpart[- ]?time') then 'Part-time'
             when lf like '%intern%' and (c.job_type ilike 'intern%' or c.lt ~ '\mintern') then 'Internship'
             when lf like '%summer%' and (c.lt ~ '\m(summer|seasonal)' or c.ld ~ '\m(summer|seasonal)') then 'Summer'
             when lf like '%volunt%' and c.lt ~ '\mvolunteer' then 'Volunteer'
             when lf like '%full%' and c.job_type ilike 'full%' then 'Full-time' end as kind_tag,
        (lf ~ '(part|summer|intern)' and lf not like '%full%' and c.job_type ilike 'full%' and c.lt !~ '\m(part[- ]?time|intern)') as kind_clash,
        (c.lt ~ '\m(senior|sr|manager|director|supervisor|lead|principal|head|vp|vice president|chief|executive)\M') as senior,
        coalesce((regexp_match(c.ld, '(\d{1,2})\s*\+?\s*(?:(?:-|to)\s*\d{1,2}\s*)?years?\s+(?:of\s+)?(?:[a-z-]+\s+){0,3}experience'))[1]::int, 0) as yrs,
        (c.ld ~ '((bachelor|master|associate)''?s|college) degree (is )?required|degree required|must (have|hold) an? (valid )?(license|degree)|\mlicensed\M|\m(rn|lpn|cdl)\M') as degree,
        ((c.lt || ' ' || c.ld) ~ '(no (prior )?experience|will train|training provided|paid training)') as noexp,
        ((c.lt || ' ' || c.ld) ~ '(entry[- ]level|first job|\mteens?\M|\m16\+|16 (years|or older)|high school|\mstudents?\M)') as entry,
        (select count(*) from unnest(sks) k where position(k in c.lt) > 0)::int * 6 + (select count(*) from unnest(sks) k where position(k in c.ld) > 0)::int * 3 as skp,
        (select count(*) from unnest(liked) w where c.lt ~ ('\m' || w || '\M'))::int as yes,
        (select count(*) from unnest(skipped) w where c.lt ~ ('\m' || w || '\M'))::int as nope
      from cand c left join m on m.id = c.id
    ),
    r as (
      select s.*,
        (case when s.senior then (case st when 'high_school' then -45 when 'college' then -25 when 'graduated' then -10 else -15 end) else 0 end)
        + (case when s.yrs >= 3 then (case st when 'high_school' then -35 when 'college' then -18 when 'graduated' then (case when s.yrs >= 5 then -10 else 0 end) else -12 end)
                when s.yrs between 1 and 2 and st = 'high_school' then -8 else 0 end)
        + (case when s.degree then (case st when 'high_school' then -30 when 'college' then -8 when 'graduated' then 0 else -10 end) else 0 end)
        + (case when (s.noexp or s.entry) and not s.senior then (case st when 'high_school' then 15 when 'college' then 10 when 'graduated' then 5 else 8 end) else 0 end) as lvl,
        case when s.kind_tag is not null then 15 when s.kind_clash then -12 else 0 end as kp,
        (case when gl like '%flexib%' and (s.lt || ' ' || s.ld) ~ 'flexib' then 5 else 0 end
         + case when gl like '%money%' and s.salary <> '' then 5 else 0 end
         + case when (gl like '%experience%' or gl like '%learn%') and (s.noexp or s.entry or s.ld ~ '\m(train|mentor|learn)') then 3 else 0 end
         + case when gl like '%college%' and s.ld ~ '(tuition|scholarship)' then 5 else 0 end) as gp,
        case when gl like '%flexib%' and (s.lt || ' ' || s.ld) ~ 'flexib' then 'Flexible hours'
             when gl like '%college%' and s.ld ~ '(tuition|scholarship)' then 'Tuition help'
             when gl like '%money%' and s.salary <> '' then 'Pay listed' end as goal_tag,
        case when s.senior or s.degree or s.yrs >= 3 then null when s.noexp then 'No experience needed' when s.entry then 'Entry level' end as lvl_tag,
        least(12, s.skp) + least(12, s.yes * 4) - least(9, s.nope * 3) as hp,
        case when s.pdate > now() - interval '3 days' then 6 when s.pdate > now() - interval '7 days' then 4 when s.pdate > now() - interval '14 days' then 2 else 0 end as fresh
      from s
    ),
    d as (
      select r.*, r.ip + r.kp + r.lvl + r.gp + r.hp as rel,
        r.ip + r.kp + r.lvl + r.gp + r.hp + r.fresh
          - 8 * (row_number() over (partition by coalesce(nullif(lower(btrim(r.company)), ''), r.id::text) order by r.ip + r.kp + r.lvl + r.gp + r.hp + r.fresh desc, r.pdate desc) - 1) as score
      from r
    ),
    top as (select * from d order by d.score desc, d.pdate desc nulls last limit n)
    select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'company', t.company, 'location', t.location, 'remote', t.remote,
        'type', t.job_type, 'salary', t.salary, 'description', t.description, 'applyUrl', t.apply_url, 'publisher', t.publisher,
        'source', t.source, 'logo', t.logo_url, 'site', t.company_site, 'posted', t.pdate,
        'fit', least(100, greatest(0, round(t.rel * 100.0 / 90)))::int,
        'why', (select coalesce(jsonb_agg(q.x order by q.n), '[]'::jsonb) from (
                  select u.x, min(u.n) as n from unnest(t.tags[1:2] || array[t.kind_tag, t.lvl_tag, t.goal_tag]) with ordinality as u(x, n)
                  where u.x is not null group by u.x order by min(u.n) limit 3) q))
      order by t.score desc, t.pdate desc nulls last)
    from top t
  ), '[]'::jsonb));
end $$;

create or replace function public.swipe_job(listing uuid, liked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); l public.job_listings%rowtype; fresh boolean; jid uuid; cap integer; d public.swipe_days%rowtype;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if liked is null then raise exception 'Say save or skip' using errcode = '22023'; end if;
  select * into l from public.job_listings where id = listing;
  if not found then raise exception 'That job is no longer listed' using errcode = '22023'; end if;
  if exists (select 1 from public.job_swipes s where s.user_id = uid and s.listing_id = listing) then
    return jsonb_build_object('saved', false, 'jobId', null, 'allowance', public.jg_cards_left(uid));
  end if;
  if (select count(*) from public.job_swipes s where s.user_id = uid and s.at > now() - interval '1 hour') >= 300 then
    raise exception 'That''s a lot of swiping. Take a short break.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jg-swipe:' || uid::text, 0));
  cap := public.jg_daily_cards(public.jg_plan(uid));
  if cap is not null then
    insert into public.swipe_days (user_id) values (uid) on conflict (user_id) do nothing;
    select * into d from public.swipe_days where user_id = uid for update;
    if d.day_start <= now() - interval '24 hours' or d.used = 0 then
      update public.swipe_days set day_start = now(), used = 0 where user_id = uid returning * into d;
    end if;
    if d.used >= cap then
      return jsonb_build_object('saved', false, 'out', true, 'allowance', public.jg_cards_left(uid));
    end if;
    update public.swipe_days set used = used + 1 where user_id = uid;
  end if;
  insert into public.job_swipes (user_id, listing_id, liked) values (uid, listing, liked)
    on conflict (user_id, listing_id) do nothing returning true into fresh;
  if liked and coalesce(fresh, false) then
    if (select count(*) from public.jobs j where j.user_id = uid) < 500 then
      insert into public.jobs (user_id, title, company, location, url, posting, notes, logo_url, company_site)
        values (uid, l.title, l.company, l.location, l.apply_url, left(l.description, 20000), 'Saved from Discover' || case when l.publisher <> '' then ' (found on ' || l.publisher || ')' else '' end,
          l.logo_url, l.company_site)
        returning id into jid;
    end if;
  end if;
  return jsonb_build_object('saved', jid is not null, 'jobId', jid, 'allowance', public.jg_cards_left(uid));
end $$;

drop function if exists public.unswipe_job(uuid);
create or replace function public.unswipe_job(listing uuid, job uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sw public.job_swipes%rowtype; link text; removed boolean := false;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  delete from public.job_swipes s where s.user_id = uid and s.listing_id = listing and s.at > now() - interval '15 minutes' returning * into sw;
  if not found then return jsonb_build_object('undone', false, 'jobRemoved', false, 'allowance', public.jg_cards_left(uid)); end if;
  update public.swipe_days set used = greatest(used - 1, 0) where user_id = uid and day_start <= sw.at and day_start > now() - interval '24 hours';
  if sw.liked and job is not null then
    select l.apply_url into link from public.job_listings l where l.id = listing;
    delete from public.jobs j where j.id = job and j.user_id = uid and j.status = 'saved'
      and j.created_at > now() - interval '15 minutes' and coalesce(j.url, '') = coalesce(link, '')
      and not exists (select 1 from public.applications a where a.job_id = j.id and a.status in ('ready', 'applied'));
    removed := found;
  end if;
  return jsonb_build_object('undone', true, 'jobRemoved', removed, 'allowance', public.jg_cards_left(uid));
end $$;

create or replace function public.use_credit(k text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  plan text;
  chat5 int; gold5 int; perday int;
  n int; first_at timestamptz;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if k is null or k not in ('tin', 'iron', 'gold', 'memory', 'file') then raise exception 'Unknown kind' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('jg-credit:' || uid::text, 0));
  plan := public.jg_plan(uid);
  if plan = 'pro' then chat5 := null; gold5 := 60; perday := 1000;
  elsif plan = 'plus' then chat5 := null; gold5 := 20; perday := 1000;
  else chat5 := null; gold5 := 3; perday := 20;
  end if;
  if k = 'memory' then
    select count(*) into n from public.ai_usage u where u.user_id = uid and u.kind = 'memory' and u.created_at > now() - interval '1 hour';
    if n >= 40 then return jsonb_build_object('ok', false, 'which', 'memory', 'plan', plan, 'limit', 40); end if;
  elsif k = 'file' then
    if plan = 'free' then
      select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind = 'file' and u.created_at > now() - interval '24 hours';
      if n >= 5 then return jsonb_build_object('ok', false, 'which', 'fileday', 'plan', plan, 'limit', 5, 'resetAt', first_at + interval '24 hours'); end if;
    end if;
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind = 'file' and u.created_at > now() - interval '1 hour';
    if n >= 20 then return jsonb_build_object('ok', false, 'which', 'file', 'plan', plan, 'limit', 20, 'resetAt', first_at + interval '1 hour'); end if;
  else
    if k = 'gold' then
      select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind = 'gold' and u.created_at > now() - interval '5 hours';
      if n >= gold5 then return jsonb_build_object('ok', false, 'which', 'gold5h', 'plan', plan, 'limit', gold5, 'resetAt', first_at + interval '5 hours'); end if;
    end if;
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind in ('tin', 'iron', 'gold') and u.created_at > now() - interval '24 hours';
    if n >= perday then return jsonb_build_object('ok', false, 'which', 'day', 'plan', plan, 'limit', perday, 'resetAt', first_at + interval '24 hours'); end if;
  end if;
  insert into public.ai_usage (user_id, kind) values (uid, k);
  return jsonb_build_object('ok', true, 'plan', plan);
end $$;

create or replace function public.my_allowance() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); plan text; used int; first_at timestamptz;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  plan := public.jg_plan(uid);
  select count(*), min(u.created_at) into used, first_at from public.ai_usage u where u.user_id = uid and u.kind in ('tin', 'iron', 'gold') and u.created_at > now() - interval '24 hours';
  return jsonb_build_object('plan', plan, 'cards', public.jg_cards_left(uid),
    'week', (select jsonb_build_object('swiped', count(*), 'saved', count(*) filter (where s.liked)) from public.job_swipes s where s.user_id = uid and s.at > now() - interval '7 days'),
    'messages', case when plan = 'free' then jsonb_build_object('limit', 20, 'left', greatest(20 - used, 0), 'resetAt', case when used > 0 then first_at + interval '24 hours' end) else null end);
end $$;

revoke all on function public.job_feed(integer), public.swipe_job(uuid, boolean), public.unswipe_job(uuid, uuid), public.use_credit(text), public.my_allowance() from public, anon;
grant execute on function public.job_feed(integer), public.swipe_job(uuid, boolean), public.unswipe_job(uuid, uuid), public.use_credit(text), public.my_allowance() to authenticated;

alter table public.conversations add column if not exists summary text not null default '';
alter table public.conversations add column if not exists keywords text[] not null default '{}';
alter table public.conversations add column if not exists renamed boolean not null default false;
alter table public.conversations add column if not exists digest text not null default '';
alter table public.conversations add column if not exists digest_upto bigint not null default 0;

alter table public.messages add column if not exists tier text check (tier is null or tier in ('tin', 'iron', 'gold'));
alter table public.messages add column if not exists stopped boolean not null default false;
alter table public.messages add column if not exists edited_at timestamptz;

create or replace function public.branch_conversation(src uuid, upto bigint)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nid uuid;
  t text;
begin
  select c.title into t from public.conversations c where c.id = src and c.user_id = (select auth.uid());
  if t is null then raise exception 'Chat not found' using errcode = 'P0002'; end if;
  insert into public.conversations (title, summary, keywords, renamed)
    select left(t, 50) || ' (branch)', c.summary, c.keywords, true from public.conversations c where c.id = src
    returning id into nid;
  insert into public.messages (conversation_id, role, content, created_at, tier, stopped)
    select nid, m.role, m.content, m.created_at, m.tier, m.stopped
    from public.messages m where m.conversation_id = src and m.id <= upto order by m.id;
  return nid;
end $$;

create or replace function public.truncate_conversation(conv uuid, after_id bigint)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  delete from public.messages m where m.conversation_id = conv and m.id > after_id;
  get diagnostics n = row_count;
  update public.conversations c set digest = '', digest_upto = 0, updated_at = now()
    where c.id = conv and c.digest_upto >= after_id;
  return n;
end $$;

revoke all on function public.branch_conversation(uuid, bigint) from public, anon;
revoke all on function public.truncate_conversation(uuid, bigint) from public, anon;
grant execute on function public.branch_conversation(uuid, bigint) to authenticated;
grant execute on function public.truncate_conversation(uuid, bigint) to authenticated;

alter table public.profiles add column if not exists avatar text;
alter table public.profiles drop constraint if exists profiles_avatar_ok;
alter table public.profiles add constraint profiles_avatar_ok check (
  avatar is null or (length(avatar) <= 150000 and avatar ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$')
);

commit;
