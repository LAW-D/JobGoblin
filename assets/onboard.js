// The setup wizard new students see after making an account: what they're looking for, what they're into,
// careers they're curious about, and their resume. If the owner has free trials on, it ends with a congratulations page.
(() => {
const JG = window.JG, { esc } = JG;
const LOOKING = ['Part-time job', 'Summer job', 'Internship', 'Full-time job', 'Volunteering', 'Just exploring'];
const STAGES = [['high_school', 'High school'], ['college', 'College'], ['graduated', 'Graduated'], ['other', 'Not in school']];
const INTERESTS = ['Tech and computers', 'Healthcare', 'Art and design', 'Business and money', 'Retail and customer service', 'Food and restaurants', 'Sports and fitness', 'Kids and teaching', 'Building and trades', 'Science', 'Writing and media', 'Music and performing', 'Animals', 'Outdoors and nature', 'Law and government', 'Cars and mechanics', 'Travel and hospitality', 'Helping people'];
const CAREERS = {
  'Tech and computers': ['Software developer', 'IT support', 'Cybersecurity analyst', 'Game designer', 'Data analyst'],
  'Healthcare': ['Nurse', 'Medical assistant', 'Physical therapist', 'Pharmacy technician', 'EMT'],
  'Art and design': ['Graphic designer', 'Animator', 'UX designer', 'Photographer', 'Interior designer'],
  'Business and money': ['Accountant', 'Marketing specialist', 'Business owner', 'Financial analyst', 'Real estate agent'],
  'Retail and customer service': ['Store manager', 'Sales associate', 'Customer success rep'],
  'Food and restaurants': ['Chef', 'Restaurant manager', 'Barista', 'Baker'],
  'Sports and fitness': ['Personal trainer', 'Coach', 'Athletic trainer', 'Sports marketer'],
  'Kids and teaching': ['Teacher', 'Childcare worker', 'Tutor', 'School counselor'],
  'Building and trades': ['Electrician', 'Plumber', 'HVAC technician', 'Carpenter', 'Welder'],
  'Science': ['Lab technician', 'Engineer', 'Environmental scientist', 'Researcher'],
  'Writing and media': ['Journalist', 'Content creator', 'Social media manager', 'Video editor'],
  'Music and performing': ['Musician', 'Sound engineer', 'Actor', 'Music teacher'],
  'Animals': ['Veterinarian', 'Vet tech', 'Dog trainer', 'Zookeeper'],
  'Outdoors and nature': ['Park ranger', 'Marine biologist', 'Landscaper'],
  'Law and government': ['Lawyer', 'Paralegal', 'Police officer', 'Firefighter'],
  'Cars and mechanics': ['Auto technician', 'Mechanical engineer'],
  'Travel and hospitality': ['Hotel manager', 'Flight attendant', 'Event planner'],
  'Helping people': ['Social worker', 'Therapist', 'Nonprofit coordinator'],
};
const GOALS = ['Earn money', 'Get experience', 'Figure out my career', 'Save for college', 'Learn new skills', 'Flexible hours'];
const check = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';

let dlg = null, steps = [], at = 0, a = null, trial = null, mode = null, resumeDone = null, uploading = false, upErr = '';

// mode: 'new' (after making an account), 'edit' (change your answers), 'preview' (owners see every screen; nothing is saved)
async function open(m) {
  if (dlg) return;
  mode = m === 'edit' || m === 'preview' ? m : 'new';
  const p = mode === 'preview' ? {} : JG.profile || {};
  a = { stage: p.stage || null, looking_for: [...(p.looking_for || [])], interests: [...(p.interests || [])], careers: [...(p.careers || [])], goals: [...(p.goals || [])],
    name: mode === 'preview' ? '' : JG.name().split(' ')[0], location: p.location || '' };
  steps = mode === 'edit' ? ['looking', 'interests', 'careers'] : ['welcome', 'looking', 'interests', 'careers', 'resume'];
  if (mode === 'preview') { const o = JG.owner || {}, days = o.trialDays || 7; trial = { plan: o.trialPlan || 'pro', days, endsAt: new Date(Date.now() + days * 864e5).toISOString() }; steps.push('gift'); }
  at = 0; if (mode !== 'preview') trial = null; resumeDone = null; uploading = false; upErr = '';
  dlg = document.createElement('dialog');
  dlg.className = 'ob';
  dlg.setAttribute('aria-label', mode === 'edit' ? 'Edit what you\'re after' : mode === 'preview' ? 'Preview of the setup screens' : 'Set up JobGoblin');
  document.body.append(dlg);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(false); });
  dlg.addEventListener('click', onClick);
  dlg.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.a; if (k) a[k] = e.target.value; });
  dlg.addEventListener('keydown', (e) => {
    const b = e.target.closest && e.target.closest('[role=radio]'); if (!b || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault(); const all = [...b.parentElement.querySelectorAll('[role=radio]')], n = all.length, i = all.indexOf(b);
    const to = all[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + n) % n];
    if (a[to.dataset.k] !== to.dataset.v) to.click(); to.focus();
  });
  dlg.addEventListener('submit', (e) => { if (e.target.closest('.obfld')) e.preventDefault(); }, true);
  dlg.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, i = f.querySelector('input'), v = i.value.trim(); if (v) { const k = f.dataset.list; if (!a[k].includes(v)) a[k].push(v.slice(0, 60)); i.value = ''; draw(); dlg.querySelector(`form[data-list="${k}"] input`).focus(); } });
  dlg.addEventListener('dragover', (e) => { const z = e.target.closest('.drop2'); if (z) { e.preventDefault(); z.classList.add('over'); } });
  dlg.addEventListener('dragleave', (e) => { const z = e.target.closest('.drop2'); if (z) z.classList.remove('over'); });
  dlg.addEventListener('drop', (e) => { const z = e.target.closest('.drop2'); if (z) { e.preventDefault(); z.classList.remove('over'); if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]); } });
  draw();
  dlg.showModal();
  // The survey opens on its own once per account. Mark it seen right away, so closing it any way at all
  // (Esc, the phone's back gesture, closing the tab) never brings it back. Unfinished answers show up as
  // a "Finish setting up" card on the dashboard instead.
  if (mode === 'new' && !(JG.profile && JG.profile.onboarded_at)) JG.saveProfile({ onboarded_at: new Date().toISOString() });
  if (mode === 'new') {
    // New accounts get the free trial when the owner has it switched on (the database checks everything).
    const { data, error } = await JG.sb.rpc('claim_trial');
    if (!error && data && data.granted) { trial = data; steps.push('gift'); JG.loadPlan(); if (dlg) draw(); }
  }
}

