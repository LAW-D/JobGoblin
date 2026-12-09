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
