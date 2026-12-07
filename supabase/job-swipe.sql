-- JobGoblin: swipe through real job listings.
--   job_listings   the shared pool, filled by the "jobs-refresh" function from job-listing services (never by students)
--   job_searches   which searches were already run recently, so the free quota of those services isn't wasted
--   job_api_calls  a count of calls per service, for the daily and monthly caps
--   job_swipes     each student's own skip / save on a listing
-- Students can't read or write these tables directly. They get listings through job_feed() and answer with swipe_job().

alter table public.profiles add column if not exists location text not null default '';
alter table public.profiles drop constraint if exists profiles_location_size;
alter table public.profiles add constraint profiles_location_size check (char_length(location) <= 120);

create table if not exists public.job_listings (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('jsearch', 'usajobs', 'themuse')),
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

-- A listing belongs to a search like "miami, fl|cashier". This normalizes the place part the same way everywhere.
create or replace function public.jg_place(loc text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(loc, '')), '[^a-z0-9, ]+', ' ', 'g'), '\s+', ' ', 'g'));
$$;

-- The next listings for this student: near the place they chose, not swiped yet, newest and best-matching first.
-- Matching looks for the student's interests, careers and skills in the title (strong) and description (weak).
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

-- Record a swipe. Saving (liked) also adds the job to the student's own tracked jobs, once.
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

-- The Muse was added as a third source (Dec 2026). For a database made before that:
alter table public.job_listings drop constraint if exists job_listings_source_check;
alter table public.job_listings add constraint job_listings_source_check check (source in ('jsearch', 'usajobs', 'themuse'));
