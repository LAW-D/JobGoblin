// The dashboard: next steps, the jobs you're going after, your resumes and cover letters, skills, and things to work on.
(() => {
const JG = window.JG, { $, $$, esc } = JG;
const root = $('#vDash');
const sb = () => JG.sb;
const STAGES = [['saved', 'Saved'], ['applied', 'Applied'], ['interview', 'Interview'], ['offer', 'Offer']];
const STATUS = { saved: 'Saved', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Closed' };
const RANK = { interview: 0, offer: 1, applied: 2, saved: 3, closed: 4 };
const DATE_LABEL = { saved: 'Apply by', applied: 'Follow up', interview: 'Interview', offer: 'Respond by', closed: 'Date' };
let apps = [], jobs = [], docs = [], vcount = {}, filter = null, loaded = false, failed = false, toOwner = false;
// page: 'home' (#/), 'jobs' (#/myjobs), 'docs' (#/docs). One view, one set of event handlers.
let page = 'home', ideaList = [], sortKey = 'status', sortDir = 1;
let jview = (() => { try { return localStorage.getItem('jg-jobs-view') || 'list'; } catch { return 'list'; } })();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())).replace(/-/g, '').slice(0, 10);
const icon = JG.icon;
const fmtDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

// ---------- loading ----------
async function show(pg) {
  page = pg === 'jobs' || pg === 'docs' ? pg : 'home';
  draw();
  await load();
  if (current()) draw();
  if (JG.owner && !revenue) loadRevenue();
  autopilot();
  if (toOwner) { toOwner = false; scrollToOwner(); }
}
// Owner tools live at the bottom of the dashboard; the profile menu jumps straight there.
function scrollToOwner() { const el = $('#dOwner', root); if (el && el.firstElementChild) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); const i = $('#oOn', root); if (i) i.focus({ preventScroll: true }); } }
const showOwner = () => { if (loaded && current()) scrollToOwner(); else toOwner = true; };
const current = () => !root.hidden;
async function load() {
  sb().from('applications').select('*').order('created_at', { ascending: false }).then((a) => { apps = a.error ? [] : a.data || []; if (current() && loaded) redraw('dApps'); });
  const [j, d, v] = await Promise.all([
    sb().from('jobs').select('*').order('updated_at', { ascending: false }),
    sb().from('documents').select('id,kind,title,job_id,updated_at').order('updated_at', { ascending: false }),
    sb().from('document_versions').select('document_id'),
  ]);
  failed = !!(j.error || d.error);
  if (failed) return;
  jobs = j.data; docs = d.data; vcount = {};
  (v.data || []).forEach((x) => { vcount[x.document_id] = (vcount[x.document_id] || 0) + 1; });
  loaded = true;
}

// ---------- drawing ----------
const MBAR = (title) => `<div class="mbar"><button class="menu" data-act="menu" aria-label="Open menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><b>${title}</b></div>`;
const ERR = () => (failed ? '<p class="errline">This page didn\'t load. <button type="button" class="btn sm" data-act="retry">Try again</button></p>' : '');
function draw() {
  const p = JG.profile || {};
  if (page === 'jobs') {
    root.innerHTML = `<div class="vscroll">${MBAR('My jobs')}<div class="dash page">${ERR()}
     <section class="sec" id="dJobs">${jobsSec()}</section>
     <section class="sec" id="dApps">${appsSec()}</section></div></div>`;
    return;
  }
  if (page === 'docs') {
    root.innerHTML = `<div class="vscroll">${MBAR('Resumes')}<div class="dash page">${ERR()}<section class="sec" id="dDocs">${docsSec()}</section></div></div>`;
    return;
  }
  root.innerHTML = `<div class="vscroll">${MBAR('JobGoblin')}
  <div class="dash">
   <div class="dtop" id="dTop">${top()}</div>
   <form class="ask" id="dAsk" autocomplete="off"><input id="dAskIn" placeholder="Ask Gobby anything about jobs, resumes or interviews" aria-label="Ask Gobby"><button class="send" aria-label="Ask Gobby"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></form>
   <div class="ideas" id="dIdeas" aria-label="Things to ask Gobby">${ideas()}</div>
   <div id="dNext">${next()}</div>
   ${ERR()}
   <div class="dgrid">
    <div>
     <section class="sec" id="dJobsMini">${jobsMini()}</section>
     <section class="sec" id="dDocsMini">${docsMini()}</section>
    </div>
    <div>
     <section class="sec side-sec about" id="dAbout">${aboutSec(p)}</section>
     <section class="sec side-sec" id="dSkills">${skillsSec(p)}</section>
     <section class="sec side-sec" id="dTodo">${todoSec(p)}</section>
     <section class="sec" id="dOwner">${ownerSec()}</section>
    </div>
   </div>
  </div></div>`;
}
const SECS = { dTop: top, dNext: next, dIdeas: ideas, dJobs: jobsSec, dJobsMini: jobsMini, dApps: appsSec, dDocs: docsSec, dDocsMini: docsMini, dAbout: () => aboutSec(JG.profile || {}), dSkills: () => skillsSec(JG.profile || {}), dTodo: () => todoSec(JG.profile || {}), dOwner: ownerSec };
// a change to jobs or documents also changes the dashboard's summaries and suggestions
const ALSO = { dJobs: ['dJobsMini', 'dIdeas', 'dApps'], dDocs: ['dDocsMini', 'dIdeas'], dNext: ['dIdeas'], dAbout: ['dIdeas'], dApps: ['dJobsMini', 'dJobs'] };
function redraw(...ids) {
  const all = new Set(); ids.forEach((id) => { all.add(id); (ALSO[id] || []).forEach((x) => all.add(x)); });
  for (const id of all) { const el = $('#' + id, root); if (el) el.innerHTML = SECS[id](); }
}

