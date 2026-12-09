-- JobGoblin: undo a Find jobs swipe, for up to 15 minutes.
-- Removes the student's own swipe so the listing shows again. If that swipe saved the job, the saved job is removed
-- too, but only while it is untouched: still "saved", made in the last 15 minutes, from this listing, and with no
-- application ready or sent.

create or replace function public.unswipe_job(listing uuid, job uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sw public.job_swipes%rowtype; link text; removed boolean := false;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  delete from public.job_swipes s where s.user_id = uid and s.listing_id = listing and s.at > now() - interval '15 minutes' returning * into sw;
  if not found then return jsonb_build_object('undone', false); end if;
  if sw.liked and job is not null then
    select l.apply_url into link from public.job_listings l where l.id = listing;
    delete from public.jobs j where j.id = job and j.user_id = uid and j.status = 'saved'
      and j.created_at > now() - interval '15 minutes' and j.url = coalesce(link, '')
      and not exists (select 1 from public.applications a where a.job_id = j.id and a.status in ('ready', 'applied'));
    removed := found;
  end if;
  return jsonb_build_object('undone', true, 'jobRemoved', removed);
end $$;

revoke all on function public.unswipe_job(uuid, uuid) from public, anon;
grant execute on function public.unswipe_job(uuid, uuid) to authenticated;