// single = one answer (a radio group: arrow keys move, the checked one is the tab stop); otherwise toggles
const opt = (list, key, single, label = '') => `<div class="opts" role="${single ? 'radiogroup' : 'group'}"${label ? ` aria-label="${esc(label)}"` : ''}>${list.map((x, i) => {
  const [val, text] = Array.isArray(x) ? x : [x, x];
  const on = single ? a[key] === val : a[key].includes(val);
  const tab = single && !(on || (!a[key] && i === 0)) ? ' tabindex="-1"' : '';
  return `<button type="button" class="opt2" data-k="${key}" data-v="${esc(val)}"${single ? ` data-single="1" role="radio" aria-checked="${on}"${tab}` : ` aria-pressed="${on}"`}>${check}${esc(text)}</button>`;
}).join('')}</div>`;
const own = (key, ph) => `<form class="own" data-list="${key}" autocomplete="off"><input class="inp" placeholder="${ph}" maxlength="60" aria-label="${ph}"><button class="btn">Add</button></form>`;
const extra = (key, base) => a[key].filter((x) => !base.includes(x));

function pane() {
  const s = steps[at];
  if (s === 'welcome') return `<div class="hero"><svg class="gob" aria-hidden="true"><use href="#gob"/></svg>
    <h2>Welcome to JobGoblin</h2><p class="lead">I'm Gobby, your career coach. A few quick questions so my advice fits you. It takes about a minute, and you can change your answers later.</p>
    <label class="fld obfld">What should Gobby call you?<input data-a="name" maxlength="40" autocomplete="given-name" placeholder="First name" value="${esc(a.name)}"></label></div>`;
  if (s === 'looking') return `<h2>What are you looking for?</h2><p class="lead">Pick as many as you like.</p>${opt(LOOKING, 'looking_for')}
    <h3>Where are you in school?</h3>${opt(STAGES, 'stage', 1, 'Where are you in school?')}
    <h3>Where do you want to work?</h3><label class="fld obfld"><span class="sr">City and state</span><input data-a="location" maxlength="120" autocomplete="address-level2" placeholder="City, state (like Miami, FL)" value="${esc(a.location)}"></label><p class="hint2">Used to find jobs near you. Leave it blank if you're not sure yet.</p>`;
  if (s === 'interests') {
    const base = INTERESTS.concat(extra('interests', INTERESTS));
    return `<h2>What are you into?</h2><p class="lead">These help Gobby suggest jobs you'd actually like.</p>${opt(base, 'interests')}${own('interests', 'Something else you\'re into')}`;
  }
  if (s === 'careers') {
    const sug = [...new Set(a.interests.flatMap((i) => CAREERS[i] || []))];
    const base = (sug.length ? sug : ['Nurse', 'Software developer', 'Teacher', 'Electrician', 'Graphic designer', 'Business owner']).slice(0, 14);
    const all = base.concat(extra('careers', base));
    return `<h2>Any careers on your mind?</h2><p class="lead">${a.interests.length ? 'Ideas based on what you\'re into. ' : ''}It's fine to not know yet.</p>${opt(all, 'careers')}${own('careers', 'Add a career')}
      <h3>What matters most right now?</h3>${opt(GOALS, 'goals')}`;
  }
  if (s === 'resume') {
    if (resumeDone) return `<h2>Got your resume</h2><p class="lead">It's in the resume builder now, ready to polish and download as a PDF or Word file.</p>
      <div class="okline">${check}<span>Imported from ${esc(resumeDone)}</span></div>`;
    return `<h2>Do you have a resume?</h2><p class="lead">Upload it and Gobby turns it into an editable resume you can improve together. No resume yet? That's normal. Gobby can help you write your first one.</p>
      ${upErr ? `<p class="errline">${esc(upErr)}</p>` : ''}
      <button type="button" class="drop2" data-act="pick"${uploading ? ' disabled' : ''}>${uploading ? `<span class="thinking"><span class="dot"></span><span class="dot"></span><span class="dot"></span></span><b>Reading your resume</b><span>This takes about 20 seconds.</span>`
        : `<svg aria-hidden="true"><use href="#i-upload"/></svg><b>Upload your resume</b><span>PDF, Word file or a photo. You can also drop it here.</span>`}</button>`;
  }
  if (s === 'gift') {
    const plan = trial.plan === 'pro' ? 'Pro' : 'Plus', gold = JG.cfg.plans && JG.cfg.plans[trial.plan] ? JG.cfg.plans[trial.plan].gold5h : trial.plan === 'pro' ? 60 : 20;
    const ends = new Date(trial.endsAt).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    return `<div class="gift"><div class="confetti" aria-hidden="true">${confetti()}</div>
      <span class="badge2">${'<svg width="16" height="16" aria-hidden="true"><use href="#i-gift"/></svg>'}Free for ${trial.days} days</span>
      <h2>You've got JobGoblin ${plan}, on us</h2>
      <p class="lead" style="margin:8px auto 0">Everything in ${plan} is yours until ${ends}.</p>
      <ul><li>${check}<span>Unlimited Tin and Iron messages</span></li><li>${check}<span>${gold} Gold messages every 5 hours, for the hardest questions</span></li><li>${check}<span>No card needed, and nothing to cancel. After ${trial.days} days you move to the free plan.</span></li></ul></div>`;
  }
  return '';
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return '';
  const colors = ['#2f6b3a', '#d9a521', '#7cc489', '#e9c35b', '#3f8a4b'];
  return Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${colors[i % 5]};animation-delay:${(i % 9) * 0.07}s;transform:rotate(${i * 23}deg)"></i>`).join('');
}
function foot() {
  const s = steps[at], last = at === steps.length - 1;
  const back = at > 0 && s !== 'gift' ? '<button type="button" class="btn quiet" data-act="back">Back</button>' : '';
  let go = 'Continue';
  if (s === 'welcome') go = 'Let\'s go';
  if (s === 'resume') go = resumeDone ? (last ? 'Go to my dashboard' : 'Continue') : (last ? 'Skip for now' : 'Skip for now');
  if (s === 'gift') go = mode === 'preview' ? 'Finish preview' : 'Start using JobGoblin';
  if (mode === 'edit' && last) go = 'Save';
  const extra = '';
  return `${back}<div class="spacer"></div>${extra}<button type="button" class="btn primary big" data-act="next"${uploading ? ' disabled' : ''}>${go}</button>`;
}
function draw() {
  if (!dlg) return;
  const pct = steps.length > 1 ? Math.round((at / (steps.length - 1)) * 100) : 100;
  dlg.innerHTML = `<div class="frame"><div class="top"><svg aria-hidden="true"><use href="#gob"/></svg><div class="bar" role="progressbar" aria-label="Setup progress" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
    ${mode === 'preview' ? '<span class="pvtag">Preview</span>' : ''}<button type="button" class="skip" data-act="skip">${mode === 'edit' ? 'Cancel' : mode === 'preview' ? 'Close preview' : steps[at] === 'gift' ? 'Close' : 'Skip setup'}</button></div>
    <div class="pane">${pane()}</div><div class="foot">${foot()}</div></div>`;
  const h = dlg.querySelector('h2');
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
async function onClick(e) {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.k) {
    const k = b.dataset.k, v = b.dataset.v;
    if (b.dataset.single) a[k] = a[k] === v ? null : v;
    else a[k] = a[k].includes(v) ? a[k].filter((x) => x !== v) : [...a[k], v];
    if (b.dataset.single) dlg.querySelectorAll(`[data-k="${k}"]`).forEach((x) => { const on = x === b && a[k] === v; x.setAttribute('aria-checked', on); x.tabIndex = on || (!a[k] && x === b) ? 0 : -1; });
    else b.setAttribute('aria-pressed', a[k].includes(v));
    return;
  }
  switch (b.dataset.act) {
    case 'skip': return close(mode === 'new');
    case 'back': at--; return draw();
    case 'pick': { if (mode === 'preview') return JG.toast('Uploads are off in the preview. New students upload their resume here.'); const [f] = await JG.files.pick(JG.files.RESUME_TYPES); if (f) upload(f); return; }
    case 'nores': resumeDone = null; return finish(true);
    case 'next': {
      if (mode !== 'preview' && steps[at] === 'welcome' && a.name.trim() && JG.setName) JG.setName(a.name);
      if (mode !== 'preview' && steps[at] !== 'welcome' && steps[at] !== 'gift') JG.saveProfile(answers()); // keep answers as you go
      if (at < steps.length - 1) { at++; return draw(); }
      return finish();
    }
  }
}
const answers = () => ({ stage: a.stage, looking_for: a.looking_for.slice(0, 10), interests: a.interests.slice(0, 30), careers: a.careers.slice(0, 30), goals: a.goals.slice(0, 12),
  ...(a.location.trim() ? { location: a.location.replace(/\s+/g, ' ').trim().slice(0, 120) } : {}) });