function top() {
  const n = JG.name().split(' ')[0], pl = JG.plan;
  const line = pl.trial ? `<b>${pl.plan === 'pro' ? 'Pro' : 'Plus'} trial</b>: ${JG.daysLeft()} day${JG.daysLeft() === 1 ? '' : 's'} left, until ${JG.day(pl.endsAt)}.`
    : pl.plan !== 'free' ? `You're on <b>${pl.plan === 'pro' ? 'Pro' : 'Plus'}</b>.` : 'You\'re on the free plan: 25 messages every 5 hours.';
  const up = pl.plan === 'free' || pl.trial ? !$('#upBtn').hidden : false;
  return `<div><h1>${JG.hello()}${n ? ', ' + esc(n) : ''}.</h1><p class="planline">${line}</p></div>${up ? `<button class="btn quiet" data-act="upgrade">See plans</button>` : ''}`;
}
// Things to ask or do, next to the question bar. Built from what the student has, so they're never generic filler.
const STEP_ICON = { setup: 'edit', newresume: 'file', addjob: 'brief', practice: 'chat', letter: 'letter', skills: 'star' };
const STAGE_WORDS = { high_school: 'a high school student', college: 'a college student', graduated: 'a recent graduate' };
function ideas() {
  if (!loaded) return '';
  const p = JG.profile || {}, out = [], hasResume = docs.some((d) => d.kind === 'resume'), name = (j) => j.company || j.title;
  const iv = jobs.find((j) => j.status === 'interview'), sv = jobs.find((j) => j.status === 'saved'), ap = jobs.find((j) => j.status === 'applied');
  const who = STAGE_WORDS[p.stage] || 'a student', career = (p.careers || [])[0], interest = (p.interests || [])[0], kind = ((p.looking_for || [])[0] || 'part-time job').toLowerCase();
  if (iv) out.push(['act', `Practice my ${name(iv)} interview`, 'practice:' + iv.id]);
  out.push(hasResume ? ['ask', 'Review my resume', 'Review my resume. Tell me the 3 changes that would help most, starting with the biggest.'] : ['act', 'Build my resume with Gobby', 'newresume']);
  if (sv && hasResume) out.push(['act', `Cover letter for ${name(sv)}`, 'letter:' + sv.id]);
  if (career) out.push(['ask', `First steps toward ${career}`, `I'm ${who} and I want to become a ${career}. What can I do this month to get started?`]);
  else if (interest) out.push(['ask', `Jobs that fit ${interest}`, `I'm ${who} interested in ${interest}. What ${kind}s fit that, and how do I get one?`]);
  out.push(['go', 'Find jobs near me', '#/jobs']);
  if (ap) out.push(['ask', `Follow up with ${name(ap)}`, `I applied to the ${ap.title} job${ap.company ? ' at ' + ap.company : ''}. Help me write a short, polite follow-up email.`]);
  out.push(['ask', 'Answer "Tell me about yourself"', `Help me answer "Tell me about yourself" in an interview. I'm ${who}${career ? ` aiming for ${career}` : ''}.`]);
  next(); // work out the next steps first so suggestions never repeat one
  const steps = new Set(next.acts || []);
  ideaList = out.filter(([k, , v]) => !(k === 'act' && steps.has(v))).slice(0, 3);
  return ideaList.map(([k, label, v], i) => (k === 'go' ? `<a class="idea" href="${esc(v)}">${esc(label)}</a>`
    : k === 'act' ? `<button type="button" class="idea" data-act="${esc(v)}">${esc(label)}</button>` : `<button type="button" class="idea" data-idea="${i}">${esc(label)}</button>`)).join('');
}
function next() {
  if (!loaded) return '';
  const p = JG.profile, s = [], hasResume = docs.some((d) => d.kind === 'resume');
  if (p !== undefined && !JG.setupDone(p)) s.push(['Finish setting up', 'Tell Gobby what you\'re looking for so its advice fits you.', 'Continue', 'setup']);
  if (!hasResume) s.push(['Make your resume', 'Upload the one you have, or build one with Gobby in a few minutes.', 'Start a resume', 'newresume']);
  if (!jobs.length) s.push(['Save a job you want', 'Track it from saved to offer, and get help applying.', 'Add a job', 'addjob']);
  const iv = jobs.find((j) => j.status === 'interview');
  if (iv) s.push([`Practice for your ${esc(iv.company || iv.title)} interview`, 'Gobby asks real interview questions and tells you how to improve.', 'Practice', 'practice:' + iv.id]);
  const nl = jobs.find((j) => j.status === 'saved' && !docs.some((d) => d.kind === 'cover_letter' && d.job_id === j.id));
  if (hasResume && nl) s.push([`Write a cover letter for ${esc(nl.company || nl.title)}`, 'Gobby drafts it from your resume and the job.', 'Write it', 'letter:' + nl.id]);
  if (hasResume && jobs.length && !(p && p.skills && p.skills.length)) s.push(['List your skills', 'They help Gobby match you to the right jobs.', 'Add skills', 'skills']);
  const shown = s.slice(0, 3);
  next.acts = shown.map((x) => x[3]);
  if (!shown.length) return '';
  const ic = (act) => icon(STEP_ICON[act.split(':')[0]] || 'check');
  const [first, ...rest] = shown;
  const row = ([t, d, b, act]) => `<div class="step"><span class="sico" aria-hidden="true">${ic(act)}</span><div><b>${t}</b><span>${d}</span></div><button class="btn sm" data-act="${act}">${b}</button></div>`;
  return `<div class="next"><div class="step top"><span class="sico" aria-hidden="true">${ic(first[3])}</span><div><small>Next step</small><b>${first[0]}</b><span>${first[1]}</span></div><button class="btn primary" data-act="${first[3]}">${first[2]}</button></div>
    ${rest.length ? `<details class="moresteps"><summary>More steps (${rest.length})</summary>${rest.map(row).join('')}</details>` : ''}</div>`;
}
// ---------- dashboard summaries (the full lists live on My jobs and Resumes) ----------
function trackHTML(count) {
  return `<ol class="track" aria-label="Your job search">${STAGES.map(([k, l]) => `<li class="${k}${count[k] ? ' has' : ''}"><button data-stage="${k}" aria-pressed="${page === 'jobs' && filter === k}" aria-label="${count[k] || 0} ${l}"><span class="n">${count[k] || 0}</span><span class="lab">${l}</span></button></li>`).join('')}</ol>`;
}
const counts = () => { const c = {}; jobs.forEach((j) => { c[j.status] = (c[j.status] || 0) + 1; }); return c; };
function jobsMini() {
  const head = `<div class="sechead"><h2>Jobs</h2><div class="btns"><a class="btn sm" href="#/myjobs">Open My jobs</a></div></div>`;
  if (!loaded) return head + '<p class="empty-note">Loading…</p>';
  if (!jobs.length) return head + `<p class="empty-note">Nothing saved yet. Swipe through jobs near you, or add one you found yourself.</p><div class="btns row"><a class="btn sm primary" href="#/jobs">${icon('search')}Find jobs</a><button class="btn sm" data-act="addjob">${icon('plus')}Add a job</button></div>`;
  const soon = jobs.filter((j) => j.next_date && j.status !== 'closed').sort((a, b) => a.next_date.localeCompare(b.next_date)).slice(0, 3);
  const ready = apps.filter((a) => a.status === 'ready').length;
  return head + trackHTML(counts()) +
    (ready ? `<a class="readyline" href="#/myjobs">${icon('check')}${ready} application${ready === 1 ? '' : 's'} ready to review</a>` : '') +
    (soon.length ? `<ul class="soon">${soon.map((j) => `<li><span class="d">${fmtDate(j.next_date)}</span><span><b>${DATE_LABEL[j.status]}</b> · ${esc(j.title)}${j.company ? ', ' + esc(j.company) : ''}</span></li>`).join('')}</ul>` : '');
}
function docsMini() {
  const head = `<div class="sechead"><h2>Resumes</h2><div class="btns"><a class="btn sm" href="#/docs">Open Resumes</a></div></div>`;
  if (!loaded) return head + '<p class="empty-note">Loading…</p>';
  if (!docs.length) return head + `<p class="empty-note">No resume yet. Upload yours or build one with Gobby.</p><div class="btns row"><button class="btn sm primary" data-act="newresume">${icon('plus')}New resume</button><button class="btn sm" data-act="upload">${icon('upload')}Upload</button></div>`;
  return head + `<ul class="docs mini">${docs.slice(0, 3).map(docRow).join('')}</ul>` + (docs.length > 3 ? `<a class="morelink" href="#/docs">All ${docs.length} documents</a>` : '');
}
const VIEWS3 = [['list', 'List'], ['board', 'Board'], ['table', 'Table']];
function jobsSec() {
  const head = `<div class="sechead"><h2 class="ptitle">My jobs</h2><div class="btns"><a class="btn sm" href="#/jobs">${icon('search')}Find jobs</a><button class="btn sm primary" data-act="addjob">${icon('plus')}Add a job</button></div></div>`;
  if (!loaded) return head + '<p class="empty-note">Loading…</p>';
  if (!jobs.length) return `<div class="sechead"><h2 class="ptitle">My jobs</h2></div>` + emptyCard('brief', 'No saved jobs yet', 'Swipe through jobs near you and save the ones you like. For each one, Gobby writes the cover letter, tailors your resume and runs a practice interview.',
    `<a class="btn primary" href="#/jobs">${icon('search')}Swipe jobs near you</a><button type="button" class="btn" data-act="addjob">${icon('plus')}Add one you found</button>`);
  const seg = `<div class="seg vsw" role="radiogroup" aria-label="View">${VIEWS3.map(([k, l]) => `<button type="button" role="radio" aria-checked="${jview === k}" data-view="${k}">${l}</button>`).join('')}</div>`;
  const list = jobs.filter((j) => (filter && jview !== 'board' ? j.status === filter : true));
  const body = jview === 'board' ? boardHTML() : !list.length ? `<p class="empty-note">No jobs at ${STATUS[filter].toLowerCase()} yet.</p>` : jview === 'table' ? tableHTML(list) : `<ul class="jobs">${list.sort(byStatus).map(jobRow).join('')}</ul>`;
  return head + `<div class="jtools">${seg}${filter && jview !== 'board' ? `<button class="btn sm quiet" data-act="allfilter">${STATUS[filter]} only · show all</button>` : ''}</div>` + (jview === 'board' ? '' : trackHTML(counts())) + body;
}
// Where Gobby's application for this job stands, shown on the job itself.
const appFor = (j) => apps.find((a) => a.job_id === j.id);
function appBadge(j) {
  if (busyApps.has(j.id)) return '<span class="apb prep">Getting ready…</span>';
  const a = appFor(j); if (!a) return '';
  if (a.status === 'ready') return `<button type="button" class="apb ready" data-act="review:${esc(a.id)}">${icon('check')}Ready to review</button>`;
  if (a.status === 'applied') return '<span class="apb sent">Applied with Gobby</span>';
  if (a.status === 'failed') return `<button type="button" class="apb failed" data-act="retryapp:${esc(a.id)}">Didn't finish · Retry</button>`;
  return '<span class="apb prep">Getting ready…</span>';
}
// One useful next move per job, shown on wide screens (on phones the job sheet has them all).
function quickAct(j) {
  const q = { saved: docs.some((d) => d.kind === 'cover_letter' && d.job_id === j.id) ? ['Tailor resume', 'tailor'] : ['Cover letter', 'letter'], applied: ['Follow up', 'followup'], interview: ['Practice', 'practice'], offer: ['Ask Gobby', 'offerhelp'] }[j.status];
  return q ? `<button type="button" class="btn sm qa" data-act="${q[1]}:${j.id}">${q[0]}</button>` : '';
}
const byStatus = (a, b) => RANK[a.status] - RANK[b.status] || Date.parse(b.updated_at) - Date.parse(a.updated_at);
const statusSelect = (j, cls = '') => `<select class="pill s-${j.status}${cls}" data-status="${j.id}" aria-label="Status for ${esc(j.title)}">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${k === j.status ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
const dotsBtn = (j) => `<div class="menuwrap"><button class="iconbtn" data-jmenu="${j.id}" aria-haspopup="menu" aria-label="More for ${esc(j.title)}">${icon('dots')}</button></div>`;
function boardHTML() {
  const cols = [...STAGES, ['closed', 'Closed']];
  return `<div class="board">${cols.map(([k, l]) => {
    const items = jobs.filter((j) => j.status === k).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    return `<section class="col c-${k}" data-col="${k}" aria-label="${l}"><h3>${l}<span>${items.length}</span></h3><ul>${items.map((j) => `<li class="card" draggable="true" data-card="${j.id}">
      <button type="button" class="ct" data-act="job:${j.id}">${esc(j.title)}</button>
      <div class="c">${esc([j.company, j.location].filter(Boolean).join(', ')) || '&nbsp;'}</div>${appBadge(j)}
      ${j.next_date ? `<div class="when">${DATE_LABEL[j.status]}: ${fmtDate(j.next_date)}</div>` : ''}
      <div class="cfoot">${statusSelect(j, ' sm')}${dotsBtn(j)}</div></li>`).join('')}</ul>${k === 'saved' ? `<button class="addcard" data-act="addjob">${icon('plus')}Add a job</button>` : ''}</section>`;
  }).join('')}</div>`;
}
const COLS = [['title', 'Job'], ['company', 'Company'], ['status', 'Status'], ['next_date', 'Next step'], ['location', 'Location'], ['updated_at', 'Updated']];
function tableHTML(list) {
  const val = (j, k) => (k === 'status' ? RANK[j.status] : (j[k] || '').toString().toLowerCase());
  const rows = [...list].sort((a, b) => { const x = val(a, sortKey), y = val(b, sortKey); return (x === y ? 0 : x === '' ? 1 : y === '' ? -1 : x < y ? -1 : 1) * (x === '' || y === '' ? 1 : sortDir); });
  return `<div class="tablewrap"><table class="jt"><thead><tr>${COLS.map(([k, l]) => `<th aria-sort="${sortKey === k ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${k}">${l}${sortKey === k ? `<span aria-hidden="true">${sortDir > 0 ? ' ↑' : ' ↓'}</span>` : ''}</button></th>`).join('')}<th><span class="sr">Actions</span></th></tr></thead>
  <tbody>${rows.map((j) => `<tr data-job="${j.id}"><td><button type="button" class="ct" data-act="job:${j.id}">${esc(j.title)}</button>${appBadge(j)}</td><td>${esc(j.company || '')}</td><td>${statusSelect(j, ' sm')}</td>
   <td>${j.next_date ? `${DATE_LABEL[j.status]}: ${fmtDate(j.next_date)}` : ''}</td><td>${esc(j.location || '')}</td><td>${JG.ago(j.updated_at)}</td><td>${dotsBtn(j)}</td></tr>`).join('')}</tbody></table></div>`;
}
const jobRow = (j) => `<li class="job" data-job="${j.id}">
  <div class="pillwrap">${statusSelect(j)}</div>
  <div class="info"><button type="button" class="t ct" data-act="job:${j.id}">${esc(j.title)}</button><div class="c">${esc([j.company, j.location].filter(Boolean).join(', ')) || 'Add the company'}</div>${j.next_date ? `<div class="when">${DATE_LABEL[j.status]}: ${fmtDate(j.next_date)}</div>` : ''}${appBadge(j)}</div>
  <div class="rowacts">${quickAct(j)}${dotsBtn(j)}</div></li>`;
const emptyCard = (ic, title, text, btns) => `<div class="emptycard"><span class="eico" aria-hidden="true">${icon(ic)}</span><h3>${title}</h3><p>${text}</p><div class="btns">${btns}</div></div>`;
const docRow = (d) => {
  const j = jobs.find((x) => x.id === d.job_id), n = vcount[d.id] || 1;
  const what = j ? `For ${esc(j.title)}${j.company ? ' at ' + esc(j.company) : ''}. ` : '';
  return `<li class="doc"><div class="ico${d.kind === 'cover_letter' ? ' letter' : ''}">${icon(d.kind === 'resume' ? 'file' : 'letter')}</div>
    <div><a class="t" href="#/doc/${d.id}">${esc(d.title)}</a><div class="c">${what}Edited ${JG.ago(d.updated_at)}${n > 1 ? `, ${n} versions` : ''}.</div></div>
    <div class="rowacts"><a class="btn sm" href="#/doc/${d.id}">Open</a><div class="menuwrap"><button class="iconbtn" data-dmenu="${d.id}" aria-haspopup="menu" aria-label="More for ${esc(d.title)}">${icon('dots')}</button></div></div></li>`;
};
function docsSec() {
  const head = `<div class="sechead"><h2 class="ptitle">Resumes</h2><div class="btns"><button class="btn sm primary" data-act="newresume">${icon('plus')}New resume</button><button class="btn sm" data-act="upload">${icon('upload')}Upload resume</button><button class="btn sm" data-act="newletter">${icon('letter')}Cover letter</button></div></div>`;
  if (!loaded) return head + '<p class="empty-note">Loading…</p>';
  if (!docs.length) return `<div class="sechead"><h2 class="ptitle">Resumes</h2></div>` + emptyCard('file', 'No resume yet', 'Build one with Gobby step by step, or upload the one you have. Download it as a PDF or Word file anytime.',
    `<button type="button" class="btn primary" data-act="newresume">${icon('plus')}Build my first resume</button><button type="button" class="btn" data-act="upload">${icon('upload')}Upload one</button>`);
  const group = (kind, label) => { const g = docs.filter((d) => d.kind === kind); return g.length ? `<h3 class="grp">${label}<span>${g.length}</span></h3><ul class="docs">${g.map(docRow).join('')}</ul>` : ''; };
  return head + group('resume', 'Resumes') + group('cover_letter', 'Cover letters');
}
function aboutSec(p) {
  const rows = [['Looking for', p.looking_for], ['Interests', p.interests], ['Careers you\'re considering', p.careers], ['What matters most', p.goals]].filter(([, v]) => v && v.length);
  return `<div class="sechead"><h2>What you're after</h2>${rows.length ? '<button class="btn sm quiet" data-act="editprofile">Edit</button>' : ''}</div>` +
    (rows.length ? `<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd class="chips2">${v.map((x) => `<span class="tag plain">${esc(x)}</span>`).join('')}</dd></div>`).join('')}</dl>`
      : '<p class="empty-note">Tell Gobby what kind of job you want and what you\'re into, so its advice fits you.</p><button class="btn sm" data-act="editprofile">Set it up</button>');
}
function skillsSec(p) {
  const s = p.skills || [];
  return `<div class="sechead"><h2>Skills</h2></div>
   ${s.length ? `<div class="chips2">${s.map((x, i) => `<span class="tag">${esc(x)}<button type="button" data-delskill="${i}" aria-label="Remove ${esc(x)}">×</button></span>`).join('')}</div>` : '<p class="empty-note">Add skills like "Customer service", "Excel" or "Spanish". Gobby uses them to match you to jobs.</p>'}
   <form class="addline" id="dSkillForm" autocomplete="off"><input class="inp" id="dSkillIn" placeholder="Add a skill" maxlength="60" aria-label="Add a skill"><button class="btn sm">Add</button></form>`;
}
function todoSec(p) {
  const t = [...(p.todos || [])].sort((a, b) => a.done - b.done);
  return `<div class="sechead"><h2>Things to work on</h2><button class="btn sm quiet" data-act="suggest">${icon('bulb')}Suggest some</button></div>
   ${t.length ? `<ul class="todos">${t.map((x) => `<li class="todo${x.done ? ' done' : ''}"><input type="checkbox" id="td-${esc(x.id)}" data-todo="${esc(x.id)}"${x.done ? ' checked' : ''}><label for="td-${esc(x.id)}">${esc(x.text)}</label><button class="iconbtn x" data-deltodo="${esc(x.id)}" aria-label="Remove ${esc(x.text)}">×</button></li>`).join('')}</ul>`
     : '<p class="empty-note">Add goals like "Ask a teacher to be a reference", or let Gobby suggest a few based on the jobs you want.</p>'}
   <form class="addline" id="dTodoForm" autocomplete="off"><input class="inp" id="dTodoIn" placeholder="Add something to work on" maxlength="140" aria-label="Add something to work on"><button class="btn sm">Add</button></form>`;
}
// Changing the free trial needs a 6-digit code from the owner's authenticator app. Supabase checks the code;
// the database then only accepts the change from a login that passed that check in the last 10 minutes.
// The first time, this also sets the app up. Resolves true once a code is accepted.
async function ownerCode() {
  const mfa = sb().auth.mfa, oops = () => { JG.toast('Couldn\'t reach the code check. Try again.'); return false; };
  const { data: lf, error: le } = await mfa.listFactors();
  if (le || !lf) return oops();
  let factorId = ((lf.totp || [])[0] || {}).id, setup = null;
  if (!factorId) {
    // clear out any setup that was started and never finished, then start a new one
    for (const f of (lf.all || []).filter((f) => f.factor_type === 'totp' && f.status !== 'verified')) await mfa.unenroll({ factorId: f.id });
    const { data, error } = await mfa.enroll({ factorType: 'totp', friendlyName: 'JobGoblin owner' });
    if (error || !data) return oops();
    setup = data.totp; factorId = data.id;
  }
  return new Promise((done) => {
    let ok = false;
    const key = setup ? esc(String(setup.secret || '').replace(/(.{4})/g, '$1 ').trim()) : '';
    const d = JG.dialog(`<form class="codefm" autocomplete="off" novalidate><h2>${setup ? 'Set up your authenticator app' : 'Enter your code'}</h2>
      ${setup ? `<p class="sub">You do this once. After that, changing the free trial asks for a code from your phone.</p>
      <ol class="steps"><li>On your phone, open an authenticator app, like Google Authenticator or Microsoft Authenticator.</li>
       <li>Add an account and scan this code.<img class="qr" src="${esc(setup.qr_code)}" alt="QR code to scan with your authenticator app" width="176" height="176">
        <span class="hint">Can't scan it? Type this key into the app instead: <b class="key">${key}</b></span></li>
       <li>Type the 6-digit code the app shows.</li></ol>`
    : '<p class="sub">Open the authenticator app on your phone and type the 6-digit code for Gobby.</p>'}
      <label class="fld">6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="123456" required></label>
      <p class="errline" hidden></p><div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${setup ? 'Finish setup and save' : 'Save'}</button></div></form>`);
    const f = d.querySelector('form'), err = d.querySelector('.errline'), say = (m) => { err.hidden = !m; err.textContent = m || ''; };
    d.addEventListener('close', () => done(ok));
    f.code.focus();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = f.code.value.replace(/\D/g, '');
      if (code.length !== 6) return say('Type the 6 digits the app shows.');
      const btn = f.querySelector('.primary'); btn.disabled = true;
      const { error } = await mfa.challengeAndVerify({ factorId, code });
      btn.disabled = false;
      if (error) { f.code.select(); return say('That code didn\'t work. Codes change every 30 seconds, so check the app and try again.'); }
      ok = true; d.close();
    });
  });
}
// ---------- applications JobGoblin prepares (Plus: when you ask. Pro: autopilot picks jobs too) ----------
const paid = () => JG.plan && (JG.plan.plan === 'plus' || JG.plan.plan === 'pro');
const busyApps = new Set(); // job ids being prepared right now
function appsSec() {
  if (!loaded || !jobs.length) return ''; // nothing to apply to yet: no upsell either
  const pro = JG.plan && JG.plan.plan === 'pro', on = !!(JG.profile && JG.profile.autopilot);
  const head = '<div class="sechead"><h2>Applications</h2></div>';
  if (!paid()) return head + `<p class="empty-note">On Plus and Pro, Gobby gets each application ready for you: a resume tailored to the job, a cover letter, and answers to the questions the form will ask. You check it and press submit.</p><button class="btn sm" data-act="upgrade" style="margin-top:10px">See plans</button>`;
  const auto = pro ? `<label class="switch apauto"><input type="checkbox" id="apAuto"${on ? ' checked' : ''}><span>Autopilot<small>Each day Gobby picks up to 3 jobs that match you and gets the applications ready.</small></span></label>`
    : '<p class="empty-note" style="margin-bottom:10px">On Pro, autopilot also picks matching jobs for you every day. <button type="button" class="linkbtn" data-act="upgrade">See Pro</button></p>';
  const pending = [...busyApps].filter((jid) => !apps.some((a) => a.job_id === jid)).map((jid) => ({ id: '', job_id: jid, status: 'preparing' }));
  const sent = apps.filter((a) => a.status === 'applied').length;
  const rows = [...pending, ...apps.filter((a) => a.status !== 'applied')].map((a) => {
    const j = jobs.find((x) => x.id === a.job_id) || {}, st = busyApps.has(a.job_id) ? 'preparing' : a.status;
    const label = { preparing: 'Getting it ready…', ready: 'Ready for you', applied: 'Applied', failed: 'Didn\'t finish' }[st];
    const btn = st === 'ready' ? `<button class="btn sm primary" data-act="review:${esc(a.id)}">Review and apply</button>` : st === 'applied' ? `<button class="btn sm" data-act="review:${esc(a.id)}">Open</button>` : st === 'failed' ? `<button class="btn sm" data-act="retryapp:${esc(a.id)}">Try again</button>` : '';
    return `<li class="approw"><div class="info"><div class="t">${esc(j.title || 'A job you removed')}</div><div class="c">${esc(j.company || '')}${a.auto ? `${j.company ? ' · ' : ''}picked by autopilot` : ''}</div></div>
      <span class="apst ${st}">${label}</span><span class="btns">${btn}${a.id && st !== 'preparing' ? `<button class="iconbtn x" data-act="delapp:${esc(a.id)}" aria-label="Remove this application">×</button>` : ''}</span></li>`;
  });
  return head + auto + (rows.length ? `<ul class="apps">${rows.join('')}</ul>` : sent ? '' : '<p class="empty-note">Nothing yet. Open a job and choose "Get application ready", or save a job in Find jobs.</p>') +
    (sent ? `<p class="sentline">${sent} application${sent === 1 ? '' : 's'} sent. They show as "Applied" on each job.</p>` : '');
}
// Ask the server to build the application. Returns true when it's ready.
async function prepare(job, o = {}) {
  if (busyApps.has(job.id)) return false;
  if (!paid()) { JG.toast('Gobby prepares applications on Plus and Pro.', { action: 'See plans', onAction: JG.upgrade }); return false; }
  busyApps.add(job.id); if (current()) redraw('dApps');
  if (!o.quiet) JG.toast(`Getting your application for ${job.company || job.title} ready. This takes about a minute.`);
  const r = await JG.api('/api/doc', { mode: 'apply', jobId: job.id, auto: !!o.auto });
  busyApps.delete(job.id);
  const a = await sb().from('applications').select('*').order('created_at', { ascending: false }); if (!a.error) apps = a.data || [];
  if (r.ok && !r.data.existing) { const d = await sb().from('documents').select('id,kind,title,job_id,updated_at').order('updated_at', { ascending: false }); if (!d.error) docs = d.data; }
  if (current()) redraw('dApps', 'dDocs');
  if (!r.ok) { if (!o.quiet || r.data.code === 'noresume') JG.toast(r.data.error || 'Couldn\'t get that application ready.', r.data.code === 'paywall' || r.data.code === 'upsell' ? { action: 'See plans', onAction: JG.upgrade } : r.data.code === 'noresume' ? { action: 'Make a resume', onAction: newResume } : {}); return false; }
  const app = apps.find((x) => x.job_id === job.id);
  if (!o.quiet) JG.toast(`Your application for ${job.company || job.title} is ready.`, app ? { action: 'Review', onAction: () => { JG.go('#/myjobs'); reviewDialog(app); } } : {});
  return true;
}
// Pro autopilot: once a day, take the best-matching new listings, save them and prepare each application.
async function autopilot(force) {
  if (!(JG.plan && JG.plan.plan === 'pro' && JG.profile && JG.profile.autopilot)) return;
  const key = 'jg-autopilot-day', today = new Date().toISOString().slice(0, 10);
  try { if (!force && localStorage.getItem(key) === today) return; localStorage.setItem(key, today); } catch {}
  const { data, error } = await sb().rpc('job_feed', { lim: 3 });
  if (error || !data || data.needsLocation || !(data.jobs || []).length) { if (force && data && data.needsLocation) JG.toast('Tell Gobby where you want to work first.', { action: 'Find jobs', onAction: () => JG.go('#/jobs') }); return; }
  let made = 0;
  for (const l of data.jobs.slice(0, 3)) {
    const s = await sb().rpc('swipe_job', { listing: l.id, liked: true });
    if (s.error || !s.data || !s.data.jobId) continue;
    await load(); if (current()) redraw('dJobs');
    const job = jobs.find((x) => x.id === s.data.jobId);
    if (job && await prepare(job, { auto: true, quiet: true })) made++; else if (job) break; // stop at the first refusal (daily cap, no resume)
  }
  if (made) JG.toast(`Autopilot got ${made} application${made === 1 ? '' : 's'} ready for you.`);
}
function reviewDialog(a) {
  const j = jobs.find((x) => x.id === a.job_id) || {}, url = safeUrl(j.url), ans = Array.isArray(a.answers) ? a.answers : [];
  const mail = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(a.apply_email || '') ? a.apply_email : '';
  const file = (id, label) => (id && docs.some((d) => d.id === id) ? `<li><span>${label}</span><span class="btns"><a class="btn sm" href="#/doc/${esc(id)}" data-close>Open and edit</a><button type="button" class="btn sm" data-dl="${esc(id)}">${icon('down')}PDF</button></span></li>` : '');
  const d = dialog(`<div class="in review"><h2>${esc(j.title || 'Your application')}</h2><p class="sub">${esc(j.company || '')}${a.status === 'applied' ? ' · You marked this as applied.' : ''}</p>
    <ol class="rsteps">
     <li><b>Check your files.</b> Gobby only used what's in your resume. Read them once before you send them.<ul class="olist">${file(a.resume_doc, 'Resume for this job')}${file(a.letter_doc, 'Cover letter')}</ul></li>
     ${ans.length ? `<li><b>Answers for the form.</b> Copy each one in. Fill in anything in [brackets] yourself.<div class="answers">${ans.map((x, i) => `<div class="ans"><div class="q">${esc(x.question)}</div><p>${esc(x.answer)}</p><button type="button" class="btn sm" data-copy="${i}">${icon('copy')}Copy</button></div>`).join('')}</div></li>` : ''}
     <li><b>Send it.</b> ${url ? 'Open the posting and submit there.' : 'Go to the employer\'s site and submit there.'}${mail ? ` This posting also lists <b>${esc(mail)}</b>; the email button starts a message with your letter in it. Attach your resume PDF before sending.` : ''}
      <div class="btns" style="margin-top:8px">${url ? `<a class="btn sm primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open the posting${icon('link')}</a>` : ''}${mail ? '<button type="button" class="btn sm" data-mail>Write the email</button>' : ''}</div></li>
    </ol>
    <div class="acts"><button type="button" class="btn" data-close>Close</button>${a.status === 'applied' ? '' : '<button type="button" class="btn primary" data-applied>I sent it</button>'}</div></div>`);
  d.classList.add('wide');
  d.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]'), dl = e.target.closest('[data-dl]');
    if (c) { const text = ans[+c.dataset.copy].answer; try { await navigator.clipboard.writeText(text); c.textContent = 'Copied'; } catch { JG.toast('Couldn\'t copy. Select the text and copy it yourself.'); } return; }
    if (dl) { const { data } = await sb().from('documents').select('kind,content').eq('id', dl.dataset.dl).single(); try { await JG.paper.download(data.kind, data.content, 'pdf'); } catch (err) { JG.toast(err.message || 'Couldn\'t make that file.'); } return; }
    if (e.target.closest('[data-mail]')) { const { data } = await sb().from('documents').select('content').eq('id', a.letter_doc).single(); const L = (data && data.content) || {};
      const bodyText = [L.greeting, ...(L.paragraphs || []), L.closing, L.name].filter(Boolean).join('\n\n');
      location.href = `mailto:${encodeURIComponent(mail)}?subject=${encodeURIComponent(`Application: ${j.title || ''}`.trim())}&body=${encodeURIComponent(bodyText.slice(0, 1800))}`; return; }
    if (e.target.closest('[data-applied]')) { const at = new Date().toISOString();
      const r = await sb().from('applications').update({ status: 'applied', updated_at: at }).eq('id', a.id);
      if (r.error) return JG.toast('Couldn\'t save that. Try again.');
      a.status = 'applied'; if (j.id && ['saved'].includes(j.status)) { await sb().from('jobs').update({ status: 'applied', updated_at: at }).eq('id', j.id); j.status = 'applied'; }
      d.close(); redraw('dApps', 'dJobs', 'dNext'); JG.toast('Marked as applied. Good luck!'); }
  });
}

// ---------- owner and admin tools ----------
let revenue = null; // what Stripe says Gobby is earning (owner only)
const money = (cents) => ((+cents || 0) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const when = (d) => new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
async function loadRevenue() {
  if (!JG.owner) return;
  const { data, error } = await sb().functions.invoke('owner-revenue', { method: 'POST' }).catch(() => ({ error: true }));
  revenue = error || !data ? { failed: true } : data;
  if (current()) redraw('dOwner');
}
function revenueBlock() {
  const r = revenue;
  let body;
  if (!r) body = '<p class="stat">Loading…</p>';
  else if (r.failed || r.error) body = `<p class="stat">${esc(r.error || 'Couldn\'t load revenue right now.')}</p>`;
  else if (!r.connected) body = '<p class="stat">Not connected to Stripe yet. Once it is, your monthly revenue shows here, only for you.</p>';
  else {
    const s = r.subscribers || {}, l = r.last30 || {};
    body = `<p class="rev"><b>${money(r.monthly)}</b> a month from ${+s.total || 0} subscriber${+s.total === 1 ? '' : 's'}</p>
     <p class="stat">${+s.pro || 0} on Pro, ${+s.plus || 0} on Plus${+s.other ? `, ${+s.other} other` : ''}.</p>
     <p class="stat">Last 30 days: ${money(l.gross)} paid, ${money(l.fees)} Stripe fees${+l.refunds ? `, ${money(l.refunds)} refunded` : ''}. You keep ${money(l.net)}.</p>
     ${r.test ? '<p class="stat">These are Stripe test-mode numbers, not real money.</p>' : ''}`;
  }
  return `<div class="osub"><h3>Revenue</h3>${body}</div>`;
}
function approvalsBlock() {
  const p = JG.pending || { admins: [], requests: [] };
  const asks = p.requests.map((r) => `<li><span><b>${esc(r.email)}</b> wants to turn the free trial ${r.turnOn ? `on: ${+r.days} days of ${r.plan === 'plus' ? 'Plus' : 'Pro'}` : 'off'}.<small>${when(r.at)}</small></span>
    <span class="btns"><button class="btn sm primary" data-act="reqyes:${esc(r.id)}">Approve</button><button class="btn sm" data-act="reqno:${esc(r.id)}">Deny</button></span></li>`);
  const people = p.admins.filter((a) => a.status === 'pending').map((a) => `<li><span><b>${esc(a.email)}</b> wants to be an admin.<small>${when(a.at)}</small></span>
    <span class="btns"><button class="btn sm primary" data-act="admyes:${esc(a.userId)}">Approve</button><button class="btn sm" data-act="admno:${esc(a.userId)}">Deny</button></span></li>`);
  const admins = p.admins.filter((a) => a.status === 'approved').map((a) => `<li><span>${esc(a.email)}</span><span class="btns"><button class="btn sm" data-act="admno:${esc(a.userId)}">Remove</button></span></li>`);
  return `${asks.length || people.length ? `<div class="osub wait"><h3>Waiting for your approval</h3><ul class="olist">${asks.join('')}${people.join('')}</ul></div>` : ''}
   <div class="osub"><h3>Admins</h3>
    <p class="stat" style="margin-top:0">Admins can ask to turn the free trial on or off. Nothing changes until you approve it with your authenticator code.</p>
    ${admins.length ? `<ul class="olist">${admins.join('')}</ul>` : ''}
    <div class="btns" style="margin-top:10px"><button class="btn sm" data-act="invite">${icon('plus')}Invite an admin</button></div></div>`;
}
// What an invited admin sees: they can only ask.
function adminSec() {
  const a = JG.admin;
  if (!a) return '';
  if (a.admin === 'pending') return '<div class="owner"><div class="sechead"><h2>Admin tools</h2></div><p class="stat" style="margin-top:0">You asked to be an admin. The owner has to approve you first.</p></div>';
  const plan = a.trialPlan === 'plus' ? 'Plus' : 'Pro', r = a.request, days = Math.max(1, Math.min(30, Math.round(+a.trialDays) || 7));
  const said = r && { pending: 'Waiting for the owner to approve it.', approved: 'The owner approved it.', denied: 'The owner said no.', cancelled: 'Cancelled.' }[r.status];
  return `<div class="owner"><div class="sechead"><h2>Admin tools</h2></div>
   <p class="stat" style="margin-top:0">The free trial for new accounts is <b>${a.trialOn ? `on (${days} days of ${plan})` : 'off'}</b>.</p>
   <label class="switch" style="margin-top:10px"><input type="checkbox" id="aOn"${a.trialOn ? ' checked' : ''}>Free trial for new accounts</label>
   <div class="row3"><label class="fld">Days<input type="number" id="aDays" min="1" max="30" value="${days}"></label>
    <label class="fld">Plan<select id="aPlan"><option value="pro"${plan === 'Pro' ? ' selected' : ''}>Pro</option><option value="plus"${plan === 'Plus' ? ' selected' : ''}>Plus</option></select></label>
    <button class="btn sm primary" data-act="adminask">Ask the owner</button></div>
   <p class="stat">Nothing changes until the owner approves it.</p>
   ${r && said ? `<p class="stat">Your last request, ${when(r.at)}: turn it ${r.turnOn ? 'on' : 'off'}. ${said}</p>` : ''}</div>`;
}
function inviteDialog(token) {
  const link = `${location.origin}/#/admin-invite/${token}`;
  const d = JG.dialog(`<div class="in"><h2>Invite an admin</h2><p class="sub">Send this link to one person. It works once and expires in 7 days. After they open it, you still approve them here.</p>
    <label class="fld">Invite link<input readonly value="${esc(link)}"></label>
    <p class="stat" style="font-size:13px;color:var(--mute);margin:0">This link is only shown now, so copy it before closing.</p>
    <div class="acts"><button type="button" class="btn" data-close>Done</button><button type="button" class="btn primary" data-copy>${icon('copy')}Copy link</button></div></div>`);
  const inp = d.querySelector('input'); inp.addEventListener('focus', () => inp.select());
  d.querySelector('[data-copy]').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(link); } catch { inp.select(); document.execCommand && document.execCommand('copy'); }
    e.currentTarget.textContent = 'Copied';
  });
}
function ownerSec() {
  const raw = JG.owner;
  if (!raw) return adminSec();
  const num = (v) => (Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : 0); // these are counts: never treat them as HTML
  const o = { ...raw, trialDays: num(raw.trialDays) || 7, accounts: num(raw.accounts), setUp: num(raw.setUp), onTrial: num(raw.onTrial), paying: num(raw.paying) };
  const plan = o.trialPlan === 'plus' ? 'Plus' : 'Pro';
  const since = o.trialSince ? new Date(o.trialSince).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return `<div class="owner"><div class="sechead"><h2>Owner tools</h2></div>
   <label class="switch"><input type="checkbox" id="oOn"${o.trialOn ? ' checked' : ''}>Free trial for new accounts</label>
   <div class="row3"><label class="fld">Days<input type="number" id="oDays" min="1" max="30" value="${o.trialDays}"></label>
    <label class="fld">Plan<select id="oPlan"><option value="pro"${plan === 'Pro' ? ' selected' : ''}>Pro</option><option value="plus"${plan === 'Plus' ? ' selected' : ''}>Plus</option></select></label>
    <button class="btn sm primary" data-act="ownersave">Save</button></div>
   <p class="stat">${o.trialOn ? `On since ${since}. Accounts made after that get ${o.trialDays} days of ${plan}, once.` : 'Off. New accounts start on the free plan.'}</p>
   <p class="stat">${o.accounts} account${o.accounts === 1 ? '' : 's'}. ${o.setUp} finished setup, ${o.onTrial} on a trial, ${o.paying} paying.</p>
   <p class="stat">${o.twoFactor ? 'Saving asks for a code from your authenticator app.' : 'Saving asks for a code from an authenticator app on your phone. You\'ll set that up the first time you save.'}</p>
   <p class="stat">You can also flip it in Supabase: Table Editor, then app_settings, then tick or untick trial_on.</p>
   <div class="btns" style="margin-top:10px"><button class="btn sm" data-act="preview">${icon('eye')}Preview the setup screens</button></div>
   ${approvalsBlock()}${revenueBlock()}</div>`;
}

