// The dashboard: next steps, the jobs you're going after, your resumes and cover letters, skills, and things to work on.
(() => {
const JG = window.JG, { $, $$, esc } = JG;
const root = $('#vDash');
const sb = () => JG.sb;
const STAGES = [['saved', 'Saved'], ['applied', 'Applied'], ['interview', 'Interview'], ['offer', 'Offer']];
const STATUS = { saved: 'Saved', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Closed' };
const RANK = { interview: 0, offer: 1, applied: 2, saved: 3, closed: 4 };
const DATE_LABEL = { saved: 'Apply by', applied: 'Follow up', interview: 'Interview', offer: 'Respond by', closed: 'Date' };
let jobs = [], docs = [], vcount = {}, filter = null, loaded = false, failed = false, toOwner = false;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())).replace(/-/g, '').slice(0, 10);
const icon = JG.icon;
const fmtDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

// ---------- loading ----------
async function show() {
  draw();
  await load();
  if (current()) draw();
  if (toOwner) { toOwner = false; scrollToOwner(); }
}
// Owner tools live at the bottom of the dashboard; the profile menu jumps straight there.
function scrollToOwner() { const el = $('#dOwner', root); if (el && el.firstElementChild) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); const i = $('#oOn', root); if (i) i.focus({ preventScroll: true }); } }
const showOwner = () => { if (loaded && current()) scrollToOwner(); else toOwner = true; };
const current = () => !root.hidden;
async function load() {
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
function draw() {
  const p = JG.profile || {};
  root.innerHTML = `<div class="vscroll"><div class="mbar"><button class="menu" data-act="menu" aria-label="Open menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><b>JobGoblin</b></div>
  <div class="dash">
   <div class="dtop" id="dTop">${top()}</div>
   <form class="ask" id="dAsk" autocomplete="off"><input id="dAskIn" placeholder="Ask JobGoblin anything about jobs, resumes or interviews" aria-label="Ask JobGoblin"><button class="send" aria-label="Ask JobGoblin"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></form>
   <div id="dNext">${next()}</div>
   ${failed ? '<p class="errline">Your dashboard couldn\'t load. Refresh the page to try again.</p>' : ''}
   <div class="dgrid">
    <div>
     <section class="sec" id="dJobs">${jobsSec()}</section>
     <section class="sec" id="dDocs">${docsSec()}</section>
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
const SECS = { dTop: top, dNext: next, dJobs: jobsSec, dDocs: docsSec, dAbout: () => aboutSec(JG.profile || {}), dSkills: () => skillsSec(JG.profile || {}), dTodo: () => todoSec(JG.profile || {}), dOwner: ownerSec };
function redraw(...ids) { for (const id of ids) { const el = $('#' + id, root); if (el) el.innerHTML = SECS[id](); } }

function top() {
  const n = JG.name().split(' ')[0], pl = JG.plan;
  const line = pl.trial ? `<b>${pl.plan === 'pro' ? 'Pro' : 'Plus'} trial</b>: ${JG.daysLeft()} day${JG.daysLeft() === 1 ? '' : 's'} left, until ${JG.day(pl.endsAt)}.`
    : pl.plan !== 'free' ? `You're on <b>${pl.plan === 'pro' ? 'Pro' : 'Plus'}</b>.` : 'You\'re on the free plan: 25 messages every 5 hours.';
  const up = pl.plan === 'free' || pl.trial ? !$('#upBtn').hidden : false;
  return `<div><h1>${JG.hello()}${n ? ', ' + esc(n) : ''}.</h1><p class="planline">${line}</p></div>${up ? `<button class="btn quiet" data-act="upgrade">See plans</button>` : ''}`;
}
function next() {
  if (!loaded) return '';
  const p = JG.profile, s = [], hasResume = docs.some((d) => d.kind === 'resume');
  if (p !== undefined && !(p && p.onboarded_at)) s.push(['Finish setting up', 'Tell JobGoblin what you\'re looking for so its advice fits you.', 'Continue', 'setup']);
  if (!hasResume) s.push(['Make your resume', 'Upload the one you have, or build one with JobGoblin in a few minutes.', 'Start a resume', 'newresume']);
  if (!jobs.length) s.push(['Save a job you want', 'Track it from saved to offer, and get help applying.', 'Add a job', 'addjob']);
  const iv = jobs.find((j) => j.status === 'interview');
  if (iv) s.push([`Practice for your ${esc(iv.company || iv.title)} interview`, 'JobGoblin asks real interview questions and tells you how to improve.', 'Practice', 'practice:' + iv.id]);
  const nl = jobs.find((j) => j.status === 'saved' && !docs.some((d) => d.kind === 'cover_letter' && d.job_id === j.id));
  if (hasResume && nl) s.push([`Write a cover letter for ${esc(nl.company || nl.title)}`, 'JobGoblin drafts it from your resume and the job.', 'Write it', 'letter:' + nl.id]);
  if (hasResume && jobs.length && !(p && p.skills && p.skills.length)) s.push(['List your skills', 'They help JobGoblin match you to the right jobs.', 'Add skills', 'skills']);
  if (!s.length) return '';
  return `<div class="next">${s.slice(0, 3).map(([t, d, b, act], i) => `<div class="step"><span class="ring" aria-hidden="true"></span><div><b>${t}</b><span>${d}</span></div><button class="btn sm${i === 0 ? ' primary' : ''}" data-act="${act}">${b}</button></div>`).join('')}</div>`;
}
function jobsSec() {
  const head = `<div class="sechead"><h2>Jobs you're going after</h2><div class="btns"><button class="btn sm primary" data-act="addjob">${icon('plus')}Add a job</button></div></div>`;
  if (!loaded) return head + '<p class="empty-note">Loading…</p>';
  const count = {}; jobs.forEach((j) => { count[j.status] = (count[j.status] || 0) + 1; });
  const track = `<ol class="track" aria-label="Your job search">${STAGES.map(([k, l]) => `<li class="${k}${count[k] ? ' has' : ''}"><button data-stage="${k}" aria-pressed="${filter === k}" aria-label="${count[k] || 0} ${l}"><span class="n">${count[k] || 0}</span><span class="lab">${l}</span></button></li>`).join('')}</ol>`;
  if (!jobs.length) return head + track + '<p class="empty-note">Save the jobs you want. For each one, JobGoblin can write the cover letter, tailor your resume and run a practice interview.</p>';
  const list = jobs.filter((j) => (filter ? j.status === filter : true)).sort((a, b) => RANK[a.status] - RANK[b.status] || Date.parse(b.updated_at) - Date.parse(a.updated_at));
  return head + track + (list.length ? `<ul class="jobs">${list.map(jobRow).join('')}</ul>` : `<p class="empty-note">No jobs at ${STATUS[filter].toLowerCase()} yet.</p>`) +
    (filter ? `<button class="btn sm quiet" data-act="allfilter">Show all jobs</button>` : '');
}
const jobRow = (j) => `<li class="job" data-job="${j.id}">
  <div class="pillwrap"><select class="pill s-${j.status}" data-status="${j.id}" aria-label="Status for ${esc(j.title)}">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${k === j.status ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="info"><div class="t">${esc(j.title)}</div><div class="c">${esc([j.company, j.location].filter(Boolean).join(', ')) || 'Add the company'}</div>${j.next_date ? `<div class="when">${DATE_LABEL[j.status]}: ${fmtDate(j.next_date)}</div>` : ''}</div>
  <div class="rowacts"><div class="menuwrap"><button class="iconbtn" data-jmenu="${j.id}" aria-haspopup="menu" aria-label="More for ${esc(j.title)}">${icon('dots')}</button></div></div></li>`;
function docsSec() {
  const head = `<div class="sechead"><h2>Resumes and cover letters</h2><div class="btns"><button class="btn sm" data-act="newresume">${icon('plus')}New resume</button><button class="btn sm" data-act="upload">${icon('upload')}Upload resume</button><button class="btn sm" data-act="newletter">${icon('letter')}Cover letter</button></div></div>`;
  if (!loaded) return head + '<p class="empty-note">Loading…</p>';
  if (!docs.length) return head + '<p class="empty-note">Build a resume and cover letters here, then download them as PDF or Word files. JobGoblin writes and polishes them with you, and keeps every version.</p>';
  return head + `<ul class="docs">${docs.map((d) => {
    const j = jobs.find((x) => x.id === d.job_id), n = vcount[d.id] || 1;
    const what = (d.kind === 'resume' ? 'Resume' : 'Cover letter') + (j ? ` for ${esc(j.title)}${j.company ? ' at ' + esc(j.company) : ''}` : '');
    return `<li class="doc"><div class="ico${d.kind === 'cover_letter' ? ' letter' : ''}">${icon(d.kind === 'resume' ? 'file' : 'letter')}</div>
      <div><a class="t" href="#/doc/${d.id}">${esc(d.title)}</a><div class="c">${what}. Edited ${JG.ago(d.updated_at)}${n > 1 ? `, ${n} versions` : ''}.</div></div>
      <div class="rowacts"><a class="btn sm" href="#/doc/${d.id}">Open</a><div class="menuwrap"><button class="iconbtn" data-dmenu="${d.id}" aria-haspopup="menu" aria-label="More for ${esc(d.title)}">${icon('dots')}</button></div></div></li>`;
  }).join('')}</ul>`;
}
function aboutSec(p) {
  const rows = [['Looking for', p.looking_for], ['Interests', p.interests], ['Careers you\'re considering', p.careers], ['What matters most', p.goals]].filter(([, v]) => v && v.length);
  return `<div class="sechead"><h2>What you're after</h2>${rows.length ? '<button class="btn sm quiet" data-act="editprofile">Edit</button>' : ''}</div>` +
    (rows.length ? `<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd class="chips2">${v.map((x) => `<span class="tag plain">${esc(x)}</span>`).join('')}</dd></div>`).join('')}</dl>`
      : '<p class="empty-note">Tell JobGoblin what kind of job you want and what you\'re into, so its advice fits you.</p><button class="btn sm" data-act="editprofile">Set it up</button>');
}
function skillsSec(p) {
  const s = p.skills || [];
  return `<div class="sechead"><h2>Skills</h2></div>
   ${s.length ? `<div class="chips2">${s.map((x, i) => `<span class="tag">${esc(x)}<button type="button" data-delskill="${i}" aria-label="Remove ${esc(x)}">×</button></span>`).join('')}</div>` : '<p class="empty-note">Add skills like "Customer service", "Excel" or "Spanish". JobGoblin uses them to match you to jobs.</p>'}
   <form class="addline" id="dSkillForm" autocomplete="off"><input class="inp" id="dSkillIn" placeholder="Add a skill" maxlength="60" aria-label="Add a skill"><button class="btn sm">Add</button></form>`;
}
function todoSec(p) {
  const t = [...(p.todos || [])].sort((a, b) => a.done - b.done);
  return `<div class="sechead"><h2>Things to work on</h2><button class="btn sm quiet" data-act="suggest">${icon('bulb')}Suggest some</button></div>
   ${t.length ? `<ul class="todos">${t.map((x) => `<li class="todo${x.done ? ' done' : ''}"><input type="checkbox" id="td-${esc(x.id)}" data-todo="${esc(x.id)}"${x.done ? ' checked' : ''}><label for="td-${esc(x.id)}">${esc(x.text)}</label><button class="iconbtn x" data-deltodo="${esc(x.id)}" aria-label="Remove ${esc(x.text)}">×</button></li>`).join('')}</ul>`
     : '<p class="empty-note">Add goals like "Ask a teacher to be a reference", or let JobGoblin suggest a few based on the jobs you want.</p>'}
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
    : '<p class="sub">Open the authenticator app on your phone and type the 6-digit code for JobGoblin.</p>'}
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
function ownerSec() {
  const raw = JG.owner;
  if (!raw) return '';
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
   <div class="btns" style="margin-top:10px"><button class="btn sm" data-act="preview">${icon('eye')}Preview the setup screens</button></div></div>`;
}

// ---------- menus ----------
function closeMenus() { $$('.pop', root).forEach((p) => p.remove()); }
function menu(btn, items) {
  const was = btn.parentNode.querySelector('.pop');
  closeMenus();
  if (was) return;
  btn.insertAdjacentHTML('afterend', `<div class="pop" role="menu">${items.filter(Boolean).map(([label, ic, act, danger]) =>
    act.startsWith('http') ? `<a role="menuitem" href="${esc(act)}" target="_blank" rel="noopener">${icon(ic)}${label}</a>` : `<button role="menuitem" data-act="${act}"${danger ? ' class="danger"' : ''}>${icon(ic)}${label}</button>`).join('')}</div>`);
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
  if (!r) { JG.toast('Make a resume first, then JobGoblin can tailor it.'); return newResume(); }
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
function jobDialog(j) {
  const v = (k) => esc((j && j[k]) || '');
  const d = dialog(`<form id="jobForm"><h2>${j ? 'Edit job' : 'Add a job'}</h2><p class="sub">${j ? '' : 'Save jobs you want so JobGoblin can help you apply.'}</p>
   <label class="fld">Job title<input name="title" required maxlength="200" placeholder="Cashier" value="${v('title')}"></label>
   <div class="grid2"><label class="fld">Company<input name="company" maxlength="200" placeholder="Publix" value="${v('company')}"></label><label class="fld">Location<input name="location" maxlength="200" placeholder="Miami, FL" value="${v('location')}"></label></div>
   <div class="grid2"><label class="fld">Status<select name="status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${(j ? j.status : 'saved') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="fld"><span>Key date <small>deadline, interview or follow-up</small></span><input type="date" name="next_date" value="${v('next_date')}"></label></div>
   <label class="fld">Link to the posting<input name="url" maxlength="1000" placeholder="https://" value="${v('url')}"></label>
   <label class="fld"><span>Job description <small>paste it so JobGoblin can tailor your resume and letter</small></span><textarea name="posting" rows="5" maxlength="20000">${v('posting')}</textarea></label>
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
  const d = dialog(`<form id="letterForm"><h2>Write a cover letter</h2><p class="sub">JobGoblin drafts it from your resume and the job, then you can edit it together.</p>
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
  if (t.dataset.stage) { filter = filter === t.dataset.stage ? null : t.dataset.stage; redraw('dJobs'); return; }
  if (t.dataset.jmenu) {
    const j = jobs.find((x) => x.id === t.dataset.jmenu);
    return menu(t, [['Write a cover letter', 'letter', 'letter:' + j.id], ['Tailor my resume to it', 'target', 'tailor:' + j.id], ['Practice the interview', 'chat', 'practice:' + j.id],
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
    case 'setup': case 'editprofile': return JG.onboard && JG.onboard.open(act === 'editprofile' && JG.profile && JG.profile.onboarded_at ? 'edit' : undefined);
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
    case 'deljob':
      if (!job || !confirm(`Delete "${job.title}"? Cover letters and resumes for it stay.`)) return;
      if ((await sb().from('jobs').delete().eq('id', id)).error) return JG.toast('Couldn\'t delete that job.');
      jobs = jobs.filter((x) => x.id !== id); return redraw('dJobs', 'dNext', 'dDocs');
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
      const d = docs.find((x) => x.id === id), name = d && prompt('New name', d.title);
      if (!name || !name.trim()) return;
      if ((await sb().from('documents').update({ title: name.trim().slice(0, 120) }).eq('id', id)).error) return JG.toast('Couldn\'t rename it.');
      d.title = name.trim().slice(0, 120); return redraw('dDocs');
    }
    case 'deldoc': {
      const d = docs.find((x) => x.id === id);
      if (!d || !confirm(`Delete "${d.title}" and all its versions? This can't be undone.`)) return;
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
  }
});
root.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.status) {
    const j = jobs.find((x) => x.id === t.dataset.status);
    const at = new Date().toISOString();
    if ((await sb().from('jobs').update({ status: t.value, updated_at: at }).eq('id', j.id)).error) { JG.toast('Couldn\'t update that job.'); t.value = j.status; return; }
    j.status = t.value; j.updated_at = at; redraw('dJobs', 'dNext');
    if (t.value === 'offer') JG.toast('An offer! Nice work. Ask JobGoblin if you want help responding.');
  }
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

JG.views.dash = { show, showOwner, leave: closeMenus, planChanged: () => redraw('dTop'), newResume, newLetter: () => (loaded ? letterDialog() : show().then(letterDialog)), uploadResume, reload: async () => { await load(); if (current()) draw(); } };
})();
