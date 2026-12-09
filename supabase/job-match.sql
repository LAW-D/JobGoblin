create or replace function public.jg_rx_escape(t text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(t, ''), '([][(){}.*+?^$|\\])', '\\\1', 'g');
$$;

create or replace function public.jg_terms_rx(terms text[]) returns text
language sql immutable set search_path = '' as $$
  select case when count(*) = 0 then null else '\m(?:' || string_agg(
      case when right(t, 1) = '*' then public.jg_rx_escape(left(t, -1)) else public.jg_rx_escape(t) || '(?:s|es)?\M' end, '|' order by t) || ')' end
  from (select distinct lower(btrim(x)) as t from unnest(coalesce(terms, '{}')) x where char_length(btrim(x)) between 2 and 40) s;
$$;

create or replace function public.jg_stopwords() returns text[]
language sql immutable set search_path = '' as $$
  select array['and','the','for','with','from','your','will','have','this','that','into','like','some','about','more','other',
    'job','jobs','work','working','career','careers','stuff','things','part','time','full','team','member','members','associate',
    'associates','hiring','needed','wanted','immediate','immediately','urgent','level','entry','position','positions','opening',
    'openings','shift','shifts','temporary','seasonal','summer','remote','hybrid','onsite','weekend','weekends','evening','evenings'];
$$;

create or replace function public.jg_label_rx(label text) returns text
language sql immutable set search_path = '' as $$
  select public.jg_terms_rx(array(select w from regexp_split_to_table(lower(coalesce(label, '')), '[^a-z0-9+#]+') w
    where char_length(w) >= 3 and w <> all (public.jg_stopwords())));
$$;

create table if not exists public.job_terms (
  label text primary key check (label = lower(label) and char_length(label) between 1 and 60),
  kind text not null check (kind in ('interest', 'career')),
  tag text not null check (char_length(tag) between 1 and 24),
  query text not null check (char_length(query) between 1 and 60),
  terms text[] not null,
  rx text not null
);
alter table public.job_terms enable row level security;
revoke all on table public.job_terms from anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant select on table public.job_terms to service_role; end if;
end $$;

insert into public.job_terms (label, kind, tag, query, terms, rx)
select v.label, v.kind, v.tag, v.query, v.terms, public.jg_terms_rx(v.terms) from (values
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

revoke all on function public.jg_rx_escape(text), public.jg_terms_rx(text[]), public.jg_stopwords(), public.jg_label_rx(text), public.job_queries(text[]) from public, anon;
revoke all on function public.jg_rx_escape(text), public.jg_terms_rx(text[]), public.jg_stopwords(), public.jg_label_rx(text), public.job_queries(text[]) from authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.job_queries(text[]), public.jg_terms_rx(text[]), public.jg_rx_escape(text), public.jg_stopwords(), public.jg_label_rx(text) to service_role;
  end if;
end $$;