// ---------- menus ----------
function closeMenus() { $$('.pop', root).forEach((p) => { const b = p.previousElementSibling; if (b) b.setAttribute('aria-expanded', 'false'); p.remove(); }); }
function menu(btn, items) {
  const was = btn.parentNode.querySelector('.pop');
  closeMenus();
  if (was) return;
  btn.insertAdjacentHTML('afterend', `<div class="pop" role="menu">${items.filter(Boolean).map(([label, ic, act, danger]) =>
    act.startsWith('http') ? `<a role="menuitem" tabindex="-1" href="${esc(act)}" target="_blank" rel="noopener">${icon(ic)}${label}</a>` : `<button role="menuitem" tabindex="-1" data-act="${act}"${danger ? ' class="danger"' : ''}>${icon(ic)}${label}</button>`).join('')}</div>`);
  const pop = btn.nextElementSibling, its = [...pop.querySelectorAll('[role=menuitem]')];
  btn.setAttribute('aria-expanded', 'true');
  const r = pop.getBoundingClientRect(), b = btn.getBoundingClientRect();
  if (r.bottom > window.innerHeight - 8 && b.top > r.height + 8) pop.classList.add('up'); // no room below: open upward
  its[0] && its[0].focus();
  pop.addEventListener('keydown', (e) => {
    const i = its.indexOf(document.activeElement);
    const to = { ArrowDown: (i + 1) % its.length, ArrowUp: (i - 1 + its.length) % its.length, Home: 0, End: its.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); its[to].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenus(); btn.focus(); }
    else if (e.key === 'Tab') closeMenus();
  });
}

