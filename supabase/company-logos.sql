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
