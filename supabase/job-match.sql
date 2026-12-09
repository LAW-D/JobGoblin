-- JobGoblin: job matching that follows what each student told Gobby.
-- Apply after job-swipe.sql. Replaces job_feed() and adds:
--   job_terms      what each setup interest / career means in job listings (tag for the card, words to look for, what to search)
--   job_queries()  the searches jobs-refresh should run for a student's interests and careers (server only)
-- job_feed() now ranks by interests and careers (title hits count most), the kind of job wanted, level fit for the
-- student's stage of school, goals, skills, what they saved or skipped before, freshness, and a little employer
-- variety. Each card also gets fit (0-100) and why (up to 3 short tags).

-- ---------- words ----------
-- Escape text for use inside a regular expression.
create or replace function public.jg_rx_escape(t text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(t, ''), '([][(){}.*+?^$|\\])', '\\\1', 'g');
$$;

-- One case-insensitive pattern for a list of words. "groom*" means any word starting with groom;
-- other entries match whole words, plurals included ("pet" matches pet and pets, not petroleum).
create or replace function public.jg_terms_rx(terms text[]) returns text
language sql immutable set search_path = '' as $$
  select case when count(*) = 0 then null else '\m(?:' || string_agg(
      case when right(t, 1) = '*' then public.jg_rx_escape(left(t, -1)) else public.jg_rx_escape(t) || '(?:s|es)?\M' end, '|' order by t) || ')' end
  from (select distinct lower(btrim(x)) as t from unnest(coalesce(terms, '{}')) x where char_length(btrim(x)) between 2 and 40) s;
$$;

-- Common words that say nothing about the kind of work.
create or replace function public.jg_stopwords() returns text[]
language sql immutable set search_path = '' as $$
  select array['and','the','for','with','from','your','will','have','this','that','into','like','some','about','more','other',
    'job','jobs','work','working','career','careers','stuff','things','part','time','full','team','member','members','associate',
    'associates','hiring','needed','wanted','immediate','immediately','urgent','level','entry','position','positions','opening',
    'openings','shift','shifts','temporary','seasonal','summer','remote','hybrid','onsite','weekend','weekends','evening','evenings'];
$$;

-- A pattern for something the student typed themselves ("Marine life", "Engineering"): its own words.
create or replace function public.jg_label_rx(label text) returns text
language sql immutable set search_path = '' as $$
  select public.jg_terms_rx(array(select w from regexp_split_to_table(lower(coalesce(label, '')), '[^a-z0-9+#]+') w
    where char_length(w) >= 3 and w <> all (public.jg_stopwords())));
$$;

-- ---------- what setup answers mean in job listings ----------
create table if not exists public.job_terms (
  label text primary key check (label = lower(label) and char_length(label) between 1 and 60),
  kind text not null check (kind in ('interest', 'career')),
  tag text not null check (char_length(tag) between 1 and 24),   -- shown on the card: "Animals"
  query text not null check (char_length(query) between 1 and 60), -- what jobs-refresh searches for
  terms text[] not null,                                          -- words that mark a matching listing
  rx text not null                                                -- the same words as one pattern
);
alter table public.job_terms enable row level security;
revoke all on table public.job_terms from anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant select on table public.job_terms to service_role; end if;
end $$;