// ---------- making documents ----------
async function latestResume() {
  const { data } = await sb().from('documents').select('id,title,content').eq('kind', 'resume').order('updated_at', { ascending: false }).limit(1).maybeSingle();
  return data;
}
async function newResume() {
  const id = await JG.docs.create('resume', { title: docs.some((d) => d.kind === 'resume') ? 'New resume' : 'My resume', note: 'Started a new resume' });
  if (id) JG.docs.open(id);
}
async function uploadResume(btn) {
  const [f] = await JG.files.pick(JG.files.RESUME_TYPES);
  if (!f) return;
  const b = btn || $('[data-act=upload]', root), was = b && b.innerHTML;
  if (b) { b.disabled = true; b.textContent = 'Reading your resume…'; }
  try {
    const content = await JG.files.importResume(f);
    const id = await JG.docs.create('resume', { title: 'My resume', content, note: `Uploaded from ${f.name}` });
    await mergeSkills(content.skills);
    if (id) JG.docs.open(id);
  } catch (e) { JG.toast(e.message || 'Couldn\'t read that resume.'); }
  finally { if (b && b.isConnected) { b.disabled = false; b.innerHTML = was; } }
}
async function mergeSkills(list = []) {
  const have = (JG.profile && JG.profile.skills) || [], low = have.map((s) => s.toLowerCase());
  const add = list.filter((s) => s && !low.includes(s.toLowerCase()));
  if (add.length) await JG.saveProfile({ skills: [...have, ...add].slice(0, 40) });
}
async function letterFor(job, details) {
  const r = await latestResume(), base = JG.paper.blank.cover_letter();
  const src = r ? JG.paper.normalize('resume', r.content) : null;
  const content = { ...base, ...(src ? { name: src.name || base.name, email: src.email || base.email, phone: src.phone, location: src.location } : {}),
    recipient: { name: '', title: '', company: (job && job.company) || (details && details.company) || '', address: '' } };
  const label = job ? job.company || job.title : details.company || details.title;
  const id = await JG.docs.create('cover_letter', { title: `Cover letter for ${label}`.slice(0, 120), content, job_id: job && job.id, note: 'Started' });
  const ask = job ? 'Write a first draft of my cover letter for this job.'
    : `Write a first draft of my cover letter for the ${details.title} job${details.company ? ' at ' + details.company : ''}.${details.posting ? '\n\nHere\'s the job description:\n' + details.posting : ''}`;
  if (id) JG.docs.open(id, ask);
}
async function tailorFor(job) {
  const r = await latestResume();
  if (!r) { JG.toast('Make a resume first, then Gobby can tailor it.'); return newResume(); }
  const id = await JG.docs.create('resume', { title: `Resume for ${job.company || job.title}`.slice(0, 120), content: r.content, job_id: job.id, note: `Copied from "${r.title}"` });
  if (id) JG.docs.open(id, `Tailor my resume to the ${job.title} job${job.company ? ' at ' + job.company : ''}. Keep everything truthful and tell me what you changed.`);
}
const practice = (j) => JG.startChat(`Help me practice for my interview for the ${j.title} job${j.company ? ' at ' + j.company : ''}. Ask me one question at a time, wait for my answer, then give me quick feedback.${j.posting ? '\n\nHere\'s the job description:\n' + j.posting.slice(0, 4000) : ''}`);

