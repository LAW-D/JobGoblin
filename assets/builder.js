// The resume and cover letter builder: edit on the left (or ask JobGoblin to), see the finished page on the right.
// Every change saves by itself, JobGoblin's edits can be undone, and History keeps earlier versions.
(() => {
const JG = window.JG, { $, $$, esc } = JG;
const root = $('#vDoc');
const P = () => JG.paper;
const sb = () => JG.sb;
const LABEL = { name: 'Contact', email: 'Contact', phone: 'Contact', location: 'Contact', links: 'Contact', headline: 'Headline', summary: 'Summary', experience: 'Experience', education: 'Education', projects: 'Projects', skills: 'Skills', awards: 'Awards', extras: 'More sections', order: 'Section order', paragraphs: 'Letter', greeting: 'Letter', closing: 'Letter', date: 'Letter', recipient: 'Who it\'s for' };
const SEC = { summary: 'Summary', experience: 'Experience', education: 'Education', projects: 'Projects', skills: 'Skills', awards: 'Awards and honors', extras: 'More sections' };
let doc = null, jobs = [], resumes = [], job = null, letterResume = null;
let saveT = null, pendingSave = false, changedSinceVersion = false, lastVersionAt = 0;
let thread = [], busy = false, tab = 'edit', viewing = null, versions = null, histOpen = false, pendingAsk = null, fid = 0, askError = '';
let setup = null; // the guided setup: { step, target } while it's running, saved per document so it survives a reload
const open = new Set();
let ro = null;
const undoMap = new WeakMap();
const clone = (x) => JSON.parse(JSON.stringify(x));
const isEmpty = () => doc.kind === 'resume'
  ? !doc.content.experience.length && !doc.content.education.length && !doc.content.skills.length && !doc.content.summary.trim() && !doc.content.projects.length && !doc.content.awards.length
  : !doc.content.paragraphs.length;

// ---------- creating documents (used by the dashboard and the setup wizard) ----------
async function create(kind, { title, content, job_id, note } = {}) {
  const c = P().normalize(kind, content || P().blank[kind]());
  const { data, error } = await sb().from('documents').insert({ kind, title: (title || (kind === 'resume' ? 'My resume' : 'Cover letter')).slice(0, 120), content: c, job_id: job_id || null }).select('id').single();
  if (error) { JG.toast('Couldn\'t create that. Try again.'); return null; }
  await sb().from('document_versions').insert({ document_id: data.id, content: c, note: note || 'Started' });
  return data.id;
}
// Back returns to the page the document was opened from (Resumes, My jobs, Find jobs, a chat); a fresh load goes to Resumes.
let backTo = '#/docs';
const pageOf = (h) => { h = h || ''; if (/^#\/doc\//.test(h)) return null; if (/^#\/(docs|myjobs|jobs)\b/.test(h)) return h.match(/^#\/(docs|myjobs|jobs)\b/)[0]; if (/^#\/chat(\/[\w-]+)?$/.test(h)) return h; return '#/'; };
const BACK_LABEL = { '#/docs': 'Resumes', '#/myjobs': 'My jobs', '#/jobs': 'Find jobs', '#/': 'Dashboard' };
window.addEventListener('hashchange', (e) => { const from = pageOf(new URL(e.oldURL).hash); if (/^#\/doc\//.test(location.hash) && from) backTo = from; });
function openDoc(id, ask) { pendingAsk = { id, ask }; const from = pageOf(location.hash); if (from) backTo = from; JG.go('#/doc/' + id); }

// ---------- showing a document ----------
async function show(id) {
  root.innerHTML = `<div class="builder"><div class="bhead">${backLink()}<span class="saved">Loading…</span></div></div>`;
  const { data, error } = await sb().from('documents').select('*').eq('id', id).maybeSingle();
  if (location.hash !== '#/doc/' + id) return;
  if (error || !data) { root.innerHTML = `<div class="dash"><h1 style="text-align:left">That document isn't here anymore.</h1><p class="empty-note">It may have been deleted.</p><p><a class="btn primary" href="#/">Back to your dashboard</a></p></div>`; return; }
  doc = { ...data, content: P().normalize(data.kind, data.content) };
  changedSinceVersion = false; lastVersionAt = Date.now(); viewing = null; versions = null; histOpen = false; busy = false; askError = '';
  thread = loadThread(id);
  const [j, r] = await Promise.all([
    sb().from('jobs').select('id,title,company,location,posting,status').order('updated_at', { ascending: false }),
    doc.kind === 'cover_letter' ? sb().from('documents').select('id,title,content,updated_at').eq('kind', 'resume').order('updated_at', { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  jobs = j.data || []; resumes = r.data || [];
  job = jobs.find((x) => x.id === doc.job_id) || null;
  let pickId = null; try { pickId = localStorage.getItem('jg-letter-resume:' + id); } catch {}
  letterResume = resumes.find((x) => x.id === pickId) || resumes[0] || null;
  open.clear();
  ['contact', 'experience', 'education', 'you', 'to', 'letter'].forEach((k) => open.add(k));
  const ask = pendingAsk && pendingAsk.id === id ? pendingAsk.ask : null;
  pendingAsk = null;
  setup = doc.kind === 'resume' && !ask ? (loadSetup(id) || (isEmpty() ? { step: 0, target: defaultTarget() } : null)) : null;
  tab = setup ? 'edit' : ask || isEmpty() ? 'ask' : 'edit';
  draw();
  if (ask) send(ask);
}

const TPLS = [['classic', 'Classic'], ['modern', 'Modern'], ['compact', 'Compact']];
const backLink = () => `<a class="back" href="${esc(backTo)}" aria-label="Back to ${esc(BACK_LABEL[backTo] || 'chat')}">${JG.icon('back')}<span>Back</span></a>`;
function draw() {
  root.innerHTML = `<div class="builder" data-tab="${tab}">
  <div class="bhead">
   <button class="menu" data-act="menu" aria-label="Open menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
   ${backLink()}
   <input class="btitle" id="bTitle" value="${esc(doc.title)}" aria-label="Document name" maxlength="120">
   <span class="saved" id="bSaved" aria-live="polite" title="Saved">${JG.icon('check')}<span>Saved</span></span>
   <div class="spacer"></div>
   <div class="hacts">
    <label class="stylepick"><span>Style</span><select id="bTpl" aria-label="Style">${TPLS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
    <button class="btn sm" data-act="history">${JG.icon('clock')}History</button>
    <div class="menuwrap"><button class="btn sm primary" data-act="dl" aria-haspopup="menu" aria-expanded="false">${JG.icon('down')}Download</button></div>
   </div>
   <div class="menuwrap hmore"><button class="iconbtn" data-act="more" aria-haspopup="menu" aria-expanded="false" aria-label="Style, history and download">${JG.icon('dots')}</button></div>
  </div>
  <div class="bbody" style="position:relative">
   <div class="bpanel">
    <div class="btabs" role="tablist">
     <button role="tab" data-tab="edit" aria-selected="${tab === 'edit'}">Edit</button>
     <button role="tab" data-tab="ask" aria-selected="${tab === 'ask'}">Ask Gobby</button>
     <button role="tab" class="pv" data-tab="preview" aria-selected="${tab === 'preview'}">Preview</button>
    </div>
    <div class="bedit" id="bEdit"${tab === 'ask' ? ' hidden' : ''}></div>
    <div class="bchat" id="bChat"${tab !== 'ask' ? ' hidden' : ''}>
     <div class="thread" id="bThread" aria-live="polite"></div>
     <div><div class="quick" id="bQuick"></div>
      <form class="bcomp" id="bAsk" autocomplete="off"><div class="box"><textarea id="bInput" rows="1" placeholder="Ask Gobby to change something" aria-label="Message Gobby about this ${doc.kind === 'resume' ? 'resume' : 'cover letter'}"></textarea>
      <button class="send" type="submit" aria-label="Send"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></div></form></div>
    </div>
   </div>
   <div class="bprev" id="bPrev"><div id="bView"></div><div id="bScale" style="margin:0 auto"><div class="scaler" id="bPaper" style="width:816px"></div></div></div>
   <div class="hist" id="bHist" hidden></div>
  </div></div>`;
  $('#bTpl', root).value = doc.content.template;
  drawForm(); drawThread(); drawPreview();
  if (histOpen) drawHistory();
  if (ro) ro.disconnect();
  ro = new ResizeObserver(fit); ro.observe($('#bPrev', root));
}
function setTab(t) {
  tab = t;
  const b = $('.builder', root); b.dataset.tab = t;
  $$('.btabs [role=tab]', root).forEach((x) => x.setAttribute('aria-selected', x.dataset.tab === t));
  $('#bEdit', root).hidden = t === 'ask'; $('#bChat', root).hidden = t !== 'ask';
  if (t === 'ask') { const th = $('#bThread', root); th.scrollTop = th.scrollHeight; }
  if (t === 'preview') requestAnimationFrame(fit);
}

// ---------- the edit form ----------
const fld = (label, path, val, o = {}) => {
  const id = 'f' + ++fid;
  const attrs = `id="${id}" data-path="${path}"${o.kind ? ` data-kind="${o.kind}"` : ''} placeholder="${esc(o.ph || '')}"`;
  return `<label class="fld" for="${id}"><span>${label}${o.hint ? ` <small>${o.hint}</small>` : ''}</span>${o.area
    ? `<textarea ${attrs} rows="${o.rows || 3}">${esc(val)}</textarea>`
    : `<input ${attrs} value="${esc(val)}"${o.type ? ` type="${o.type}"` : ''}>`}</label>`;
};
const details = (key, title, body, movable) => `<details data-s="${key}"${open.has(key) ? ' open' : ''}><summary><span class="grow">${title}</span>${movable ? `<button type="button" class="iconbtn" data-move="up" data-key="${key}" aria-label="Move ${title} up">${JG.icon('up')}</button><button type="button" class="iconbtn" data-move="down" data-key="${key}" aria-label="Move ${title} down">${JG.icon('downc')}</button>` : ''}</summary><div class="body">${body}</div></details>`;
const entry = (arr, i, title, body) => `<div class="entry" data-arr="${arr}" data-i="${i}"><div class="eh"><span>${esc(title)}</span>
 <button type="button" class="iconbtn" data-eact="up" aria-label="Move up">${JG.icon('up')}</button><button type="button" class="iconbtn" data-eact="down" aria-label="Move down">${JG.icon('downc')}</button><button type="button" class="iconbtn" data-eact="del" aria-label="Remove">${JG.icon('trash')}</button></div>${body}</div>`;
const lines = (a) => (a || []).join('\n');

function drawForm() {
  const c = doc.content, el = $('#bEdit', root);
  if (!el) return;
  if (setup && doc.kind === 'resume') return drawSetup();
  if (doc.kind === 'cover_letter') {
    el.innerHTML =
      details('to', 'Who it\'s for', `<label class="fld">Job<select id="bJob">${jobOptions()}</select><small>Pick one of your saved jobs so Gobby can match the letter to it.</small></label>
        ${fld('Hiring manager', 'recipient.name', c.recipient.name, { hint: 'if you know it' })}
        <div class="grid2">${fld('Their title', 'recipient.title', c.recipient.title)}${fld('Company', 'recipient.company', c.recipient.company)}</div>
        ${fld('Company address', 'recipient.address', c.recipient.address, { hint: 'optional' })}`) +
      details('letter', 'Letter', `${fld('Date', 'date', c.date)}${fld('Greeting', 'greeting', c.greeting)}
        ${fld('Letter', 'paragraphs', c.paragraphs.join('\n\n'), { area: 1, rows: 14, kind: 'paras', hint: 'leave a blank line between paragraphs', ph: 'Write your letter here, or ask Gobby for a first draft.' })}
        ${fld('Closing', 'closing', c.closing)}`) +
      details('you', 'Your details', `${fld('Your name', 'name', c.name)}<div class="grid2">${fld('Email', 'email', c.email, { type: 'email' })}${fld('Phone', 'phone', c.phone, { type: 'tel' })}</div>${fld('City and state', 'location', c.location)}`) +
      details('src', 'Resume Gobby uses', resumes.length ? `<label class="fld">Resume<select id="bRes">${resumes.map((r) => `<option value="${r.id}"${letterResume && letterResume.id === r.id ? ' selected' : ''}>${esc(r.title)}</option>`).join('')}</select><small>Gobby takes facts about you from this resume.</small></label>` : '<p class="empty-note">You don\'t have a resume yet. Gobby will ask you about your experience instead, or you can <a href="#/" data-act="newresume">make a resume first</a>.</p>');
    return;
  }
  const sec = (k) => {
    if (k === 'summary') return details(k, SEC[k], fld('Summary', 'summary', c.summary, { area: 1, rows: 3, hint: 'optional, 1 to 3 lines', ph: 'Hard-working junior looking for a part-time job in retail.' }), 1);
    if (k === 'skills') return details(k, SEC[k], fld('Skills', 'skills', c.skills.join(', '), { area: 1, rows: 3, kind: 'list', hint: 'separate with commas', ph: 'Customer service, Excel, Bilingual (English and Spanish)' }), 1);
    if (k === 'experience') return details(k, SEC[k], c.experience.map((e, i) => entry('experience', i, [e.title, e.org].filter(Boolean).join(', ') || 'New experience',
      `<div class="grid2">${fld('Role', `experience.${i}.title`, e.title, { ph: 'Cashier' })}${fld('Where', `experience.${i}.org`, e.org, { ph: 'Publix' })}</div>
       <div class="grid3">${fld('City', `experience.${i}.location`, e.location)}${fld('Start', `experience.${i}.start`, e.start, { ph: 'Jun 2025' })}${fld('End', `experience.${i}.end`, e.end, { ph: 'Present' })}</div>
       ${kindPick(i, e.kind)}
       ${fld('What you did', `experience.${i}.bullets`, lines(e.bullets), { area: 1, rows: 4, kind: 'lines', hint: 'one per line' })}${probe(e.kind || '', e, `experience.${i}`)}`)).join('') +
      `<button type="button" class="btn sm addbtn" data-add="experience">${JG.icon('plus')}Add experience</button><p class="empty-note">Jobs, volunteering, clubs, sports, babysitting and tutoring all count.</p>`, 1);
    if (k === 'education') return details(k, SEC[k], c.education.map((e, i) => entry('education', i, e.school || 'New school',
      `${fld('School', `education.${i}.school`, e.school)}${fld('Diploma or degree', `education.${i}.degree`, e.degree, { ph: 'High School Diploma, expected May 2027' })}
       <div class="grid3">${fld('City', `education.${i}.location`, e.location)}${fld('Start', `education.${i}.start`, e.start)}${fld('End', `education.${i}.end`, e.end, { ph: 'May 2027' })}</div>
       ${fld('Details', `education.${i}.details`, lines(e.details), { area: 1, rows: 3, kind: 'lines', hint: 'GPA, honors, activities; one per line' })}`)).join('') +
      `<button type="button" class="btn sm addbtn" data-add="education">${JG.icon('plus')}Add school</button>`, 1);
    if (k === 'projects') return details(k, SEC[k], c.projects.map((e, i) => entry('projects', i, e.name || 'New project',
      `<div class="grid2">${fld('Project', `projects.${i}.name`, e.name)}${fld('Your role', `projects.${i}.role`, e.role, { hint: 'optional' })}</div>
       <div class="grid2">${fld('Start', `projects.${i}.start`, e.start)}${fld('End', `projects.${i}.end`, e.end)}</div>
       ${fld('What you did', `projects.${i}.bullets`, lines(e.bullets), { area: 1, rows: 3, kind: 'lines', hint: 'one per line' })}`)).join('') +
      `<button type="button" class="btn sm addbtn" data-add="projects">${JG.icon('plus')}Add project</button>`, 1);
    if (k === 'awards') return details(k, SEC[k], c.awards.map((e, i) => entry('awards', i, e.title || 'New award', awardFields(e, i))).join('') +
      `<button type="button" class="btn sm addbtn" data-add="awards">${JG.icon('plus')}Add an award</button><p class="empty-note">Honor roll, honor societies, competitions, scholarships, employee of the month.</p>`, 1);
    if (k === 'extras') return details(k, SEC[k], c.extras.map((e, i) => entry('extras', i, e.label || 'New section',
      `${fld('Section name', `extras.${i}.label`, e.label, { ph: 'Languages, Certifications' })}${fld('Items', `extras.${i}.items`, lines(e.items), { area: 1, rows: 3, kind: 'lines', hint: 'one per line' })}${/award|honou?r/i.test(e.label) && e.items.length ? `<button type="button" class="btn sm quiet" data-toawards="${i}">Move these into Awards and honors</button>` : ''}`)).join('') +
      `<button type="button" class="btn sm addbtn" data-add="extras">${JG.icon('plus')}Add a section</button>`, 1);
    return '';
  };
  el.innerHTML = `<div class="setupbar"><span>New here, or the resume feels thin? Go through it section by section.</span><button type="button" class="btn sm" data-act="setup">Guided setup</button></div>` + details('contact', 'Contact', `${fld('Full name', 'name', c.name)}${fld('Headline', 'headline', c.headline, { hint: 'optional', ph: 'Rising senior looking for a summer job' })}
    <div class="grid2">${fld('Email', 'email', c.email, { type: 'email' })}${fld('Phone', 'phone', c.phone, { type: 'tel' })}</div>
    ${fld('City and state', 'location', c.location, { ph: 'Miami, FL' })}${fld('Links', 'links', lines(c.links), { area: 1, rows: 2, kind: 'lines', hint: 'optional, one per line', ph: 'linkedin.com/in/yourname' })}`) + c.order.map(sec).join('');
}
const jobOptions = (none = 'No job picked') => `<option value="">${jobs.length ? none : 'No saved jobs yet'}</option>` + jobs.map((j) => `<option value="${j.id}"${job && job.id === j.id ? ' selected' : ''}>${esc(j.title)}${j.company ? ' at ' + esc(j.company) : ''}</option>`).join('');
function readField(t) {
  const v = t.value;
  if (t.dataset.kind === 'lines') return v.split('\n').map((s) => s.replace(/^\s*[-•*]\s+/, '').trim()).filter(Boolean);
  if (t.dataset.kind === 'list') return v.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
  if (t.dataset.kind === 'paras') return v.split(/\n\s*\n/).map((s) => s.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  return v;
}
function setPath(o, path, val) {
  const ks = path.split('.');
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks[ks.length - 1]] = val;
}
const BLANK = {
  experience: () => ({ title: '', org: '', location: '', start: '', end: '', bullets: [], kind: '' }),
  awards: () => ({ title: '', org: '', date: '', details: '' }),
  education: () => ({ school: '', degree: '', location: '', start: '', end: '', details: [] }),
  projects: () => ({ name: '', role: '', start: '', end: '', bullets: [] }),
  extras: () => ({ label: '', items: [] }),
};

// ---------- guided setup: one resume section at a time, with examples for the field the student wants ----------
const KIND_LABEL = { '': 'Job', volunteer: 'Volunteering', activity: 'Club, sport or activity' };
const kindPick = (i, k) => `<label class="fld kindpick"><span>Type</span><select data-path="experience.${i}.kind">${Object.entries(KIND_LABEL).map(([v, l]) => `<option value="${v}"${(k || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
// follow-up questions for an entry that has a name but little detail
const PROBES = {
  '': ['What did you do on a normal shift or day?', 'How many hours a week, or how many customers, kids or tasks?'],
  volunteer: ['How often, and for how long?', 'What did you help with, and how many people or animals?'],
  activity: ['What was your role: member, captain, officer?', 'What did you do or win: events, results, money raised?'],
  projects: ['What did you make, and with what tools?', 'Who used it, or what came of it?'],
};
const thin = (e) => !!(e.title || e.org || e.name) && (e.bullets || []).join(' ').trim().length < 50;
const probe = (k, e, path) => (thin(e) ? `<div class="probe"><b>Add a little more:</b><ul>${PROBES[k].map((q) => `<li>${q}</li>`).join('')}</ul><button type="button" class="btn sm quiet" data-probe="${path}">Have Gobby ask me</button></div>` : '');
const awardFields = (e, i) => `<div class="lookwrap">${fld('Award or honor', `awards.${i}.title`, e.title, { ph: 'National Honor Society' }).replace('<input ', `<input data-lookup="${i}" autocomplete="off" `)}<div class="lookup" hidden></div></div>
  <div class="grid2">${fld('Who gave it', `awards.${i}.org`, e.org, { ph: 'Coral Reef High School' })}${fld('When', `awards.${i}.date`, e.date, { ph: 'May 2025' })}</div>
  ${fld('One line about it', `awards.${i}.details`, e.details, { hint: 'optional', ph: 'Top 5 of 120 students in the district' })}`;

// examples by field; the student's target, careers and interests pick which ones show first
const FIELDS = [
  { re: /animal|vet|pet|zoo|dog|cat|kennel|groom|marine/, work: ['Pet sitting', 'Dog walking'], volunteer: ['Animal shelter volunteer'], skills: ['Animal handling', 'Cleaning and sanitation', 'Reliability'], certs: ['Pet CPR and First Aid'], ex: 'Walked and fed 4 neighborhood dogs every weekday' },
  { re: /health|nurs|medic|doctor|hospital|clinic|pharm|dental|therap|emt|ems/, work: ['Front desk at a clinic'], volunteer: ['Hospital volunteer'], skills: ['Patient communication', 'Attention to detail', 'Medical terminology'], certs: ['CPR and First Aid', 'Basic Life Support (BLS)'], ex: 'Checked in 30+ patients a day and kept the waiting room on schedule' },
  { re: /retail|store|cashier|sales|customer|food|restaurant|barista|baker|chef|server|hospitality|hotel/, work: ['Cashier', 'Food runner', 'Barista'], volunteer: ['Food bank volunteer'], skills: ['Customer service', 'Cash handling', 'POS systems'], certs: ['Food handler card'], ex: 'Rang up 150+ customers a shift and handled cash without errors' },
  { re: /tech|software|comput|cod|developer|engineer|\bit\b|web|data|cyber|game/, work: ['Tech help for a family business'], projects: ['Built a website', 'Made a game or app'], skills: ['Python', 'HTML and CSS', 'Excel', 'Troubleshooting'], certs: ['Microsoft Office Specialist'], ex: 'Built a website for my aunt\'s bakery with HTML and CSS' },
  { re: /teach|tutor|child|kid|camp|education|coach|babysit|daycare|counsel/, work: ['Babysitting', 'Tutoring', 'Camp counselor'], volunteer: ['Reading buddy at the library'], skills: ['Patience', 'Clear communication', 'Planning activities'], certs: ['CPR and First Aid', 'Babysitter training'], ex: 'Watched two kids (5 and 8) every weekday after school' },
  { re: /art|design|music|film|photo|video|media|creative|writ|journal|content|anim|actor/, projects: ['Design portfolio', 'Short film or video'], skills: ['Canva', 'Adobe Photoshop', 'Video editing'], ex: 'Designed flyers for 6 school events' },
  { re: /business|financ|account|market|bank|entrepreneur|office|admin|real estate/, work: ['Office assistant', 'Help in a family business'], activity: ['FBLA', 'DECA'], skills: ['Excel', 'Organization', 'Social media'], certs: ['Microsoft Office Specialist'], ex: 'Tracked orders and payments for my family\'s catering business' },
  { re: /trade|construct|mechanic|electric|plumb|hvac|weld|auto|car|carpent|landscap|lawn|outdoor|park/, work: ['Lawn care', 'Car detailing'], skills: ['Power tools', 'Following safety rules', 'Physical stamina'], certs: ['OSHA 10'], ex: 'Mowed and edged 5 lawns every week for neighbors' },
  { re: /sport|fitness|trainer|athlet/, activity: ['Varsity sports team'], work: ['Youth sports referee'], skills: ['Teamwork', 'Coaching'], certs: ['CPR and First Aid'], ex: 'Refereed 3 youth soccer games every Saturday' },
];
const GENERIC = { work: ['Babysitting', 'Lawn care', 'Family business'], volunteer: ['Food bank volunteer', 'Community cleanup'], activity: ['School club', 'Sports team', 'Student government'], projects: ['School project', 'Personal project'], skills: ['Customer service', 'Teamwork', 'Time management', 'Bilingual (English and Spanish)'], certs: ['CPR and First Aid', 'Food handler card'], awards: ['Honor Roll', 'Perfect attendance', 'Student of the month', 'Employee of the month'] };
function fieldOf() {
  const p = JG.profile || {}, t = [setup && setup.target, ...(p.careers || []), ...(p.interests || [])].join(' ').toLowerCase();
  return FIELDS.filter((f) => f.re.test(t));
}
const examples = (k) => [...new Set([...fieldOf().flatMap((f) => f[k] || []), ...(GENERIC[k] || [])])].slice(0, 5);
function defaultTarget() {
  const p = JG.profile || {};
  return [(p.careers || []).slice(0, 2).join(' or '), ((p.looking_for || []).find((x) => !/exploring/i.test(x)) || '').toLowerCase()].filter(Boolean).join(', ').slice(0, 120);
}
const setupKey = (id) => 'jg-setup:' + id;
function loadSetup(id) { try { const v = JSON.parse(localStorage.getItem(setupKey(id)) || 'null'); return v && typeof v.step === 'number' ? v : null; } catch { return null; } }
function keepSetup() { try { if (setup) localStorage.setItem(setupKey(doc.id), JSON.stringify(setup)); else localStorage.removeItem(setupKey(doc.id)); } catch {} }

const STEPS = [
  ['target', 'What it\'s for'], ['contact', 'Contact'], ['education', 'School'], ['work', 'Jobs'], ['volunteer', 'Volunteering'], ['activity', 'Clubs, sports and activities'],
  ['projects', 'Projects'], ['skills', 'Skills'], ['certs', 'Certifications'], ['awards', 'Awards and honors'], ['done', 'Write it up'],
];
// The 11 steps in 4 chapters, so the setup reads as four short parts instead of one long list.
const CHAPTERS = [['You', ['target', 'contact']], ['School', ['education']], ['Experience', ['work', 'volunteer', 'activity', 'projects']], ['Extras', ['skills', 'certs', 'awards', 'done']]];
const chapterOf = (k) => CHAPTERS.findIndex(([, ks]) => ks.includes(k));
const EXP_KIND = { work: '', volunteer: 'volunteer', activity: 'activity' };
const HOW = {
  work: 'Paid or not, it counts: babysitting, lawn care, pet sitting, helping in a family business, part-time jobs.',
  volunteer: 'Anything you did to help without pay: shelters, food banks, church, school events, tutoring.',
  activity: 'Clubs, teams, band, student government, anything you show up for. Say your role.',
  projects: 'Things you made on your own or for class: a website, a video, a science fair project, a small business.',
};
const PH = { work: 'Watched two kids (5 and 8) every weekday after school', volunteer: 'Walked and fed 10 shelter dogs every Saturday', activity: 'Treasurer: tracked a $1,200 budget and ran 3 bake sales', projects: 'Built a website for my aunt\'s bakery with HTML and CSS' };
const card = (arr, i, body) => `<div class="scard" data-arr="${arr}" data-i="${i}">${body}<button type="button" class="iconbtn sdel" data-sdel="${arr}.${i}" aria-label="Remove this">${JG.icon('trash')}</button></div>`;
const chips = (list, attr, on = () => false) => list.length ? `<div class="schips">${list.map((x) => `<button type="button" class="schip${on(x) ? ' on' : ''}" data-${attr}="${esc(x)}" aria-pressed="${on(x)}">${on(x) ? JG.icon('check') : JG.icon('plus')}${esc(x)}</button>`).join('')}</div>` : '';

function stepBody(k) {
  const c = doc.content, p = JG.profile || {}, hs = p.stage === 'high_school';
  if (k === 'target') {
    const opts = [...new Set([...(p.careers || []), ...(p.interests || [])])].slice(0, 8);
    return `<p class="lead">What kind of job should this resume win? Gobby uses it to pick examples and to word things for that field. It's a general resume for the field, not for one posting.</p>
      <label class="fld"><span>Field or kind of job</span><input id="sTarget" value="${esc(setup.target)}" maxlength="120" placeholder="Vet assistant, part-time"></label>${chips(opts, 'stgt')}`;
  }
  if (k === 'contact') return `<p class="lead">How employers reach you. Use an email you check.</p>${fld('Full name', 'name', c.name)}<div class="grid2">${fld('Email', 'email', c.email, { type: 'email' })}${fld('Phone', 'phone', c.phone, { type: 'tel' })}</div>${fld('City and state', 'location', c.location, { ph: 'Miami, FL' })}`;
  if (k === 'education') return `<p class="lead">Your current school, or the last one you finished. Add GPA if it's 3.0 or higher.</p>` + c.education.map((e, i) => card('education', i,
    `${fld('School', `education.${i}.school`, e.school)}<div class="grid2">${fld(hs ? 'Diploma' : 'Degree', `education.${i}.degree`, e.degree, { ph: hs ? 'High School Diploma' : 'B.S. in Biology' })}${fld('Graduation', `education.${i}.end`, e.end, { ph: hs ? 'Expected May 2027' : 'Expected May 2028' })}</div>
     ${fld('Details', `education.${i}.details`, lines(e.details), { area: 1, rows: 2, kind: 'lines', hint: 'one per line', ph: 'GPA 3.6\nAP Biology, Honors Chemistry' })}`)).join('') +
    `<button type="button" class="btn sm addbtn" data-sadd="education">${JG.icon('plus')}${c.education.length ? 'Add another school' : 'Add your school'}</button>`;
  if (EXP_KIND[k] !== undefined || k === 'projects') {
    const arr = k === 'projects' ? 'projects' : 'experience', kind = EXP_KIND[k];
    const list = c[arr].map((e, i) => [e, i]).filter(([e]) => arr === 'projects' || (e.kind || '') === kind);
    const ex = examples(k === 'projects' ? 'projects' : k), ph = (fieldOf()[0] && k === 'work' && fieldOf()[0].ex) || PH[k];
    return `<p class="lead">${HOW[k]}</p>` + list.map(([e, i]) => card(arr, i, arr === 'projects'
      ? `<div class="grid2">${fld('Project', `projects.${i}.name`, e.name)}${fld('When', `projects.${i}.end`, e.end, { ph: '2025' })}</div>${fld('What you did', `projects.${i}.bullets`, lines(e.bullets), { area: 1, rows: 3, kind: 'lines', hint: 'one per line', ph })}${probe('projects', e, `projects.${i}`)}`
      : `<div class="grid2">${fld(k === 'activity' ? 'Your role' : 'Role', `experience.${i}.title`, e.title, { ph: k === 'activity' ? 'Treasurer' : k === 'volunteer' ? 'Volunteer' : 'Babysitter' })}${fld(k === 'activity' ? 'Club or team' : 'Where', `experience.${i}.org`, e.org, { ph: k === 'activity' ? 'Key Club' : k === 'volunteer' ? 'Miami-Dade Animal Services' : 'For two families' })}</div>
         <div class="grid2">${fld('Start', `experience.${i}.start`, e.start, { ph: 'Jun 2025' })}${fld('End', `experience.${i}.end`, e.end, { ph: 'Present' })}</div>
         ${fld('What you did', `experience.${i}.bullets`, lines(e.bullets), { area: 1, rows: 3, kind: 'lines', hint: 'one per line, rough is fine', ph })}${probe(kind, e, `experience.${i}`)}`)).join('') +
      (list.length ? '' : `<p class="sub">Tap one to start, or add your own.</p>${chips(ex, `sex-${k}`)}`) +
      `<button type="button" class="btn sm addbtn" data-sadd="${k}">${JG.icon('plus')}${list.length ? 'Add another' : 'Add your own'}</button>`;
  }
  if (k === 'skills') {
    const have = c.skills.map((x) => x.toLowerCase());
    return `<p class="lead">Short items, not sentences. Languages count.</p>${chips(examples('skills'), 'sskill', (x) => have.includes(x.toLowerCase()))}
      ${fld('Your skills', 'skills', c.skills.join(', '), { area: 1, rows: 2, kind: 'list', hint: 'separate with commas' })}`;
  }
  if (k === 'certs') {
    const i = certIndex(), items = i < 0 ? [] : c.extras[i].items, have = items.map((x) => x.toLowerCase());
    return `<p class="lead">Licenses, trainings and certificates, like CPR or a food handler card. Skip this if you have none.</p>${chips(examples('certs'), 'scert', (x) => have.includes(x.toLowerCase()))}
      ${i < 0 ? '' : fld('Certifications', `extras.${i}.items`, lines(items), { area: 1, rows: 2, kind: 'lines', hint: 'one per line, with the year if you know it' })}`;
  }
  if (k === 'awards') return `<p class="lead">Honor roll, honor societies, competitions, scholarships, employee of the month. Type a name to look it up.</p>` +
    c.awards.map((e, i) => card('awards', i, awardFields(e, i))).join('') + (c.awards.length ? '' : chips(examples('awards'), 'saward')) +
    `<button type="button" class="btn sm addbtn" data-sadd="awards">${JG.icon('plus')}${c.awards.length ? 'Add another' : 'Add your own'}</button>`;
  // done: what's there, what's thin, and the write-up
  const count = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : '');
  const ex = c.experience, by = (kk) => ex.filter((e) => (e.kind || '') === kk).length;
  const rows = [['School', count(c.education.length, 'school', 'schools')], ['Jobs', count(by(''), 'entry', 'entries')], ['Volunteering', count(by('volunteer'), 'entry', 'entries')], ['Activities', count(by('activity'), 'entry', 'entries')],
    ['Projects', count(c.projects.length, 'project', 'projects')], ['Skills', count(c.skills.length, 'skill', 'skills')], ['Awards', count(c.awards.length, 'award', 'awards')]];
  const weak = [...ex.filter(thin).map((e) => e.title || e.org), ...c.projects.filter(thin).map((e) => e.name)].filter(Boolean);
  return `<p class="lead">Gobby turns your notes into strong bullet points for ${setup.target ? esc(setup.target) : 'the jobs you want'}, without adding anything you didn't say. Uses one message.</p>
    <ul class="sum">${rows.map(([l, v]) => `<li><span>${l}</span><b${v ? '' : ' class="none"'}>${v || 'none'}</b></li>`).join('')}</ul>
    ${weak.length ? `<p class="sub">Thin on detail: ${weak.map(esc).join(', ')}. Gobby will ask about ${weak.length === 1 ? 'it' : 'them'}, or go back and add a line or two.</p>` : ''}
    ${isEmpty() ? '<p class="sub">Nothing to write up yet. Go back and add at least your school.</p>' : ''}`;
}
function drawSetup() {
  const el = $('#bEdit', root), n = setup.step, [k, title] = STEPS[n], last = n === STEPS.length - 1;
  const skip = ['work', 'volunteer', 'activity', 'projects', 'certs', 'awards'].includes(k);
  const ci = chapterOf(k), [cname, cks] = CHAPTERS[ci], within = cks.indexOf(k);
  const bar = CHAPTERS.map(([name, ks], i) => { const fill = i < ci ? 100 : i > ci ? 0 : Math.round(((within + 1) / ks.length) * 100);
    return `<button type="button" class="schap${i === ci ? ' on' : i < ci ? ' done' : ''}" data-schap="${i}"${i === ci ? ' aria-current="step"' : ''}><i><span style="width:${fill}%"></span></i>${name}</button>`; }).join('');
  el.innerHTML = `<div class="setup"><div class="shead"><div class="schaps" role="progressbar" aria-label="Setup progress" aria-valuemin="1" aria-valuemax="${STEPS.length}" aria-valuenow="${n + 1}" aria-valuetext="${cname}, step ${n + 1} of ${STEPS.length}">${bar}</div>
    <div class="srow"><span class="sstep">${cname} · ${within + 1} of ${cks.length}</span><button type="button" class="btn sm quiet" data-sact="exit">Exit setup</button></div><h3>${title}</h3></div>
    <div class="sbody">${stepBody(k)}</div>
    <div class="sfoot">${n ? '<button type="button" class="btn sm" data-sact="back">Back</button>' : ''}<span class="grow"></span>
     ${last ? `<button type="button" class="btn sm" data-sact="mine">I'll edit it myself</button><button type="button" class="btn sm primary" data-sact="write"${isEmpty() || busy ? ' disabled' : ''}>Write it up</button>`
       : skip && !hasStep(k) ? '<button type="button" class="btn sm" data-sact="next">I don\'t have this</button>' : '<button type="button" class="btn sm primary" data-sact="next">Next</button>'}</div></div>`;
  if (n === 0) { const t = $('#sTarget', root); if (t && !t.value) t.focus(); }
}
function hasStep(k) {
  const c = doc.content;
  if (EXP_KIND[k] !== undefined) return c.experience.some((e) => (e.kind || '') === EXP_KIND[k]);
  if (k === 'certs') { const i = certIndex(); return i >= 0 && c.extras[i].items.length > 0; }
  return k === 'projects' ? c.projects.length > 0 : k === 'awards' ? c.awards.length > 0 : true;
}
const certIndex = () => doc.content.extras.findIndex((x) => /certif|licen/i.test(x.label));
function startSetup() { setup = { step: 0, target: (setup && setup.target) || defaultTarget() }; keepSetup(); if (tab !== 'edit') setTab('edit'); drawForm(); }
function stepTo(n) {
  setup.step = Math.max(0, Math.min(STEPS.length - 1, n)); keepSetup();
  drawForm(); const b = $('.sbody', root); if (b) b.scrollTop = 0;
}
function endSetup(to = 'edit') { setup = null; keepSetup(); open.clear(); ['contact', ...doc.content.order].forEach((x) => open.add(x)); setTab(to); drawForm(); }
function addFromSetup(k, title) {
  const c = doc.content;
  if (k === 'education') c.education.push(BLANK.education());
  else if (k === 'awards') c.awards.push({ ...BLANK.awards(), title: title || '' });
  else if (k === 'projects') c.projects.push({ ...BLANK.projects(), name: title || '' });
  else c.experience.push({ ...BLANK.experience(), kind: EXP_KIND[k], title: k === 'activity' ? '' : (title || ''), org: k === 'activity' ? (title || '') : '' });
  edited(); drawForm();
  const cards = $$('.scard', root), last = cards[cards.length - 1];
  if (last) { const f = [...last.querySelectorAll('input,textarea')].find((x) => !x.value) || last.querySelector('textarea'); if (f) f.focus(); }
}
function toggleIn(list, v) { const i = list.findIndex((x) => x.toLowerCase() === v.toLowerCase()); if (i >= 0) list.splice(i, 1); else list.push(v); }

// award and organization lookup: Wikipedia's free search, no key; if it's unreachable the field just works as a text box
let lookT = null, lookSeq = 0;
async function lookUp(input) {
  const q = input.value.trim(), box = input.closest('.lookwrap').querySelector('.lookup'), seq = ++lookSeq;
  if (q.length < 3) { box.hidden = true; return; }
  try {
    const r = await fetch(`https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(q)}&limit=5`);
    const d = r.ok ? await r.json() : null;
    if (seq !== lookSeq || !document.contains(input) || document.activeElement !== input) return;
    const pages = ((d && d.pages) || []).filter((x) => x && typeof x.title === 'string').slice(0, 5);
    box.hidden = !pages.length;
    box.innerHTML = pages.map((x, j) => `<button type="button" data-pick="${j}"><b>${esc(x.title)}</b>${x.description ? `<span>${esc(String(x.description).slice(0, 120))}</span>` : ''}</button>`).join('') + (pages.length ? '<small>From Wikipedia</small>' : '');
    box._pages = pages;
  } catch { box.hidden = true; }
}
function pickLookup(btn) {
  const box = btn.closest('.lookup'), x = box._pages && box._pages[+btn.dataset.pick], input = box.closest('.lookwrap').querySelector('input'), i = +input.dataset.lookup;
  if (!x) return;
  const a = doc.content.awards[i];
  a.title = x.title.slice(0, 160);
  if (!a.details.trim() && x.description) a.details = String(x.description).replace(/^./, (m) => m.toUpperCase()).slice(0, 120);
  box.hidden = true; edited(); drawForm();
}

// the write-up at the end of the setup: Gobby rewrites the notes for the field, then asks about anything thin
async function writeUp() {
  if (busy || isEmpty()) return;
  const target = setup.target;
  endSetup('ask');
  await send('Write up my resume from my setup answers.', { setup: { target } });
}

// ---------- saving and versions ----------
const setSaved = (t) => {
  const s = $('#bSaved', root); if (!s) return;
  const busyNow = /…$/.test(t), bad = /couldn|not saved|offline/i.test(t);
  s.className = 'saved' + (busyNow ? ' busy' : bad ? ' bad' : ''); s.title = t;
  s.innerHTML = `${busyNow ? '<i class="sdots" aria-hidden="true"></i>' : JG.icon(bad ? 'x' : 'check')}<span>${esc(t)}</span>`;
};
function edited() { changedSinceVersion = true; queueSave(); drawPreview(); }
function queueSave() { pendingSave = true; setSaved('Saving…'); clearTimeout(saveT); saveT = setTimeout(saveNow, 700); }
async function saveNow() {
  clearTimeout(saveT); pendingSave = false;
  const d = doc, at = new Date().toISOString();
  if (!d) return;
  const { error } = await sb().from('documents').update({ title: d.title.trim() || 'Untitled', content: d.content, job_id: d.job_id || null, updated_at: at }).eq('id', d.id);
  if (d !== doc) return;
  setSaved(error ? 'Not saved' : 'Saved');
  if (error) { JG.toast('Couldn\'t save your changes. Check your connection.', { action: 'Try again', onAction: saveNow }); return; }
  if (changedSinceVersion && Date.now() - lastVersionAt > 10 * 60e3) await addVersion('Your edits');
}
async function addVersion(note, d = doc) {
  if (!d) return;
  const { error } = await sb().from('document_versions').insert({ document_id: d.id, content: d.content, note: String(note).slice(0, 300) });
  if (!error && d === doc) { lastVersionAt = Date.now(); changedSinceVersion = false; versions = null; if (histOpen) loadVersions(); }
}
function leave() {
  closeMenus();
  if (!doc) return;
  const d = doc;
  if (pendingSave) saveNow().then(() => changedSinceVersion && addVersion('Your edits', d));
  else if (changedSinceVersion) addVersion('Your edits', d);
  doc = null;
}
window.addEventListener('beforeunload', (e) => { if (doc && pendingSave) { saveNow(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (document.hidden && doc) { if (pendingSave) saveNow(); else if (changedSinceVersion) addVersion('Your edits'); } });

// ---------- the page preview ----------
function drawPreview() {
  const box = $('#bPaper', root);
  if (!box || !doc) return;
  const v = viewing;
  $('#bView', root).innerHTML = v ? `<div class="viewing"><span>Version ${v.n} from ${JG.ago(v.created_at)}${v.note ? ': ' + esc(v.note) : ''}</span><button class="btn sm primary" data-act="restore">Restore this version</button><button class="btn sm" data-act="current">Back to current</button></div>` : '';
  box.innerHTML = P().html(doc.kind, v ? v.content : doc.content);
  const paper = box.firstElementChild, pages = Math.ceil((paper.scrollHeight - 2) / 1056);
  for (let k = 1; k < pages; k++) paper.insertAdjacentHTML('beforeend', `<div class="pb" style="top:${k * 1056}px"><span>Page ${k + 1} starts here</span></div>`);
  fit();
}
function fit() {
  const prev = $('#bPrev', root), sc = $('#bScale', root), pp = $('#bPaper', root);
  if (!prev || !pp || !pp.firstElementChild || !prev.clientWidth) return;
  const k = Math.min(1, (prev.clientWidth - 48) / 816);
  pp.style.transform = `scale(${k})`;
  sc.style.width = 816 * k + 'px'; sc.style.height = pp.firstElementChild.offsetHeight * k + 'px';
}
function flash(keys = []) {
  const map = { experience: 'experience', education: 'education', projects: 'projects', skills: 'skills', summary: 'summary', extras: 'extras' };
  keys.map((k) => map[k]).filter(Boolean).forEach((k) => $$(`.paper section[data-sec="${k}"]`, root).forEach((s) => s.classList.add('flash')));
}

// ---------- asking JobGoblin ----------
const threadKey = (id) => 'jg-thread:' + id;
function loadThread(id) { try { return JSON.parse(localStorage.getItem(threadKey(id)) || '[]'); } catch { return []; } }
function keepThread() { try { localStorage.setItem(threadKey(doc.id), JSON.stringify(thread.slice(-30).map(({ role, content, note, changed, undone }) => ({ role, content, note, changed, undone })))); } catch {} }
function intro() {
  if (doc.kind === 'resume') return isEmpty()
    ? 'Let\'s build your resume. The guided setup goes section by section with examples for your field, or just tell me about your school, jobs, volunteering, clubs and sports here. Already have a resume? Upload it.'
    : 'Ask me to change anything: stronger bullet points, a short summary, tailoring it to a job, or fitting it on one page. I edit it directly, and you can undo any change.';
  return doc.content.paragraphs.length
    ? 'Ask me to change anything: shorter, more confident, or a closer match to the job.'
    : (job ? `I'll write a first draft for the ${esc(job.title)} job${job.company ? ' at ' + esc(job.company) : ''}, using your resume.` : 'Pick the job this letter is for in the Edit tab, or just tell me the role and company, and I\'ll write a first draft.');
}
function quick() {
  if (doc.kind === 'resume') {
    if (isEmpty()) return [['Guided setup', '#setup'], ['Interview me instead', 'Help me build my resume step by step. Ask me one question at a time.'], ['Upload my resume', '#upload']];
    return [['Make my bullets stronger', 'Make my bullet points stronger and more specific, without making anything up.'], ['Write a short summary', 'Write a short summary for the top of my resume.'],
      ['Tailor it to a job', job ? `Tailor my resume to the ${job.title} job${job.company ? ' at ' + job.company : ''}. Keep everything truthful and tell me what you changed.` : '#job'],
      ['Fix grammar and consistency', 'Fix any grammar, spelling and formatting inconsistencies.'], ['Fit it on one page', 'Tighten it so it fits on one page.'],
      ['What\'s missing?', 'Look over my resume and ask me about the 2 thinnest spots, one question each. Don\'t change anything yet.'], ['Guided setup', '#setup']];
  }
  if (!doc.content.paragraphs.length) return [['Write a first draft', 'Write a first draft of my cover letter for this job.']];
  return [['Make it shorter', 'Make it shorter, around 220 words.'], ['Sound more confident', 'Make it sound more confident without bragging.'], ['Match the job posting', 'Make it match the job posting more closely.'], ['Fix grammar', 'Fix any grammar and spelling mistakes.']];
}
function drawThread() {
  const th = $('#bThread', root);
  if (!th) return;
  const bot = (html) => `<div class="tmsg bot"><svg class="mini" aria-hidden="true"><use href="#gob"/></svg><div>${html}</div></div>`;
  th.innerHTML = bot(`<p>${intro()}</p>`) +
    thread.map((m, i) => m.role === 'user' ? `<div class="tmsg me">${esc(m.content)}</div>`
      : bot(JG.md(m.content) + (m.changed && m.changed.length ? `<div class="change">${m.undone ? 'Undone.' : `<span>Changed: <b>${esc(m.changed.join(', '))}</b></span>${undoMap.has(m) ? `<button class="btn sm quiet" data-undo="${i}">Undo</button>` : ''}`}</div>` : ''))).join('') +
    (askError ? bot(askError) : '') +
    (busy ? bot(`<div class="thinking"><span class="dot"></span><span class="dot"></span><span class="dot"></span>${doc.kind === 'resume' ? 'Working on your resume' : 'Working on your letter'}</div>`) : '');
  const pick = doc.kind === 'resume' ? `<label class="tchip${job ? ' on' : ''}" title="The job Gobby tailors your resume to"><span>For</span><select id="bJob" aria-label="Job to tailor your resume to">${jobOptions('Any job')}</select></label>` : '';
  $('#bQuick', root).innerHTML = pick + (busy ? '' : quick().map(([t, q]) => `<button type="button" data-q="${esc(q)}">${esc(t)}</button>`).join(''));
  th.scrollTop = th.scrollHeight;
}
const labels = (keys = []) => [...new Set(keys.map((k) => LABEL[k] || k))];
async function send(text, extra = {}) {
  text = String(text || '').trim();
  if (busy || !text || !doc) return;
  if (tab !== 'ask') setTab('ask');
  askError = ''; thread.push({ role: 'user', content: text }); busy = true; drawThread();
  const d = doc;
  if (pendingSave) await saveNow();
  if (changedSinceVersion) await addVersion('Your edits');
  const before = clone(d.content);
  const body = { mode: 'assist', kind: d.kind, content: d.content, messages: thread.slice(-12).map(({ role, content }) => ({ role, content })), ...extra };
  if (job) body.job = { title: job.title, company: job.company, location: job.location, posting: job.posting };
  if (d.kind === 'cover_letter' && letterResume) body.resume = letterResume.content;
  const r = await JG.api('/api/doc', body);
  if (d !== doc) return;
  busy = false;
  if (!r.ok) { thread.pop(); askError = JG.aiError(r.data, r.status); const i = $('#bInput', root); if (i && !i.value) i.value = text; drawThread(); return; }
  const m = { role: 'assistant', content: r.data.reply || 'Done.' };
  if (r.data.content) {
    doc.content = P().normalize(d.kind, { ...r.data.content, template: d.content.template });
    m.changed = labels(r.data.changed); m.note = r.data.note; undoMap.set(m, before);
    drawForm(); drawPreview(); flash(r.data.changed);
    await saveNow(); await addVersion(`Gobby: ${r.data.note || 'edited'}`);
  }
  thread.push(m); keepThread(); drawThread();
}
async function undo(i) {
  const m = thread[i], before = m && undoMap.get(m);
  if (!before) return;
  doc.content = before; m.undone = true; undoMap.delete(m);
  drawForm(); drawPreview(); drawThread(); keepThread();
  await saveNow(); await addVersion(`Undid Gobby's change${m.note ? ': ' + m.note : ''}`);
}
async function uploadInto() {
  const [f] = await JG.files.pick(JG.files.RESUME_TYPES);
  if (!f) return;
  if (!isEmpty() && !(await JG.confirm('Replace this resume with the upload?', { body: 'What\'s here now stays in History.', ok: 'Replace' }))) return;
  setTab('ask'); busy = true; askError = ''; thread.push({ role: 'user', content: `Uploaded ${f.name}` }); drawThread();
  try {
    const content = await JG.files.importResume(f);
    if (changedSinceVersion) await addVersion('Your edits');
    doc.content = P().normalize('resume', { ...content, template: doc.content.template });
    if (setup) { setup = null; keepSetup(); }
    busy = false; thread.push({ role: 'assistant', content: 'Got it. Your resume is in. Check each section, then ask me to make it stronger.' });
    drawForm(); drawPreview(); keepThread(); drawThread();
    await saveNow(); await addVersion(`Uploaded from ${f.name}`);
  } catch (e) { busy = false; thread.pop(); askError = e.data ? JG.aiError(e.data, e.status) : `<p>${esc(e.message)}</p>`; drawThread(); }
}

// ---------- history ----------
async function loadVersions() {
  const d = doc;
  const { data } = await sb().from('document_versions').select('id,note,created_at,content').eq('document_id', d.id).order('id', { ascending: false }).limit(50);
  if (d !== doc) return;
  versions = data || []; drawHistory();
}
function drawHistory() {
  const h = $('#bHist', root);
  if (!h) return;
  h.hidden = !histOpen;
  $('.bbody', root).classList.toggle('hist-open', histOpen);
  if (!histOpen) return;
  h.innerHTML = `<div class="hh"><h3>History</h3><button class="iconbtn" data-act="closehist" aria-label="Close history">×</button></div>
   <ol>${versions ? versions.map((v, i) => `<li><button data-ver="${i}" aria-current="${!!(viewing && viewing.id === v.id)}"><b>Version ${versions.length - i}${i === 0 ? ', latest' : ''}</b><span>${esc(v.note || 'Saved')}</span><span>${JG.ago(v.created_at)}</span></button></li>`).join('') || '<li class="empty">No versions yet.</li>' : '<li class="empty">Loading…</li>'}</ol>
   <form class="hf" id="bVerForm"><input class="inp" id="bVerNote" placeholder="Name this version" maxlength="100" aria-label="Version name"><button class="btn sm">Save version</button></form>`;
}
async function restore() {
  const v = viewing;
  if (!v) return;
  if (changedSinceVersion) await addVersion('Your edits');
  doc.content = P().normalize(doc.kind, v.content); viewing = null;
  drawForm(); drawPreview(); await saveNow(); await addVersion(`Restored version ${v.n}`);
  JG.toast(`Restored version ${v.n}.`);
}

// ---------- menus: Download, and on phones the ⋯ menu (Style, History, Download) ----------
let menuFrom = null;
function closeMenus(refocus) {
  const had = $$('.pop', root).length;
  $$('.pop', root).forEach((p) => p.remove());
  $$('[aria-haspopup=menu][aria-expanded=true]', root).forEach((b) => b.setAttribute('aria-expanded', 'false'));
  if (had && refocus && menuFrom && document.contains(menuFrom)) menuFrom.focus();
  menuFrom = null;
}
function openMenu(btn, html) {
  closeMenus(); menuFrom = btn; btn.setAttribute('aria-expanded', 'true');
  btn.insertAdjacentHTML('afterend', `<div class="pop" role="menu">${html}</div>`);
  const first = btn.parentNode.querySelector('.pop [role^=menuitem]'); if (first) first.focus();
}
root.addEventListener('keydown', (e) => {
  const pop = e.target.closest && e.target.closest('.pop'); if (!pop) return;
  const items = $$('[role^=menuitem]', pop), i = items.indexOf(e.target);
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return closeMenus(true); }
  if (e.key === 'Tab') return closeMenus();
  const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
  if (to === null) return;
  e.preventDefault(); items[(to + items.length) % items.length].focus();
});
const dlItems = () => `<button role="menuitem" data-dl="pdf">${JG.icon('file')}PDF, best for applying</button><button role="menuitem" data-dl="docx">${JG.icon('edit')}Word, to edit in Word or Google Docs</button>`;
// ---------- download ----------
async function download(type, btn) {
  closeMenus();
  const b = $('[data-act=dl]', root), was = b.innerHTML, phone = !b.offsetParent;
  b.disabled = true; b.textContent = type === 'pdf' ? 'Making PDF…' : 'Making Word file…';
  if (phone) JG.toast(type === 'pdf' ? 'Making your PDF…' : 'Making your Word file…', { ms: 2500 });
  try { if (pendingSave) await saveNow(); await P().download(doc.kind, viewing ? viewing.content : doc.content, type); }
  catch (e) { JG.toast(e.message || 'Couldn\'t make that file. Try again.'); console.warn(e); }
  finally { b.disabled = false; b.innerHTML = was; }
}

// ---------- events ----------
root.addEventListener('input', (e) => {
  const t = e.target;
  if (!doc) return;
  if (t.id === 'bTitle') { doc.title = t.value; queueSave(); return; }
  if (t.id === 'sTarget' && setup) { setup.target = t.value.slice(0, 120); keepSetup(); return; }
  if (t.dataset.lookup !== undefined) { clearTimeout(lookT); lookT = setTimeout(() => lookUp(t), 350); }
  if (t.dataset.path) {
    setPath(doc.content, t.dataset.path, readField(t)); edited();
    const en = t.closest('.entry');
    if (en && /\.(title|org|school|name|label)$/.test(t.dataset.path)) {
      const it = doc.content[en.dataset.arr][en.dataset.i];
      en.querySelector('.eh span').textContent = [it.title, it.org].filter(Boolean).join(', ') || it.school || it.name || it.label || 'New entry';
    }
  }
  if (t.id === 'bInput') { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
});
root.addEventListener('change', (e) => {
  const t = e.target;
  if (!doc) return;
  if (t.id === 'bTpl') { doc.content.template = t.value; edited(); }
  if (t.id === 'bJob') {
    job = jobs.find((j) => j.id === t.value) || null; doc.job_id = job ? job.id : null;
    if (job && doc.kind === 'cover_letter' && !doc.content.recipient.company && job.company) { doc.content.recipient.company = job.company; drawForm(); drawPreview(); }
    queueSave(); drawThread();
  }
  if (t.id === 'bRes') { letterResume = resumes.find((r) => r.id === t.value) || null; try { localStorage.setItem('jg-letter-resume:' + doc.id, t.value); } catch {} }
});
root.addEventListener('toggle', (e) => { const d = e.target; if (d.tagName === 'DETAILS' && d.dataset.s) d.open ? open.add(d.dataset.s) : open.delete(d.dataset.s); }, true);
root.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('.lookup', root).forEach((b) => { b.hidden = true; }); });
root.addEventListener('keydown', (e) => { if (e.target.id === 'bInput' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const t = e.target; send(t.value); t.value = ''; t.style.height = 'auto'; } });
root.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'bAsk') { const t = $('#bInput', root); send(t.value); t.value = ''; t.style.height = 'auto'; }
  if (e.target.id === 'bVerForm') { const n = $('#bVerNote', root); addVersion(n.value.trim() || 'Saved by you').then(() => JG.toast('Version saved.')); n.value = ''; }
});
root.addEventListener('click', async (e) => {
  const t = e.target.closest('button,a');
  if (!e.target.closest('.lookwrap')) $$('.lookup', root).forEach((b) => { b.hidden = true; });
  if (!t || !doc) { if (!e.target.closest('.pop')) closeMenus(); return; }
  if (!t.closest('.pop') && t.dataset.act !== 'dl' && t.dataset.act !== 'more') closeMenus();
  const c = doc.content;
  if (t.dataset.tab) return setTab(t.dataset.tab);
  // guided setup
  if (t.dataset.sact) {
    const a = t.dataset.sact;
    if (a === 'next') return stepTo(setup.step + 1);
    if (a === 'back') return stepTo(setup.step - 1);
    if (a === 'exit' || a === 'mine') return endSetup('edit');
    if (a === 'write') return writeUp();
  }
  if (t.dataset.schap !== undefined && setup) return stepTo(STEPS.findIndex(([k]) => k === CHAPTERS[+t.dataset.schap][1][0]));
  if (t.dataset.sadd) return addFromSetup(t.dataset.sadd);
  const sx = [...t.attributes].find((x) => x.name.startsWith('data-sex-'));
  if (sx) return addFromSetup(sx.name.slice(9), sx.value);
  if (t.dataset.saward) return addFromSetup('awards', t.dataset.saward);
  if (t.dataset.stgt !== undefined && setup) { const v = t.dataset.stgt, cur = setup.target.trim(); setup.target = (cur && !cur.toLowerCase().includes(v.toLowerCase()) ? `${cur}, ${v}` : cur || v).slice(0, 120); keepSetup(); return drawForm(); }
  if (t.dataset.sskill) { toggleIn(c.skills, t.dataset.sskill); edited(); return drawForm(); }
  if (t.dataset.scert) {
    let i = certIndex(); if (i < 0) { c.extras.push({ label: 'Certifications', items: [] }); i = c.extras.length - 1; }
    toggleIn(c.extras[i].items, t.dataset.scert); if (!c.extras[i].items.length) c.extras.splice(i, 1);
    edited(); return drawForm();
  }
  if (t.dataset.sdel) {
    const [arr, i] = t.dataset.sdel.split('.'), it = c[arr][+i];
    if (it && Object.values(it).some((v) => (Array.isArray(v) ? v.length : v && v !== it.kind)) && !(await JG.confirm('Remove this entry?', { ok: 'Remove', danger: true }))) return;
    c[arr].splice(+i, 1); edited(); return drawForm();
  }
  if (t.dataset.pick !== undefined) return pickLookup(t);
  if (t.dataset.probe) {
    const [arr, i] = t.dataset.probe.split('.'), it = c[arr][+i] || {}, what = [it.title || it.name, it.org].filter(Boolean).join(' at ') || 'this entry';
    if (setup) endSetup('ask');
    return send(`Ask me 2 short questions so you can write better bullet points for "${what}". Don't change my resume until I answer.`);
  }
  if (t.dataset.toawards !== undefined) {
    const i = +t.dataset.toawards, x = c.extras[i];
    if (!x) return;
    c.awards.push(...x.items.map((title) => ({ ...BLANK.awards(), title: title.slice(0, 160) }))); c.extras.splice(i, 1);
    open.add('awards'); edited(); drawForm(); return JG.toast('Moved into Awards and honors. Add who gave each one and when.');
  }
  if (t.dataset.q) { const q = t.dataset.q; if (q === '#setup') return startSetup(); if (q === '#upload') return uploadInto(); if (q === '#job') { const s = $('#bJob', root); if (s) s.focus(); JG.toast(jobs.length ? 'Pick the job to tailor it to.' : 'Add a job on your dashboard first, or paste the job posting here.'); return; } return send(q); }
  if (t.dataset.undo) return undo(+t.dataset.undo);
  if (t.dataset.move) {
    e.preventDefault();
    const o = c.order, i = o.indexOf(t.dataset.key), j = i + (t.dataset.move === 'up' ? -1 : 1);
    if (i < 0 || j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]]; drawForm(); edited(); return;
  }
  if (t.dataset.add) { const a = t.dataset.add; c[a].push(BLANK[a]()); open.add(a); drawForm(); edited(); const en = $$(`.entry[data-arr="${a}"]`, root).pop(); if (en) en.querySelector('input').focus(); return; }
  if (t.dataset.eact) {
    const en = t.closest('.entry'), arr = c[en.dataset.arr], i = +en.dataset.i;
    if (t.dataset.eact === 'del') { const it = arr[i]; if (Object.values(it).some((v) => (Array.isArray(v) ? v.length : v)) && !(await JG.confirm('Remove this entry?', { ok: 'Remove', danger: true }))) return; arr.splice(i, 1); }
    else { const j = i + (t.dataset.eact === 'up' ? -1 : 1); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
    drawForm(); edited(); return;
  }
  switch (t.dataset.act) {
    case 'menu': return JG.sideOpen(true);
    case 'setup': return startSetup();
    case 'newresume': e.preventDefault(); return JG.views.dash && JG.views.dash.newResume();
    case 'history': closeMenus(); histOpen = !histOpen; drawHistory(); if (histOpen && !versions) loadVersions(); return;
    case 'closehist': histOpen = false; viewing = null; drawHistory(); drawPreview(); return;
    case 'restore': return restore();
    case 'current': viewing = null; drawPreview(); drawHistory(); return;
    case 'dl': if ($('.pop', t.parentNode)) return closeMenus(); return openMenu(t, dlItems());
    case 'more': {
      if ($('.pop', t.parentNode)) return closeMenus();
      const cur = doc.content.template;
      return openMenu(t, `<div class="plabel" role="presentation">Style</div>${TPLS.map(([v, l]) => `<button role="menuitemradio" aria-checked="${cur === v}" data-tpl="${v}">${cur === v ? JG.icon('check') : '<i class="ic"></i>'}${l}</button>`).join('')}
        <hr role="separator"><button role="menuitem" data-act="history">${JG.icon('clock')}History</button>${dlItems()}`);
    }
  }
  if (t.dataset.tpl) { doc.content.template = t.dataset.tpl; $('#bTpl', root).value = t.dataset.tpl; edited(); closeMenus(true); return JG.toast(`Style: ${(TPLS.find((x) => x[0] === t.dataset.tpl) || [])[1]}`, { ms: 1800 }); }
  if (t.dataset.dl) return download(t.dataset.dl);
  if (t.dataset.ver !== undefined) {
    const i = +t.dataset.ver, v = versions[i];
    viewing = { ...v, n: versions.length - i };
    if (matchMedia('(max-width:1000px)').matches) { histOpen = false; setTab('preview'); } // on phones, show the version itself
    drawPreview(); drawHistory();
  }
});

JG.views.doc = { show, leave, open: openDoc };
JG.docs = { create, open: openDoc };
})();