insert into public.job_terms (label, kind, tag, query, terms, rx)
select v.label, v.kind, v.tag, v.query, v.terms, public.jg_terms_rx(v.terms) from (values
  -- setup interests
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
  -- setup careers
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
  -- things students type that mean the same as an option above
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

-- ---------- searches to run (jobs-refresh, server only) ----------
-- The search phrase for each of a student's careers and interests, in the order given, without repeats.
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

-- ---------- the feed ----------
create or replace function public.job_feed(lim integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); p public.profiles%rowtype; place text;
  lf text; st text; gl text; sks text[]; liked text[]; skipped text[];
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into p from public.profiles where user_id = uid;
  place := public.jg_place(p.location);
  if place = '' then return jsonb_build_object('needsLocation', true, 'jobs', '[]'::jsonb); end if;
  lf := lower(array_to_string(coalesce(p.looking_for, '{}'), ' | '));
  st := coalesce(p.stage, '');
  gl := lower(array_to_string(coalesce(p.goals, '{}'), ' | '));
  select coalesce(array_agg(distinct lower(btrim(t))), '{}') into sks
    from unnest(coalesce(p.skills, '{}')) t where char_length(btrim(t)) between 3 and 40;
  -- "more like this": words from titles the student saved (or skipped) lately
  select coalesce(array_agg(z.w) filter (where z.yes > 0 and z.nope = 0), '{}'), coalesce(array_agg(z.w) filter (where z.nope > 0 and z.yes = 0), '{}')
    into liked, skipped from (
      select ww.w, count(*) filter (where s.liked) as yes, count(*) filter (where not s.liked) as nope
      from public.job_swipes s join public.job_listings l on l.id = s.listing_id
      cross join lateral regexp_split_to_table(lower(l.title), '[^a-z0-9]+') as ww(w)
      where s.user_id = uid and s.at > now() - interval '90 days' and char_length(ww.w) between 3 and 30 and ww.w <> all (public.jg_stopwords())
      group by ww.w order by count(*) desc limit 40
    ) z;

  return jsonb_build_object('needsLocation', false, 'location', p.location, 'jobs', coalesce((
    with lab as materialized (   -- what the student is into: careers first, then interests (at most 16)
      select row_number() over (order by y.k, y.o) as ord, y.tag, y.rx, y.wt from (
        select coalesce(t.tag, left(initcap(btrim(v.label)), 24)) as tag, coalesce(t.rx, public.jg_label_rx(v.label)) as rx, v.wt, v.k, v.o
        from (select c.label, 1.2 as wt, 0 as k, c.o from unnest(coalesce(p.careers, '{}')) with ordinality as c(label, o)
              union all select i.label, 1.0, 1, i.o from unnest(coalesce(p.interests, '{}')) with ordinality as i(label, o)) v
        left join public.job_terms t on t.label = lower(btrim(v.label))
      ) y where y.rx is not null order by y.k, y.o limit 16
    ),
    cand as materialized (
      select l.id, l.title, l.company, l.location, l.remote, l.job_type, l.salary, l.description, l.apply_url, l.publisher, l.source,
        coalesce(l.posted_at, l.fetched_at) as pdate, lower(l.title) as lt, lower(left(l.description, 1500)) as ld
      from public.job_listings l
      where left(l.search_key, char_length(place) + 1) = place || '|'
        and l.fetched_at > now() - interval '21 days'
        and not exists (select 1 from public.job_swipes s where s.user_id = uid and s.listing_id = l.id)
    ),
    m as materialized (          -- interests and careers: a title hit counts 2x a description hit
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
    d as (          -- a little variety: each extra listing from the same employer counts a bit less
      select r.*, r.ip + r.kp + r.lvl + r.gp + r.hp as rel,
        r.ip + r.kp + r.lvl + r.gp + r.hp + r.fresh
          - 8 * (row_number() over (partition by coalesce(nullif(lower(btrim(r.company)), ''), r.id::text) order by r.ip + r.kp + r.lvl + r.gp + r.hp + r.fresh desc, r.pdate desc) - 1) as score
      from r
    ),
    top as (select * from d order by d.score desc, d.pdate desc nulls last limit least(greatest(coalesce(lim, 20), 1), 40))
    select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'company', t.company, 'location', t.location, 'remote', t.remote,
        'type', t.job_type, 'salary', t.salary, 'description', t.description, 'applyUrl', t.apply_url, 'publisher', t.publisher,
        'source', t.source, 'posted', t.pdate,
        'fit', least(100, greatest(0, round(t.rel * 100.0 / 90)))::int,
        'why', (select coalesce(jsonb_agg(q.x order by q.n), '[]'::jsonb) from (
                  select u.x, min(u.n) as n from unnest(t.tags[1:2] || array[t.kind_tag, t.lvl_tag, t.goal_tag]) with ordinality as u(x, n)
                  where u.x is not null group by u.x order by min(u.n) limit 3) q))
      order by t.score desc, t.pdate desc nulls last)
    from top t
  ), '[]'::jsonb));
end $$;

revoke all on function public.jg_rx_escape(text), public.jg_terms_rx(text[]), public.jg_stopwords(), public.jg_label_rx(text), public.job_queries(text[]), public.job_feed(integer) from public, anon;
revoke all on function public.jg_rx_escape(text), public.jg_terms_rx(text[]), public.jg_stopwords(), public.jg_label_rx(text), public.job_queries(text[]) from authenticated;
grant execute on function public.job_feed(integer) to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.job_queries(text[]), public.jg_terms_rx(text[]), public.jg_rx_escape(text), public.jg_stopwords(), public.jg_label_rx(text) to service_role;
  end if;
end $$;
