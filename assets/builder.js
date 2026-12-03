// The resume and cover letter builder: edit on the left (or ask JobGoblin to), see the finished page on the right.
// Every change saves by itself, JobGoblin's edits can be undone, and History keeps earlier versions.
(() => {
const JG = window.JG, { $, $$, esc } = JG;
const root = $('#vDoc');
const P = () => JG.paper;
const sb = () => JG.sb;
const LABEL = { name: 'Contact', email: 'Contact', phone: 'Contact', location: 'Contact', links: 'Contact', headline: 'Headline', summary: 'Summary', experience: 'Experience', education: 'Education', projects: 'Projects', skills: 'Skills', extras: 'More sections', order: 'Section order', paragraphs: 'Letter', greeting: 'Letter', closing: 'Letter', date: 'Letter', recipient: 'Who it\'s for' };
const SEC = { summary: 'Summary', experience: 'Experience', education: 'Education', projects: 'Projects', skills: 'Skills', extras: 'More sections' };
let doc = null, jobs = [], resumes = [], job = null, letterResume = null;
let saveT = null, pendingSave = false, changedSinceVersion = false, lastVersionAt = 0;
let thread = [], busy = false, tab = 'edit', viewing = null, versions = null, histOpen = false, pendingAsk = null, fid = 0, askError = '';
const open = new Set();
let ro = null;
const undoMap = new WeakMap();
const clone = (x) => JSON.parse(JSON.stringify(x));
const isEmpty = () => doc.kind === 'resume'
  ? !doc.content.experience.length && !doc.content.education.length && !doc.content.skills.length && !doc.content.summary.trim() && !doc.content.projects.length
  : !doc.content.paragraphs.length;

// ---------- creating documents (used by the dashboard and the setup wizard) ----------
async function create(kind, { title, content, job_id, note } = {}) {
  const c = P().normalize(kind, content || P().blank[kind]());
  const { data, error } = await sb().from('documents').insert({ kind, title: (title || (kind === 'resume' ? 'My resume' : 'Cover letter')).slice(0, 120), content: c, job_id: job_id || null }).select('id').single();
  if (error) { JG.toast('Couldn\'t create that. Try again.'); return null; }
  await sb().from('document_versions').insert({ document_id: data.id, content: c, note: note || 'Started' });
  return data.id;
}
function openDoc(id, ask) { pendingAsk = { id, ask }; JG.go('#/doc/' + id); }

// ---------- showing a document ----------
async function show(id) {
  root.innerHTML = `<div class="builder"><div class="bhead"><a class="back" href="#/">${JG.icon('back')}<span>Dashboard</span></a><span class="saved">Loading…</span></div></div>`;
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
  tab = ask || isEmpty() ? 'ask' : 'edit';
  draw();
  if (ask) send(ask);
}

function draw() {
  root.innerHTML = `<div class="builder" data-tab="${tab}">
  <div class="bhead">
   <button class="menu" data-act="menu" aria-label="Open menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
   <a class="back" href="#/">${JG.icon('back')}<span>Dashboard</span></a>
   <input class="btitle" id="bTitle" value="${esc(doc.title)}" aria-label="Document name" maxlength="120">
   <span class="saved" id="bSaved" aria-live="polite">Saved</span>
   <div class="spacer"></div>
   <select id="bTpl" aria-label="Look"><option value="classic">Classic</option><option value="modern">Modern</option><option value="compact">Compact</option></select>
   <button class="btn sm" data-act="history">${JG.icon('clock')}History</button>
   <div class="menuwrap"><button class="btn sm primary" data-act="dl" aria-haspopup="menu" aria-expanded="false">${JG.icon('down')}Download</button></div>
  </div>
  <div class="bbody" style="position:relative">
   <div class="bpanel">
    <div class="btabs" role="tablist">
     <button role="tab" data-tab="edit" aria-selected="${tab === 'edit'}">Edit</button>
     <button role="tab" data-tab="ask" aria-selected="${tab === 'ask'}">Ask JobGoblin</button>
     <button role="tab" class="pv" data-tab="preview" aria-selected="${tab === 'preview'}">Preview</button>
    </div>
    <div class="bedit" id="bEdit"${tab === 'ask' ? ' hidden' : ''}></div>
    <div class="bchat" id="bChat"${tab !== 'ask' ? ' hidden' : ''}>
     <div class="thread" id="bThread" aria-live="polite"></div>
     <div><div class="quick" id="bQuick"></div>
      <form class="bcomp" id="bAsk" autocomplete="off"><div class="box"><textarea id="bInput" rows="1" placeholder="Ask JobGoblin to change something" aria-label="Message JobGoblin about this ${doc.kind === 'resume' ? 'resume' : 'cover letter'}"></textarea>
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
  if (doc.kind === 'cover_letter') {
    el.innerHTML =
      details('to', 'Who it\'s for', `<label class="fld">Job<select id="bJob">${jobOptions()}</select><small>Pick one of your saved jobs so JobGoblin can match the letter to it.</small></label>
        ${fld('Hiring manager', 'recipient.name', c.recipient.name, { hint: 'if you know it' })}
        <div class="grid2">${fld('Their title', 'recipient.title', c.recipient.title)}${fld('Company', 'recipient.company', c.recipient.company)}</div>
        ${fld('Company address', 'recipient.address', c.recipient.address, { hint: 'optional' })}`) +
      details('letter', 'Letter', `${fld('Date', 'date', c.date)}${fld('Greeting', 'greeting', c.greeting)}
        ${fld('Letter', 'paragraphs', c.paragraphs.join('\n\n'), { area: 1, rows: 14, kind: 'paras', hint: 'leave a blank line between paragraphs', ph: 'Write your letter here, or ask JobGoblin for a first draft.' })}
        ${fld('Closing', 'closing', c.closing)}`) +
      details('you', 'Your details', `${fld('Your name', 'name', c.name)}<div class="grid2">${fld('Email', 'email', c.email, { type: 'email' })}${fld('Phone', 'phone', c.phone, { type: 'tel' })}</div>${fld('City and state', 'location', c.location)}`) +
      details('src', 'Resume JobGoblin uses', resumes.length ? `<label class="fld">Resume<select id="bRes">${resumes.map((r) => `<option value="${r.id}"${letterResume && letterResume.id === r.id ? ' selected' : ''}>${esc(r.title)}</option>`).join('')}</select><small>JobGoblin takes facts about you from this resume.</small></label>` : '<p class="empty-note">You don\'t have a resume yet. JobGoblin will ask you about your experience instead, or you can <a href="#/" data-act="newresume">make a resume first</a>.</p>');
    return;
  }
  const sec = (k) => {
    if (k === 'summary') return details(k, SEC[k], fld('Summary', 'summary', c.summary, { area: 1, rows: 3, hint: 'optional, 1 to 3 lines', ph: 'Hard-working junior looking for a part-time job in retail.' }), 1);
    if (k === 'skills') return details(k, SEC[k], fld('Skills', 'skills', c.skills.join(', '), { area: 1, rows: 3, kind: 'list', hint: 'separate with commas', ph: 'Customer service, Excel, Bilingual (English and Spanish)' }), 1);
    if (k === 'experience') return details(k, SEC[k], c.experience.map((e, i) => entry('experience', i, [e.title, e.org].filter(Boolean).join(', ') || 'New experience',
      `<div class="grid2">${fld('Role', `experience.${i}.title`, e.title, { ph: 'Cashier' })}${fld('Where', `experience.${i}.org`, e.org, { ph: 'Publix' })}</div>
       <div class="grid3">${fld('City', `experience.${i}.location`, e.location)}${fld('Start', `experience.${i}.start`, e.start, { ph: 'Jun 2025' })}${fld('End', `experience.${i}.end`, e.end, { ph: 'Present' })}</div>
       ${fld('What you did', `experience.${i}.bullets`, lines(e.bullets), { area: 1, rows: 4, kind: 'lines', hint: 'one per line' })}`)).join('') +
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
    if (k === 'extras') return details(k, SEC[k], c.extras.map((e, i) => entry('extras', i, e.label || 'New section',
      `${fld('Section name', `extras.${i}.label`, e.label, { ph: 'Awards, Languages, Certifications' })}${fld('Items', `extras.${i}.items`, lines(e.items), { area: 1, rows: 3, kind: 'lines', hint: 'one per line' })}`)).join('') +
      `<button type="button" class="btn sm addbtn" data-add="extras">${JG.icon('plus')}Add a section</button>`, 1);
    return '';
  };
  el.innerHTML = details('contact', 'Contact', `${fld('Full name', 'name', c.name)}${fld('Headline', 'headline', c.headline, { hint: 'optional', ph: 'Rising senior looking for a summer job' })}
    <div class="grid2">${fld('Email', 'email', c.email, { type: 'email' })}${fld('Phone', 'phone', c.phone, { type: 'tel' })}</div>
    ${fld('City and state', 'location', c.location, { ph: 'Miami, FL' })}${fld('Links', 'links', lines(c.links), { area: 1, rows: 2, kind: 'lines', hint: 'optional, one per line', ph: 'linkedin.com/in/yourname' })}`) + c.order.map(sec).join('');
}
const jobOptions = () => `<option value="">${jobs.length ? 'No job picked' : 'No saved jobs yet'}</option>` + jobs.map((j) => `<option value="${j.id}"${job && job.id === j.id ? ' selected' : ''}>${esc(j.title)}${j.company ? ' at ' + esc(j.company) : ''}</option>`).join('');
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
  experience: () => ({ title: '', org: '', location: '', start: '', end: '', bullets: [] }),
  education: () => ({ school: '', degree: '', location: '', start: '', end: '', details: [] }),
  projects: () => ({ name: '', role: '', start: '', end: '', bullets: [] }),
  extras: () => ({ label: '', items: [] }),
};

// ---------- saving and versions ----------
const setSaved = (t) => { const s = $('#bSaved', root); if (s) s.textContent = t; };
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
    ? 'Let\'s build your resume together. Tell me where you go to school and about any jobs, volunteering, clubs or sports you\'ve done, and I\'ll write it up. Already have a resume? Upload it and I\'ll bring it in.'
    : 'Ask me to change anything: stronger bullet points, a short summary, tailoring it to a job, or fitting it on one page. I edit it directly, and you can undo any change.';
  return doc.content.paragraphs.length
    ? 'Ask me to change anything: shorter, more confident, or a closer match to the job.'
    : (job ? `I'll write a first draft for the ${esc(job.title)} job${job.company ? ' at ' + esc(job.company) : ''}, using your resume.` : 'Pick the job this letter is for in the Edit tab, or just tell me the role and company, and I\'ll write a first draft.');
}
function quick() {
  if (doc.kind === 'resume') {
    if (isEmpty()) return [['Build it with me', 'Help me build my resume step by step. Ask me one question at a time.'], ['Upload my resume', '#upload']];
    return [['Make my bullets stronger', 'Make my bullet points stronger and more specific, without making anything up.'], ['Write a short summary', 'Write a short summary for the top of my resume.'],
      ['Tailor it to a job', job ? `Tailor my resume to the ${job.title} job${job.company ? ' at ' + job.company : ''}. Keep everything truthful and tell me what you changed.` : '#job'],
      ['Fix grammar and consistency', 'Fix any grammar, spelling and formatting inconsistencies.'], ['Fit it on one page', 'Tighten it so it fits on one page.']];
  }
  if (!doc.content.paragraphs.length) return [['Write a first draft', 'Write a first draft of my cover letter for this job.']];
  return [['Make it shorter', 'Make it shorter, around 220 words.'], ['Sound more confident', 'Make it sound more confident without bragging.'], ['Match the job posting', 'Make it match the job posting more closely.'], ['Fix grammar', 'Fix any grammar and spelling mistakes.']];
}
function drawThread() {
  const th = $('#bThread', root);
  if (!th) return;
  const bot = (html) => `<div class="tmsg bot"><svg class="mini" aria-hidden="true"><use href="#gob"/></svg><div>${html}</div></div>`;
  th.innerHTML = (doc.kind === 'resume' ? `<label class="fld" style="margin-bottom:4px">Tailoring for<select id="bJob">${jobOptions()}</select></label>` : '') +
    bot(`<p>${intro()}</p>`) +
    thread.map((m, i) => m.role === 'user' ? `<div class="tmsg me">${esc(m.content)}</div>`
      : bot(JG.md(m.content) + (m.changed && m.changed.length ? `<div class="change">${m.undone ? 'Undone.' : `<span>Changed: <b>${esc(m.changed.join(', '))}</b></span>${undoMap.has(m) ? `<button class="btn sm quiet" data-undo="${i}">Undo</button>` : ''}`}</div>` : ''))).join('') +
    (askError ? bot(askError) : '') +
    (busy ? bot(`<div class="thinking"><span class="dot"></span><span class="dot"></span><span class="dot"></span>${doc.kind === 'resume' ? 'Working on your resume' : 'Working on your letter'}</div>`) : '');
  $('#bQuick', root).innerHTML = busy ? '' : quick().map(([t, q]) => `<button type="button" data-q="${esc(q)}">${esc(t)}</button>`).join('');
  th.scrollTop = th.scrollHeight;
}
const labels = (keys = []) => [...new Set(keys.map((k) => LABEL[k] || k))];
async function send(text) {
  text = String(text || '').trim();
  if (busy || !text || !doc) return;
  if (tab !== 'ask') setTab('ask');
  askError = ''; thread.push({ role: 'user', content: text }); busy = true; drawThread();
  const d = doc;
  if (pendingSave) await saveNow();
  if (changedSinceVersion) await addVersion('Your edits');
  const before = clone(d.content);
  const body = { mode: 'assist', kind: d.kind, content: d.content, messages: thread.slice(-12).map(({ role, content }) => ({ role, content })) };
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
    await saveNow(); await addVersion(`JobGoblin: ${r.data.note || 'edited'}`);
  }
  thread.push(m); keepThread(); drawThread();
}
async function undo(i) {
  const m = thread[i], before = m && undoMap.get(m);
  if (!before) return;
  doc.content = before; m.undone = true; undoMap.delete(m);
  drawForm(); drawPreview(); drawThread(); keepThread();
  await saveNow(); await addVersion(`Undid JobGoblin's change${m.note ? ': ' + m.note : ''}`);
}
async function uploadInto() {
  const [f] = await JG.files.pick(JG.files.RESUME_TYPES);
  if (!f) return;
  if (!isEmpty() && !confirm('Replace what\'s in this resume with the one you upload? The current version stays in History.')) return;
  setTab('ask'); busy = true; askError = ''; thread.push({ role: 'user', content: `Uploaded ${f.name}` }); drawThread();
  try {
    const content = await JG.files.importResume(f);
    if (changedSinceVersion) await addVersion('Your edits');
    doc.content = P().normalize('resume', { ...content, template: doc.content.template });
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

// ---------- download ----------
function closeMenus() { $$('.pop', root).forEach((p) => p.remove()); $$('[aria-expanded=true][data-act=dl]', root).forEach((b) => b.setAttribute('aria-expanded', 'false')); }
async function download(type, btn) {
  closeMenus();
  const b = $('[data-act=dl]', root), was = b.innerHTML;
  b.disabled = true; b.textContent = type === 'pdf' ? 'Making PDF…' : 'Making Word file…';
  try { if (pendingSave) await saveNow(); await P().download(doc.kind, viewing ? viewing.content : doc.content, type); }
  catch (e) { JG.toast(e.message || 'Couldn\'t make that file. Try again.'); console.warn(e); }
  finally { b.disabled = false; b.innerHTML = was; }
}

// ---------- events ----------
root.addEventListener('input', (e) => {
  const t = e.target;
  if (!doc) return;
  if (t.id === 'bTitle') { doc.title = t.value; queueSave(); return; }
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
root.addEventListener('keydown', (e) => { if (e.target.id === 'bInput' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const t = e.target; send(t.value); t.value = ''; t.style.height = 'auto'; } });
root.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'bAsk') { const t = $('#bInput', root); send(t.value); t.value = ''; t.style.height = 'auto'; }
  if (e.target.id === 'bVerForm') { const n = $('#bVerNote', root); addVersion(n.value.trim() || 'Saved by you').then(() => JG.toast('Version saved.')); n.value = ''; }
});
root.addEventListener('click', async (e) => {
  const t = e.target.closest('button,a');
  if (!t || !doc) { if (!e.target.closest('.pop')) closeMenus(); return; }
  if (!t.closest('.pop') && t.dataset.act !== 'dl') closeMenus();
  const c = doc.content;
  if (t.dataset.tab) return setTab(t.dataset.tab);
  if (t.dataset.q) { const q = t.dataset.q; if (q === '#upload') return uploadInto(); if (q === '#job') { const s = $('#bJob', root); if (s) s.focus(); JG.toast(jobs.length ? 'Pick the job to tailor it to.' : 'Add a job on your dashboard first, or paste the job posting here.'); return; } return send(q); }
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
    if (t.dataset.eact === 'del') { const it = arr[i]; if (Object.values(it).some((v) => (Array.isArray(v) ? v.length : v)) && !confirm('Remove this entry?')) return; arr.splice(i, 1); }
    else { const j = i + (t.dataset.eact === 'up' ? -1 : 1); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
    drawForm(); edited(); return;
  }
  switch (t.dataset.act) {
    case 'menu': return JG.sideOpen(true);
    case 'newresume': e.preventDefault(); return JG.views.dash && JG.views.dash.newResume();
    case 'history': histOpen = !histOpen; drawHistory(); if (histOpen && !versions) loadVersions(); return;
    case 'closehist': histOpen = false; viewing = null; drawHistory(); drawPreview(); return;
    case 'restore': return restore();
    case 'current': viewing = null; drawPreview(); drawHistory(); return;
    case 'dl': {
      if ($('.pop', t.parentNode)) return closeMenus();
      t.setAttribute('aria-expanded', 'true');
      t.insertAdjacentHTML('afterend', `<div class="pop" role="menu"><button role="menuitem" data-dl="pdf">${JG.icon('file')}PDF, best for applying</button><button role="menuitem" data-dl="docx">${JG.icon('edit')}Word, to edit in Word or Google Docs</button></div>`);
      return;
    }
  }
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
