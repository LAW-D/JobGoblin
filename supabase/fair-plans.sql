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
