-- JobGoblin: changing the free trial needs a fresh 6-digit code from the owner's authenticator app.
-- The code is checked by Supabase Auth. This function only accepts a login that passed that check
-- in the last 10 minutes, so a stolen password alone can't flip the trial from the site.

-- Did this login pass an authenticator-app check recently?
create or replace function public.fresh_two_factor() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
    where a ->> 'method' = 'totp' and (a ->> 'timestamp') ~ '^[0-9]+$'
      and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '10 minutes');
$$;
revoke all on function public.fresh_two_factor() from public, anon;
grant execute on function public.fresh_two_factor() to authenticated;

-- Owner tools also report whether an authenticator app is set up.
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
