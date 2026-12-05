-- JobGoblin: admins the owner invites, and trial changes that need the owner's approval.
--   1. The owner makes an invite link. Whoever opens it (logged in) asks to become an admin.
--   2. The owner approves or denies that person (with an authenticator code).
--   3. An approved admin can ASK to turn the free trial on or off. Nothing changes until the owner approves
--      that request too (again with an authenticator code).
-- Students can't read or write any of these tables directly; everything goes through the functions below.

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  notified_at timestamptz
);
create table if not exists public.admin_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,           -- only a fingerprint of the link is stored, never the link itself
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

-- Owner: make a one-time invite link (good for 7 days). Returns the secret part of the link once.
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

-- Anyone logged in with a valid invite link: ask to become an admin. The owner still has to approve.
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

-- What the logged-in person sees about their own admin role (and, if approved, the trial switch).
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

-- Approved admin: ask the owner to turn the trial on or off. Changes nothing by itself.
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

-- Owner: everything waiting for a decision, plus the current admins.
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

-- Owner (with a fresh authenticator code): approve or deny a person. Deny also removes an existing admin.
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

-- Owner (with a fresh authenticator code): approve or deny one trial request. Approving applies it.
create or replace function public.decide_trial_request(request uuid, approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.trial_requests%rowtype;
begin
  if not public.jg_is_owner() then raise exception 'Only the site owner can approve trial changes' using errcode = '42501'; end if;
  if not public.fresh_two_factor() then raise exception 'Enter the code from your authenticator app' using errcode = 'JG2FA'; end if;
  select * into r from public.trial_requests t where t.id = request and t.status = 'pending' for update;
  if not found then raise exception 'That request was already answered or cancelled' using errcode = '22023'; end if;
  if coalesce(approve, false) then
    -- the person must still be an approved admin at the moment of approval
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
