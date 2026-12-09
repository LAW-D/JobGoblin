-- JobGoblin: offer the free trial to every student who hasn't had one, not only accounts made after it was switched on.
-- Still one trial per account, never for someone who has paid, and only while the owner has the trial switched on.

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

-- Read-only: can this student start a free trial right now? Used to show the "Try Pro free" button.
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

revoke all on function public.claim_trial(), public.trial_offer() from public, anon;
grant execute on function public.claim_trial(), public.trial_offer() to authenticated;
