-- JobGoblin: owners and the free-trial switch, run by the database itself (nothing to set in Vercel).
-- Run once in Supabase (SQL Editor → New query → paste → Run). Running it again is safe.
--
-- Turn the free trial on or off from the backend: Table Editor → app_settings → tick or untick "trial_on".
-- Owners can also flip it from the Owner tools card on their JobGoblin dashboard.

-- 1. Owners: accounts that can see owner tools and try payments in Stripe test mode.
--    Add someone: insert into public.app_owners (user_id) select id from auth.users where email = 'them@example.com';
create table if not exists public.app_owners (
  user_id uuid primary key references auth.users on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.app_owners enable row level security;
revoke all on table public.app_owners from anon, authenticated;

-- 2. A plain on/off switch for the trial. Switching it on starts the clock: only accounts made after that get a trial.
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

-- 3. A new student claims their trial. Runs with the database's own rights, so it checks everything itself:
--    trial switched on, account made after it was switched on, no paid plan, and no trial before.
create or replace function public.claim_trial() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.app_settings%rowtype;
  made timestamptz;
  ends timestamptz;
begin
  if uid is null then return jsonb_build_object('granted', false); end if;
  select * into s from public.app_settings where id = 1;
  if not found or not s.trial_on or s.trial_since is null then return jsonb_build_object('granted', false); end if;
  select created_at into made from auth.users where id = uid;
  if made is null or made < s.trial_since then return jsonb_build_object('granted', false); end if;
  if exists (select 1 from public.plans p where p.user_id = uid and (p.plan <> 'free' or p.trial_ends_at is not null)) then
    return jsonb_build_object('granted', false);
  end if;
  ends := now() + make_interval(days => s.trial_days);
  insert into public.plans (user_id, trial_plan, trial_ends_at, updated_at) values (uid, s.trial_plan, ends, now())
    on conflict (user_id) do update set trial_plan = excluded.trial_plan, trial_ends_at = excluded.trial_ends_at, updated_at = now()
    where public.plans.plan = 'free' and public.plans.trial_ends_at is null;
  return jsonb_build_object('granted', true, 'plan', s.trial_plan, 'days', s.trial_days, 'endsAt', ends);
end $$;

-- 4. Owner tools: read the switch and a few counts, and change the switch. Students get { owner: false }.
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

-- Only signed-in students can call these (each one checks who is asking).
revoke all on function public.claim_trial() from public, anon;
revoke all on function public.owner_settings() from public, anon;
revoke all on function public.set_trial(boolean, integer, text) from public, anon;
grant execute on function public.claim_trial() to authenticated;
grant execute on function public.owner_settings() to authenticated;
grant execute on function public.set_trial(boolean, integer, text) to authenticated;