async function upload(f) {
  if (mode === 'preview') return JG.toast('Uploads are off in the preview. New students upload their resume here.');
  if (uploading) return;
  uploading = true; upErr = ''; draw();
  try {
    const content = await JG.files.importResume(f);
    const id = await JG.docs.create('resume', { title: 'My resume', content, note: `Uploaded from ${f.name}` });
    if (!id) throw new Error('Couldn\'t save your resume. Try again.');
    const have = (JG.profile && JG.profile.skills) || [], low = have.map((x) => x.toLowerCase());
    const skills = [...have, ...(content.skills || []).filter((x) => !low.includes(x.toLowerCase()))].slice(0, 40);
    if (skills.length !== have.length) await JG.saveProfile({ skills });
    resumeDone = f.name;
  } catch (e) { upErr = e.message || 'Couldn\'t read that resume. Try another file.'; }
  uploading = false; draw();
}
async function finish(noResume) {
  if (noResume && at < steps.length - 1) { at++; return draw(); } // still show the trial page
  await close(true);
  if (mode === 'preview') return JG.toast('That\'s what new students see.');
  if (mode === 'new') JG.toast(noResume || !resumeDone ? 'You\'re all set. Start your first resume from the dashboard whenever you\'re ready.' : 'You\'re all set.');
}
async function close(done) {
  const d = dlg;
  dlg = null;
  if (d) { d.close(); d.remove(); }
  if (mode === 'preview') { trial = null; return; } // previews never save anything
  const patch = answers();
  if (done && mode === 'new') patch.onboarded_at = new Date().toISOString();
  if (done || mode === 'new') await JG.saveProfile(patch);
  if (JG.views.dash && JG.views.dash.reload) JG.views.dash.reload();
  if (done && JG.views.jobs && JG.views.jobs.changed) JG.views.jobs.changed();
}

JG.onboard = { open };
})();
