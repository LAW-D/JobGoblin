// Find jobs: one real listing at a time. Save it (right) or skip it (left).
// Listings come from the shared pool in the database (see supabase/job-swipe.sql and the jobs-refresh function).
(() => {
const JG = window.JG, { $, esc } = JG;
const root = $('#vJobs');
const sb = () => JG.sb;
const icon = JG.icon;
let stack = [], state = 'loading', place = '', refreshed = false, busy = false, moreToLoad = true, savedCount = 0, note = '';
const current = () => !root.hidden;
const ago = (d) => { const days = Math.floor((Date.now() - Date.parse(d)) / 864e5); return !Number.isFinite(days) || days < 0 ? '' : days === 0 ? 'Posted today' : days === 1 ? 'Posted yesterday' : days < 30 ? `Posted ${days} days ago` : 'Posted over a month ago'; };
const safe = (u) => (/^https:\/\//i.test(u || '') ? u : '');

async function load(first) {
  const { data, error } = await sb().rpc('job_feed', { lim: 20 });
  if (error || !data) { state = 'error'; return; }
  if (data.needsLocation) { state = 'place'; return; }
  place = data.location || '';
  const have = new Set(stack.map((j) => j.id));
  const fresh = (data.jobs || []).filter((j) => !have.has(j.id));
  stack = first ? data.jobs || [] : [...stack, ...fresh];
  moreToLoad = (data.jobs || []).length >= 20;
  state = stack.length ? 'cards' : 'empty';
}
// Ask the server to look for new listings near this student. It only really searches once a day per place.
async function refresh() {
  refreshed = true;
  const { data, error } = await sb().functions.invoke('jobs-refresh', { method: 'POST' }).catch(() => ({ error: true }));
  note = error || !data ? '' : data.connected === false ? 'off' : '';
  return !error && data && data.fetched > 0;
}
async function show() {
  if (state === 'cards' && stack.length) return draw();
  state = 'loading'; draw();
  await load(true);
  if (current()) draw();
  if ((state === 'empty' || stack.length < 6) && state !== 'place' && state !== 'error' && !refreshed) {
    if (state === 'empty') { state = 'looking'; draw(); }
    const got = await refresh();
    if (got || state === 'looking') { await load(!stack.length); if (current()) draw(); }
  }
}

// ---------- key facts, pulled from the posting on the device (no AI download, works on any phone) ----------
const cut = (x, n) => { x = x.replace(/\s+/g, ' ').trim(); return x.length <= n ? x : x.slice(0, x.lastIndexOf(' ', n - 1) > n * 0.6 ? x.lastIndexOf(' ', n - 1) : n - 1).replace(/[,;:]$/, '') + '…'; };
const UNIT = { hour: 'hr', hr: 'hr', hourly: 'hr', year: 'yr', yr: 'yr', annually: 'yr', annual: 'yr', week: 'wk', wk: 'wk', month: 'mo', mo: 'mo' };
const SCHED = [[/\bweekends?\b/, 'Weekends'], [/\bevenings?\b/, 'Evenings'], [/\bafter[- ]school\b/, 'After school'], [/\bflexible (?:schedule|hours|shifts)\b/, 'Flexible hours'], [/\bovernight\b/, 'Overnight'], [/\bseasonal\b/, 'Seasonal'], [/\bsummer\b/, 'Summer'], [/\bhybrid\b/, 'Hybrid']];
const PERKS = [[/employee discount|staff discount/, 'Employee discount'], [/\btips\b|gratuit/, 'Tips'], [/paid training/, 'Paid training'], [/health (?:insurance|benefits)|medical,? dental|medical insurance/, 'Health insurance'], [/paid time off|\bpto\b|paid vacation/, 'Paid time off'], [/401\(?k\)?/, '401(k)'], [/tuition (?:assistance|reimbursement)|scholarship/, 'Tuition help'], [/free meals?|meal discount|shift meals?/, 'Meals'], [/sign[- ]on bonus|\bbonus(?:es)?\b/, 'Bonus']];
const NEED = /\b(must|required|requirements?|qualif\w*|ability to|able to|availab\w*|experience (?:with|in)|knowledge of|certif\w*|licen[cs]\w*|diploma|degree|lift(?:ing)? (?:up to )?\d|stand for|years? of|proficien\w*|background in)\b/i;
const DO = /^(?:you(?:'ll| will)|responsib\w*|duties|assist\w*|help\w*|greet\w*|clean\w*|maintain\w*|prepar\w*|serv\w*|answer\w*|stock\w*|organiz\w*|feed\w*|walk\w*|bath\w*|groom\w*|care for|caring for|support\w*|operat\w*|process\w*|handl\w*|provid\w*|work with|monitor\w*|teach\w*|tutor\w*|deliver\w*|sell\w*|run\w*|cook\w*|load\w*|sort\w*|lead\w*|coach\w*|supervis\w*|track\w*|enter\w*|schedul\w*|creat\w*|design\w*|build\w*|writ\w*|answer\w*|keep\w*|ensur\w*)\b/i;
const NOISE = /equal opportunity|\beeo\b|disabilit|accommodat|background check|e-verify|drug[- ]?(?:free|test|screen)|apply (?:now|today|online)|click|privacy|about (?:us|the company)|^we(?: are|'re) (?:a|an|the|proud|one)\b|our (?:company|mission|team) (?:is|was)|founded in|https?:\/\/|\bwww\./i;
function facts(j) {
  const t = String(j.description || '').replace(/\r/g, ''), low = t.toLowerCase(), f = { chips: [], does: [], needs: [], perks: [] };
  let pay = j.salary || '';
  if (!pay) {
    const m = t.match(/\$\s?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?)(?:\s?(?:-|–|—|to)\s?\$?\s?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?))?\s*(?:\/|per|an|a)\s*(hour|hr|hourly|year|yr|annually|annual|week|wk|month|mo)\b/i);
    if (m) pay = `$${m[1]}${m[2] ? `–$${m[2]}` : ''}/${UNIT[m[3].toLowerCase()]}`;
  }
  if (pay) f.chips.push(['pay', pay]);
  if (j.type) f.chips.push(['', j.type]);
  const h = low.match(/(\d{1,2})\s?(?:-|–|to)\s?(\d{1,2})\s?(?:hours|hrs)\s?(?:per|a|\/|each)\s?week/) || low.match(/(?:up to|about|approximately|around)\s(\d{1,2})\s?(?:hours|hrs)\s?(?:per|a|\/)\s?week/);
  if (h) f.chips.push(['', h[2] ? `${h[1]}–${h[2]} hrs/wk` : `≤${h[1]} hrs/wk`]);
  SCHED.filter(([r]) => r.test(low)).slice(0, 2).forEach(([, l]) => f.chips.push(['', l]));
  const age = low.match(/(?:must be|at least|minimum age(?: of| is)?|aged?|applicants? (?:must be|should be))\s*(1[4-9]|2[01])\s*(?:\+|years|yrs|or older)/) || low.match(/\b(1[4-8])\s?\+(?!\s?(?:years|yrs))/);
  if (age) f.chips.push(['', `Age ${age[1]}+`]);
  const yrs = low.match(/(\d{1,2})\+?\s?(?:-\s?\d{1,2}\s)?(?:years?|yrs?)\s(?:of\s)?(?:[a-z/-]+\s){0,3}experience/);
  if (/no (?:prior |previous )?experience (?:is )?(?:necessary|required|needed)|\bwill train\b|training (?:is )?provided|\bentry[- ]level\b/.test(low)) f.chips.push(['ok', 'No experience needed']);
  else if (yrs && +yrs[1] > 0) f.chips.push(['warn', `${yrs[1]}+ yrs experience`]);
  if (/bachelor'?s|\bb\.?s\.? degree|\bb\.?a\.? degree|master'?s degree/.test(low)) f.chips.push(['warn', 'Degree required']);
  if (j.remote && !f.chips.some((c) => c[1] === 'Remote')) f.chips.push(['', 'Remote']);
  f.perks = PERKS.filter(([r]) => r.test(low)).map(([, l]) => l).slice(0, 4);
  const seen = new Set();
  const parts = t.split(/\n+|•|·|•|▪|\s\*\s|(?<=[.!?])\s+(?=[A-Z])/).map((x) => x.replace(/^[\s\-–*>:]+/, '').trim()).filter((x) => x.length >= 14 && x.length <= 260 && !NOISE.test(x));
  const HEADER = /^(?:job )?(?:summary|description|overview|responsibilities|duties|requirements|qualifications|what you(?:'ll| will) do|what we(?:'re| are) looking for|benefits|perks|about(?: the role| you)?|skills)\b[^.]{0,30}:?$/i;
  for (const x of parts) {
    if (x.endsWith(':') || HEADER.test(x)) continue; // section headings, not content
    const k = x.toLowerCase().slice(0, 40); if (seen.has(k)) continue; seen.add(k);
    if (NEED.test(x) && f.needs.length < 3) f.needs.push(cut(x, 110));
    else if (DO.test(x) && f.does.length < 3) f.does.push(cut(x, 110));
  }
  f.lead = !f.does.length && !f.needs.length ? cut(parts.slice(0, 2).join(' ') || t, 240) : '';
  return f;
}

function card(j, top) {
  const f = facts(j), letter = esc((j.company || j.title || '?').trim().charAt(0).toUpperCase());
  const chips = f.chips.map(([k, l]) => `<span class="jchip${k ? ' ' + k : ''}">${esc(l)}</span>`).join('');
  const why = Array.isArray(j.why) ? j.why.filter(Boolean).slice(0, 3) : [];
  const fit = Number.isFinite(+j.fit) && j.fit !== null && j.fit !== undefined ? Math.max(0, Math.min(100, Math.round(+j.fit))) : null;
  const from = j.source === 'usajobs' ? 'Via USAJOBS. JobGoblin isn\'t part of the U.S. government' : j.publisher ? esc(j.publisher) : '';
  const list = (h, xs) => (xs.length ? `<h3>${h}</h3><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  return `<article class="jcard${top ? ' top' : ''}" data-id="${esc(j.id)}"${top ? ' tabindex="0" aria-label="' + esc(j.title) + (j.company ? ' at ' + esc(j.company) : '') + '"' : ' aria-hidden="true"'}>
    <span class="stamp yes" aria-hidden="true">Save</span><span class="stamp no" aria-hidden="true">Skip</span>
    <div class="jtop"><span class="jbadge" aria-hidden="true">${letter}</span><div class="jtt"><h2>${esc(j.title)}</h2><p class="co">${esc([j.company, j.location].filter(Boolean).join(' · ')) || 'Company not listed'}</p></div>
     ${fit !== null ? `<span class="fit" title="How well this matches what you told Gobby"><b>${fit}%</b>match</span>` : ''}</div>
    ${chips ? `<div class="jchips">${chips}</div>` : ''}
    ${why.length ? `<p class="jwhy"><span>Why you're seeing it</span>${why.map(esc).join(' · ')}</p>` : ''}
    <div class="jbody">
      ${list('What you\'d do', f.does)}${list('What they want', f.needs)}
      ${f.lead ? `<p class="jlead">${esc(f.lead)}</p>` : ''}
      ${f.perks.length ? `<h3>Perks</h3><p class="jperks">${f.perks.map(esc).join(' · ')}</p>` : ''}
      ${j.description ? `<details class="jfull"><summary>Full description</summary><p>${esc(j.description)}</p></details>` : '<p class="jlead">No description given. Open the posting for details.</p>'}
    </div>
    <div class="jfoot"><span>${[from, ago(j.posted)].filter(Boolean).join(' · ')}</span>${safe(j.applyUrl) && top ? `<a href="${esc(safe(j.applyUrl))}" target="_blank" rel="noopener noreferrer">Open posting${icon('link')}</a>` : ''}</div>
  </article>`;
}
const wide = () => window.matchMedia('(min-width: 900px)').matches;
function helpHTML() {
  const paid = JG.plan && (JG.plan.plan === 'plus' || JG.plan.plan === 'pro');
  return `<details class="jhelp"${wide() ? ' open' : ''}><summary>How it works</summary>
    <dl class="jkeys"><dt><kbd>→</kbd> Save</dt><dd>or swipe right. Goes to <a href="#/myjobs">My jobs</a>.</dd><dt><kbd>←</kbd> Skip</dt><dd>or swipe left. Won't show again.</dd></dl>
    <ul><li><b>Order:</b> your interests and careers, job type, level, then newest.</li><li>Saves and skips tune the order.</li><li>New listings: once a day per city.</li>
    ${paid ? '<li>Saving also starts the application (Plus/Pro).</li>' : ''}<li>Change what you're after: <button type="button" class="linkbtn" data-act="profile">Edit</button></li></ul></details>`;
}
function draw() {
  const head = `<div class="mbar"><button class="menu" data-act="menu" aria-label="Open menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><b>Find jobs</b></div>`;
  const title = `<div class="jhead"><h1>Find jobs</h1>${place && state !== 'place' ? `<p>Near <b>${esc(place)}</b> <button type="button" class="linkbtn" data-act="place">Change</button></p>` : ''}</div>`;
  let body;
  if (state === 'loading' || state === 'looking') body = `<div class="jnote"><p class="big">${state === 'looking' ? 'Looking for jobs near you…' : 'Loading…'}</p>${state === 'looking' ? '<p>First search for a city takes a few seconds.</p>' : ''}</div>`;
  else if (state === 'error') body = '<div class="jnote"><p class="big">Jobs didn\'t load.</p><p>Check your connection.</p><button class="btn primary" data-act="retry">Try again</button></div>';
  else if (state === 'place') body = `<form class="jnote jplace" id="jPlace" autocomplete="off"><p class="big">Where do you want to work?</p><p>Part-time, internships and entry-level jobs near this city.</p>
      <label class="fld">City, state<input name="place" maxlength="120" required placeholder="Miami, FL" value="${esc(place)}"></label>
      <div class="btns">${place ? '<button type="button" class="btn" data-act="cancelplace">Cancel</button>' : ''}<button class="btn primary">Show jobs</button></div></form>`;
  else if (state === 'empty') body = `<div class="jnote"><p class="big">${note === 'off' ? 'Job listings aren\'t connected yet.' : savedCount ? 'You\'re through the list.' : 'No new jobs near you right now.'}</p>
      <p>${note === 'off' ? 'They\'ll show up here once they are.' : `${esc(place)} gets new listings once a day. Check back tomorrow, or try a bigger city nearby.`}</p>
      <div class="btns"><button class="btn" data-act="place">Change city</button><a class="btn primary" href="#/myjobs">My jobs</a></div></div>`;
  else body = `<div class="jgrid"><div class="jmain"><div class="jstack" id="jStack">${stack.slice(0, 2).reverse().map((j, i, a) => card(j, i === a.length - 1)).join('')}</div>
      <div class="jacts"><button type="button" class="jbtn no" data-act="skip" aria-label="Skip this job" aria-keyshortcuts="ArrowLeft">${icon('x')}<span>Skip</span></button>
       <button type="button" class="jbtn yes" data-act="save" aria-label="Save this job" aria-keyshortcuts="ArrowRight">${icon('bookmark')}<span>Save</span></button></div></div>
      <div class="jside" role="complementary" aria-label="How Find jobs works">${helpHTML()}<p class="jcount"><b>${stack.length}${moreToLoad ? '+' : ''}</b> in the list${savedCount ? ` · <b>${savedCount}</b> saved` : ''}</p></div></div>`;
  root.innerHTML = `<div class="vscroll">${head}<div class="jwrap${state === 'cards' ? ' has' : ''}">${title}${body}</div></div>`;
  if (state === 'cards') wire();
  if (state === 'place') { const i = root.querySelector('[name=place]'); if (i) i.focus(); }
}

async function decide(liked, flyFrom) {
  const j = stack[0], el = root.querySelector('.jcard.top');
  if (!j || busy) return;
  busy = true;
  const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (el) {
    el.classList.add(liked ? 'go-yes' : 'go-no');
    if (!quick) { el.style.transition = 'transform .26s ease-in, opacity .26s ease-in'; el.style.transform = `translate(${liked ? 140 : -140}%, ${flyFrom || 0}px) rotate(${liked ? 16 : -16}deg)`; el.style.opacity = '0'; }
  }
  const [{ data, error }] = await Promise.all([sb().rpc('swipe_job', { listing: j.id, liked }), new Promise((r) => setTimeout(r, quick ? 0 : 240))]);
  busy = false;
  if (error) { JG.toast(error.message || 'Couldn\'t save that. Try again.'); return draw(); }
  stack.shift();
  if (liked && data && data.saved) {
    savedCount++;
    const D = JG.views.dash;
    // Plus and Pro: saving a job also starts getting the application ready
    if (D && D.canPrepare && D.canPrepare() && data.jobId) D.prepareById(data.jobId);
    else { JG.toast(`Saved: ${j.title}`, { action: 'My jobs', onAction: () => JG.go('#/myjobs') }); if (D && D.reload) D.reload(); }
  }
  if (!stack.length) { state = 'loading'; draw(); if (moreToLoad) await load(true); else state = 'empty'; if (state === 'empty' && !refreshed) { state = 'looking'; draw(); await refresh(); await load(true); } }
  else if (stack.length <= 3 && moreToLoad) load(false);
  if (current()) { draw(); const t = root.querySelector('.jcard.top'); if (t) t.focus({ preventScroll: true }); }
}

// Dragging the top card. Past a third of its width, letting go decides.
function wire() {
  const el = root.querySelector('.jcard.top');
  if (!el) return;
  let x0 = 0, y0 = 0, dx = 0, dy = 0, down = false, moved = false;
  const set = () => { el.style.transform = `translate(${dx}px, ${dy * 0.25}px) rotate(${dx / 22}deg)`; const k = Math.min(1, Math.abs(dx) / 110); el.style.setProperty('--yes', dx > 0 ? k : 0); el.style.setProperty('--no', dx < 0 ? k : 0); };
  el.addEventListener('pointerdown', (e) => { if (busy || e.button > 0 || e.target.closest('a,button,summary,.jfull[open] p')) return; down = true; moved = false; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; el.style.transition = 'none'; });
  el.addEventListener('pointermove', (e) => { if (!down) return; dx = e.clientX - x0; dy = e.clientY - y0; if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { moved = true; try { el.setPointerCapture(e.pointerId); } catch {} } if (moved) set(); });
  const up = () => { if (!down) return; down = false; if (!moved) return; const far = Math.abs(dx) > Math.min(140, el.offsetWidth / 3); if (far) return decide(dx > 0, dy * 0.25); el.style.transition = 'transform .2s ease-out'; dx = dy = 0; set(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}

root.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  switch (t.dataset.act) {
    case 'menu': return JG.sideOpen(true);
    case 'save': return decide(true);
    case 'skip': return decide(false);
    case 'profile': return JG.onboard && JG.onboard.open(JG.setupDone(JG.profile) ? 'edit' : undefined);
    case 'retry': refreshed = false; stack = []; state = 'loading'; return show();
    case 'place': state = 'place'; return draw();
    case 'cancelplace': state = stack.length ? 'cards' : 'empty'; return draw();
  }
});
root.addEventListener('submit', async (e) => {
  if (e.target.id !== 'jPlace') return;
  e.preventDefault();
  const v = String(new FormData(e.target).get('place') || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!/[a-z0-9]/i.test(v)) return;
  const btn = e.target.querySelector('.primary'); btn.disabled = true;
  if (!(await JG.saveProfile({ location: v }))) { btn.disabled = false; return; }
  place = v; stack = []; refreshed = false; state = 'loading';
  show();
});
document.addEventListener('keydown', (e) => {
  if (!current() || state !== 'cards' || busy || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.closest && e.target.closest('input,textarea,select,dialog,[contenteditable]')) return;
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); decide(true); } else if (e.key === 'ArrowLeft') { e.preventDefault(); decide(false); }
});

// after the student edits what they're after, the order changes: start the list over
JG.views.jobs = { show, leave() {}, changed() { stack = []; refreshed = false; state = 'loading'; if (current()) show(); } };
})();