// ---------- dialogs ----------
function dialog(html) {
  const d = document.createElement('dialog');
  d.className = 'dlg'; d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) d.close(); });
  d.showModal();
  return d;
}
// Tapping a job opens its sheet: the facts, status, and every action as a visible button.
function jobSheet(j) {
  const a = appFor(j), url = safeUrl(j.url), busy = busyApps.has(j.id);
  const appBtn = busy ? '<button type="button" class="btn" disabled>Getting the application ready…</button>'
    : a && a.status === 'ready' ? `<button type="button" class="btn primary" data-s="review">${icon('check')}Review the application</button>`
    : a && a.status === 'applied' ? `<button type="button" class="btn" data-s="review">${icon('check')}See what you sent</button>`
    : `<button type="button" class="btn primary" data-s="apply">${icon('target')}Get application ready${paid() ? '' : '<small>Plus</small>'}</button>`;
  const d = dialog(`<div class="in jsheet">
    <div class="jsh-head"><h2>${esc(j.title)}</h2><p class="sub">${esc([j.company, j.location].filter(Boolean).join(' · ')) || 'No company added'}</p></div>
    <div class="jsh-meta">
      <label class="fld">Status<select data-s="status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${k === j.status ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="fld"><span>${DATE_LABEL[j.status]}</span><b>${j.next_date ? fmtDate(j.next_date) : 'No date set'}</b></div>
    </div>
    ${url ? `<a class="jsh-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('link')}Open the job posting</a>` : ''}
    ${j.notes ? `<div class="jsh-notes"><h3>Notes</h3><p>${esc(j.notes)}</p></div>` : ''}
    <div class="jsh-acts">${appBtn}
      <button type="button" class="btn" data-s="letter">${icon('letter')}Write a cover letter</button>
      <button type="button" class="btn" data-s="tailor">${icon('file')}Tailor my resume</button>
      <button type="button" class="btn" data-s="practice">${icon('chat')}Practice the interview</button></div>
    <div class="acts"><button type="button" class="btn quiet danger-t" data-s="delete">${icon('trash')}Delete</button><span class="spacer"></span><button type="button" class="btn" data-s="edit">${icon('edit')}Edit details</button><button type="button" class="btn" data-close>Close</button></div>
  </div>`);
  d.classList.add('sheet');
  d.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-s=status]'); if (!sel) return;
    if (!(await setStatus(j, sel.value))) sel.value = j.status;
  });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-s]'); if (!b || b.tagName === 'SELECT') return;
    const go = (fn) => { d.close(); fn(); };
    switch (b.dataset.s) {
      case 'apply': return go(() => prepare(j));
      case 'review': return go(() => reviewDialog(appFor(j)));
      case 'letter': return go(() => letterFor(j));
      case 'tailor': return go(() => tailorFor(j));
      case 'practice': return go(() => practice(j));
      case 'edit': return go(() => jobDialog(j));
      case 'delete': d.close(); return deleteJob(j);
    }
  });
}
async function deleteJob(job) {
  if (!job || !(await JG.confirm(`Delete "${job.title}"?`, { body: 'Cover letters and resumes for it stay.', ok: 'Delete', danger: true }))) return;
  if ((await sb().from('jobs').delete().eq('id', job.id)).error) return JG.toast('Couldn\'t delete that job.');
  jobs = jobs.filter((x) => x.id !== job.id); apps = apps.filter((x) => x.job_id !== job.id); redraw('dJobs', 'dNext', 'dDocs');
}
function jobDialog(j) {
  const v = (k) => esc((j && j[k]) || '');
  const d = dialog(`<form id="jobForm"><h2>${j ? 'Edit job' : 'Add a job'}</h2><p class="sub">${j ? '' : 'Save jobs you want so Gobby can help you apply.'}</p>
   <label class="fld">Job title<input name="title" required maxlength="200" placeholder="Cashier" value="${v('title')}"></label>
   <div class="grid2"><label class="fld">Company<input name="company" maxlength="200" placeholder="Publix" value="${v('company')}"></label><label class="fld">Location<input name="location" maxlength="200" placeholder="Miami, FL" value="${v('location')}"></label></div>
   <div class="grid2"><label class="fld">Status<select name="status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${(j ? j.status : 'saved') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="fld"><span>Key date <small>deadline, interview or follow-up</small></span><input type="date" name="next_date" value="${v('next_date')}"></label></div>
   <label class="fld">Link to the posting<input name="url" maxlength="1000" placeholder="https://" value="${v('url')}"></label>
   <label class="fld"><span>Job description <small>paste it so Gobby can tailor your resume and letter</small></span><textarea name="posting" rows="5" maxlength="20000">${v('posting')}</textarea></label>
   <label class="fld">Notes<textarea name="notes" rows="2" maxlength="5000">${v('notes')}</textarea></label>
   <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${j ? 'Save changes' : 'Save job'}</button></div></form>`);
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), g = (k) => String(f.get(k) || '').trim();
    let url = g('url'); if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const row = { title: g('title'), company: g('company'), location: g('location'), status: g('status'), next_date: g('next_date') || null, url, posting: g('posting'), notes: g('notes'), updated_at: new Date().toISOString() };
    if (!row.title) return;
    const btn = e.target.querySelector('.primary'); btn.disabled = true;
    const { error } = j ? await sb().from('jobs').update(row).eq('id', j.id) : await sb().from('jobs').insert(row);
    btn.disabled = false;
    if (error) { JG.toast('Couldn\'t save that job. Try again.'); return; }
    d.close(); await load(); draw(); JG.toast(j ? 'Job saved.' : 'Job added.');
  });
  d.querySelector('input').focus();
}
function letterDialog() {
  const d = dialog(`<form id="letterForm"><h2>Write a cover letter</h2><p class="sub">Gobby drafts it from your resume and the job, then you can edit it together.</p>
   ${jobs.length ? `<label class="fld">Which job?<select name="job"><option value="">A job that isn't saved yet</option>${jobs.filter((j) => j.status !== 'closed').map((j) => `<option value="${j.id}">${esc(j.title)}${j.company ? ' at ' + esc(j.company) : ''}</option>`).join('')}</select></label>` : ''}
   <div class="newjob" style="display:grid;gap:12px">
    <div class="grid2"><label class="fld">Job title<input name="title" maxlength="200" placeholder="Barista"></label><label class="fld">Company<input name="company" maxlength="200" placeholder="Starbucks"></label></div>
    <label class="fld"><span>Job description <small>optional, but it makes the letter much better</small></span><textarea name="posting" rows="4" maxlength="20000"></textarea></label>
    <label class="switch" style="font-weight:500;font-size:14px"><input type="checkbox" name="save" checked>Add this job to my list</label>
   </div>
   <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Write my letter</button></div></form>`);
  const form = d.querySelector('form'), nj = d.querySelector('.newjob');
  const sel = form.elements.job;
  if (sel) sel.addEventListener('change', () => { nj.hidden = !!sel.value; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form), g = (k) => String(f.get(k) || '').trim();
    if (sel && sel.value) { d.close(); return letterFor(jobs.find((j) => j.id === sel.value)); }
    const details = { title: g('title'), company: g('company'), posting: g('posting') };
    if (!details.title) { form.elements.title.focus(); return; }
    form.querySelector('.primary').disabled = true;
    if (f.get('save')) {
      const { data, error } = await sb().from('jobs').insert({ title: details.title, company: details.company, posting: details.posting }).select('*').single();
      d.close();
      if (!error) return letterFor(data);
    } else d.close();
    letterFor(null, details);
  });
}

// ---------- events ----------
root.addEventListener('click', async (e) => {
  const t = e.target.closest('button,a');
  if (!t) { closeMenus(); return; }
  if (!t.closest('.pop') && !t.dataset.jmenu && !t.dataset.dmenu) closeMenus();
  if (t.dataset.stage) {
    if (page !== 'jobs') { filter = t.dataset.stage; return JG.go('#/myjobs'); }
    filter = filter === t.dataset.stage ? null : t.dataset.stage; redraw('dJobs'); return;
  }
  if (t.dataset.view) { jview = t.dataset.view; try { localStorage.setItem('jg-jobs-view', jview); } catch {} redraw('dJobs'); return; }
  if (t.dataset.sort) { const k = t.dataset.sort; sortDir = sortKey === k ? -sortDir : 1; sortKey = k; redraw('dJobs'); return; }
  if (t.dataset.idea !== undefined) { const x = ideaList[+t.dataset.idea]; if (x) JG.startChat(x[2]); return; }
  if (t.dataset.jmenu) {
    const j = jobs.find((x) => x.id === t.dataset.jmenu);
    return menu(t, [['Get application ready', 'target', 'apply:' + j.id], ['Write a cover letter', 'letter', 'letter:' + j.id], ['Tailor my resume to it', 'target', 'tailor:' + j.id], ['Practice the interview', 'chat', 'practice:' + j.id],
      safeUrl(j.url) && ['Open the job posting', 'link', safeUrl(j.url)], ['Edit', 'edit', 'editjob:' + j.id], ['Delete', 'trash', 'deljob:' + j.id, 1]]);
  }
  if (t.dataset.dmenu) {
    const id = t.dataset.dmenu;
    return menu(t, [['Download PDF', 'down', 'pdf:' + id], ['Download Word', 'down', 'docx:' + id], ['Make a copy', 'copy', 'copy:' + id], ['Rename', 'edit', 'rename:' + id], ['Delete', 'trash', 'deldoc:' + id, 1]]);
  }
  if (t.dataset.delskill !== undefined) { const s = [...(JG.profile.skills || [])]; s.splice(+t.dataset.delskill, 1); await JG.saveProfile({ skills: s }); redraw('dSkills'); return; }
  if (t.dataset.deltodo) { await JG.saveProfile({ todos: (JG.profile.todos || []).filter((x) => x.id !== t.dataset.deltodo) }); redraw('dTodo'); return; }
  const [act, id] = (t.dataset.act || '').split(':');
  const job = id && jobs.find((x) => x.id === id);
  switch (act) {
    case 'menu': return JG.sideOpen(true);
    case 'upgrade': return JG.upgrade();
    case 'setup': case 'editprofile': return JG.onboard && JG.onboard.open(act === 'editprofile' && JG.setupDone(JG.profile) ? 'edit' : undefined);
    case 'newresume': return newResume();
    case 'upload': return uploadResume(t);
    case 'newletter': return letterDialog();
    case 'addjob': return jobDialog();
    case 'allfilter': filter = null; return redraw('dJobs');
    case 'skills': { const i = $('#dSkillIn', root); i.scrollIntoView({ block: 'center' }); return i.focus(); }
    case 'letter': return job && letterFor(job);
    case 'tailor': return job && tailorFor(job);
    case 'practice': return job && practice(job);
    case 'editjob': return job && jobDialog(job);
    case 'job': return job && jobSheet(job);
    case 'followup': return job && JG.startChat(`I applied to the ${job.title} job${job.company ? ' at ' + job.company : ''}. Help me write a short, polite follow-up email.`);
    case 'offerhelp': return job && JG.startChat(`I got an offer for the ${job.title} job${job.company ? ' at ' + job.company : ''}. Help me decide and respond. Ask me what the offer says first.`);
    case 'retry': failed = false; draw(); await load(); if (current()) draw(); return;
    case 'deljob': return deleteJob(job);
    case 'pdf': case 'docx': {
      const { data } = await sb().from('documents').select('kind,content').eq('id', id).single();
      try { await JG.paper.download(data.kind, data.content, act); } catch (err) { JG.toast(err.message || 'Couldn\'t make that file.'); }
      return;
    }
    case 'copy': {
      const { data } = await sb().from('documents').select('kind,title,content,job_id').eq('id', id).single();
      const nid = data && await JG.docs.create(data.kind, { title: `Copy of ${data.title}`, content: data.content, job_id: data.job_id, note: `Copied from "${data.title}"` });
      if (nid) { await load(); redraw('dDocs'); JG.toast('Copy made.'); }
      return;
    }
    case 'rename': {
      const d = docs.find((x) => x.id === id), name = d && await JG.ask('Rename', { label: 'Name', value: d.title, ok: 'Rename', max: 120 });
      if (!name || !name.trim()) return;
      if ((await sb().from('documents').update({ title: name.trim().slice(0, 120) }).eq('id', id)).error) return JG.toast('Couldn\'t rename it.');
      d.title = name.trim().slice(0, 120); return redraw('dDocs');
    }
    case 'deldoc': {
      const d = docs.find((x) => x.id === id);
      if (!d || !(await JG.confirm(`Delete "${d.title}"?`, { body: 'All its versions go too. This can\'t be undone.', ok: 'Delete', danger: true }))) return;
      if ((await sb().from('documents').delete().eq('id', id)).error) return JG.toast('Couldn\'t delete it.');
      docs = docs.filter((x) => x.id !== id); return redraw('dDocs', 'dNext');
    }
    case 'suggest': {
      t.disabled = true; t.textContent = 'Thinking…';
      const r = await JG.api('/api/doc', { mode: 'todos' });
      if (!r.ok) { JG.toast(r.data.error || 'Couldn\'t get suggestions right now.', r.data.code === 'paywall' ? { action: 'See plans', onAction: JG.upgrade } : {}); redraw('dTodo'); return; }
      const add = (r.data.items || []).map((text) => ({ id: uid(), text, done: false }));
      await JG.saveProfile({ todos: [...(JG.profile && JG.profile.todos || []), ...add].slice(-40) });
      redraw('dTodo'); return;
    }
    case 'ownersave': {
      const on = $('#oOn', root).checked, days = Math.max(1, Math.min(30, Math.round(+$('#oDays', root).value) || 7));
      const plan_name = $('#oPlan', root).value;
      t.disabled = true;
      if (!(await ownerCode())) return redraw('dOwner'); // closed without a working code: nothing changes
      const { data, error } = await sb().rpc('set_trial', { turn_on: on, days, plan_name });
      if (error) JG.toast(error.code === 'JG2FA' ? 'That code ran out. Save again and enter a new one.' : error.message || 'Couldn\'t save that.');
      else { JG.owner = data; JG.toast(on ? `Free trial is on: ${days} days for new accounts.` : 'Free trial is off.'); }
      return redraw('dOwner');
    }
    case 'preview': return JG.onboard && JG.onboard.open('preview');
    case 'apply': closeMenus(); return job && prepare(job);
    case 'review': { const a = apps.find((x) => x.id === id); return a && reviewDialog(a); }
    case 'retryapp': { const a = apps.find((x) => x.id === id), jb = a && jobs.find((x) => x.id === a.job_id); return jb && prepare(jb); }
    case 'delapp': {
      const a = apps.find((x) => x.id === id); if (!a) return;
      apps = apps.filter((x) => x.id !== id); redraw('dApps', 'dJobs');
      let undone = false;
      JG.toast('Application removed.', { action: 'Undo', ms: 6000, onAction: () => { undone = true; apps = [a, ...apps]; redraw('dApps', 'dJobs'); } });
      setTimeout(async () => { if (undone) return; if ((await sb().from('applications').delete().eq('id', id)).error) { apps = [a, ...apps]; redraw('dApps', 'dJobs'); JG.toast('Couldn\'t remove that.'); } }, 6300);
      return;
    }
    case 'invite': {
      t.disabled = true;
      const { data, error } = await sb().rpc('create_admin_invite');
      t.disabled = false;
      if (error || !data) return JG.toast((error && error.message) || 'Couldn\'t make an invite link.');
      return inviteDialog(data.token);
    }
    case 'reqyes': case 'reqno': case 'admyes': case 'admno': {
      const yes = act.endsWith('yes'), isReq = act.startsWith('req');
      const person = !isReq && (JG.pending.admins.find((a) => a.userId === id) || {});
      if (!isReq && !yes && person.status === 'approved' && !(await JG.confirm(`Remove ${person.email} as an admin?`, { body: 'They can no longer ask to change the free trial.', ok: 'Remove', danger: true }))) return;
      t.disabled = true;
      if (!(await ownerCode())) return redraw('dOwner'); // closed without a working code: nothing changes
      const { data, error } = isReq ? await sb().rpc('decide_trial_request', { request: id, approve: yes }) : await sb().rpc('decide_admin', { target: id, approve: yes });
      if (error) JG.toast(error.code === 'JG2FA' ? 'That code ran out. Try again and enter a new one.' : error.message || 'Couldn\'t save that.');
      else if (isReq) { JG.owner = data.settings; JG.pending = data.pending; JG.toast(yes ? `Approved. The free trial is now ${data.settings.trialOn ? 'on' : 'off'}.` : 'Denied. Nothing changed.'); }
      else { JG.pending = data; JG.toast(yes ? `${person.email || 'They'} can now ask to change the free trial.` : 'Done. They are not an admin.'); }
      if (error) { const p = await sb().rpc('owner_pending'); if (!p.error && p.data) JG.pending = p.data; }
      return redraw('dOwner');
    }
    case 'adminask': {
      const on = $('#aOn', root).checked, days = Math.max(1, Math.min(30, Math.round(+$('#aDays', root).value) || 7));
      t.disabled = true;
      const { data, error } = await sb().rpc('request_trial_change', { turn_on: on, days, plan_name: $('#aPlan', root).value });
      if (error) JG.toast(error.message || 'Couldn\'t send that.');
      else { JG.admin = data; sb().functions.invoke('notify-owner', { method: 'POST' }).catch(() => {}); JG.toast('Sent. Nothing changes until the owner approves it.'); }
      return redraw('dOwner');
    }
  }
});
async function setStatus(j, v) {
  if (!j || !STATUS[v] || j.status === v) return true;
  const at = new Date().toISOString();
  if ((await sb().from('jobs').update({ status: v, updated_at: at }).eq('id', j.id)).error) { JG.toast('Couldn\'t update that job.'); return false; }
  j.status = v; j.updated_at = at; redraw('dJobs', 'dNext');
  if (v === 'offer') JG.toast('An offer! Nice work. Ask Gobby if you want help responding.');
  return true;
}
// Board: drag a card to another column (the status menu on each card does the same without a mouse)
let dragId = null;
root.addEventListener('dragstart', (e) => { const c = e.target.closest && e.target.closest('[data-card]'); if (!c) return; dragId = c.dataset.card; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch {} });
root.addEventListener('dragend', () => { dragId = null; $$('.dragging,.col.over', root).forEach((x) => x.classList.remove('dragging', 'over')); });
root.addEventListener('dragover', (e) => { const col = dragId && e.target.closest && e.target.closest('[data-col]'); if (!col) return; e.preventDefault(); $$('.col.over', root).forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); });
root.addEventListener('drop', async (e) => { const col = dragId && e.target.closest && e.target.closest('[data-col]'); if (!col) return; e.preventDefault(); const j = jobs.find((x) => x.id === dragId); dragId = null; col.classList.remove('over'); if (j) await setStatus(j, col.dataset.col); });
root.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'apAuto') { if (!(await JG.saveProfile({ autopilot: t.checked }))) { t.checked = !t.checked; return; } JG.toast(t.checked ? 'Autopilot is on.' : 'Autopilot is off.'); redraw('dApps'); if (t.checked) autopilot(true); return; }
  if (t.dataset.status) { const j = jobs.find((x) => x.id === t.dataset.status); if (j && !(await setStatus(j, t.value))) t.value = j.status; }
  if (t.dataset.todo) {
    await JG.saveProfile({ todos: (JG.profile.todos || []).map((x) => (x.id === t.dataset.todo ? { ...x, done: t.checked } : x)) });
    redraw('dTodo');
  }
});
root.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'dAsk') { const v = $('#dAskIn', root).value.trim(); if (v) JG.startChat(v); return; }
  if (f.id === 'dSkillForm') {
    const v = $('#dSkillIn', root).value.trim();
    if (!v) return;
    const have = (JG.profile && JG.profile.skills) || [];
    const add = v.split(',').map((s) => s.trim()).filter((s) => s && !have.some((h) => h.toLowerCase() === s.toLowerCase()));
    if (add.length) await JG.saveProfile({ skills: [...have, ...add].slice(0, 40) });
    redraw('dSkills'); $('#dSkillIn', root).focus(); return;
  }
  if (f.id === 'dTodoForm') {
    const v = $('#dTodoIn', root).value.trim();
    if (!v) return;
    await JG.saveProfile({ todos: [...((JG.profile && JG.profile.todos) || []), { id: uid(), text: v.slice(0, 140), done: false }] });
    redraw('dTodo'); $('#dTodoIn', root).focus();
  }
});
document.addEventListener('click', (e) => { if (!root.hidden && !e.target.closest('.menuwrap')) closeMenus(); });

JG.views.dash = { show, showOwner, prepareById: async (id) => { await load(); const j = jobs.find((x) => x.id === id); return j ? prepare(j) : false; }, canPrepare: paid, leave: closeMenus, planChanged: () => redraw('dTop', 'dApps'), newResume, newLetter: () => (loaded ? letterDialog() : show().then(letterDialog)), uploadResume, reload: async () => { await load(); if (current()) draw(); } };
})();
