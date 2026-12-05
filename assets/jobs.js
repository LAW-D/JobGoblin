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

function card(j, top) {
  const letter = esc((j.company || j.title || '?').trim().charAt(0).toUpperCase());
  const chips = [j.type, j.salary, j.remote ? 'Remote' : ''].filter(Boolean).map((c) => `<span class="jchip">${esc(c)}</span>`).join('');
  const long = (j.description || '').length > 420;
  const from = j.source === 'usajobs' ? 'From USAJOBS. JobGoblin is not a government site.' : j.publisher ? `Found on ${esc(j.publisher)}` : '';
  return `<article class="jcard${top ? ' top' : ''}" data-id="${esc(j.id)}"${top ? ' tabindex="0" aria-label="' + esc(j.title) + (j.company ? ' at ' + esc(j.company) : '') + '"' : ' aria-hidden="true"'}>
    <span class="stamp yes" aria-hidden="true">Save</span><span class="stamp no" aria-hidden="true">Skip</span>
    <div class="jtop"><span class="jbadge" aria-hidden="true">${letter}</span><div><h2>${esc(j.title)}</h2><p class="co">${esc([j.company, j.location].filter(Boolean).join(' · ')) || 'Company not listed'}</p></div></div>
    ${chips ? `<div class="jchips">${chips}</div>` : ''}
    <div class="desc${long ? ' clip' : ''}"><p>${esc(j.description || 'No description was given. Open the full posting to read more.')}</p></div>
    ${long && top ? '<button type="button" class="more" data-act="more">Read more</button>' : ''}
    <div class="jfoot"><span>${[from, ago(j.posted)].filter(Boolean).join(' · ')}</span>${safe(j.applyUrl) && top ? `<a href="${esc(safe(j.applyUrl))}" target="_blank" rel="noopener noreferrer">Open the full posting${icon('link')}</a>` : ''}</div>
  </article>`;
}
function draw() {
  const head = `<div class="mbar"><button class="menu" data-act="menu" aria-label="Open menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><b>Find jobs</b></div>`;
  const title = `<div class="jhead"><h1>Find jobs</h1>${place && state !== 'place' ? `<p>Near <b>${esc(place)}</b>, picked to match what you told Gobby. <button type="button" class="linkbtn" data-act="place">Change place</button></p>` : ''}</div>`;
  let body;
  if (state === 'loading' || state === 'looking') body = `<div class="jnote"><p class="big">${state === 'looking' ? 'Looking for jobs near you…' : 'Loading…'}</p>${state === 'looking' ? '<p>This can take a few seconds the first time.</p>' : ''}</div>`;
  else if (state === 'error') body = '<div class="jnote"><p class="big">Jobs couldn\'t load.</p><p>Check your connection and try again.</p><button class="btn primary" data-act="retry">Try again</button></div>';
  else if (state === 'place') body = `<form class="jnote jplace" id="jPlace" autocomplete="off"><p class="big">Where do you want to work?</p><p>Gobby looks for part-time jobs, internships and entry-level work near there.</p>
      <label class="fld">City and state<input name="place" maxlength="120" required placeholder="Miami, FL" value="${esc(place)}"></label>
      <div class="btns">${place ? '<button type="button" class="btn" data-act="cancelplace">Cancel</button>' : ''}<button class="btn primary">Show me jobs</button></div></form>`;
  else if (state === 'empty') body = `<div class="jnote"><p class="big">${note === 'off' ? 'Job listings aren\'t connected yet.' : savedCount ? 'That\'s everything for now.' : 'No new jobs near you right now.'}</p>
      <p>${note === 'off' ? 'They\'ll show up here as soon as they are.' : `New listings near ${esc(place)} are checked once a day. Come back tomorrow, or try a bigger city nearby.`}</p>
      <div class="btns"><button class="btn" data-act="place">Change place</button><a class="btn primary" href="#/">See my saved jobs</a></div></div>`;
  else body = `<div class="jstack" id="jStack">${stack.slice(0, 2).reverse().map((j, i, a) => card(j, i === a.length - 1)).join('')}</div>
      <div class="jacts"><button type="button" class="jbtn no" data-act="skip" aria-label="Skip this job">${icon('x')}<span>Skip</span></button>
       <button type="button" class="jbtn yes" data-act="save" aria-label="Save this job">${icon('bookmark')}<span>Save</span></button></div>
      <p class="jhint">Swipe the card, or use the left and right arrow keys. Saved jobs go to your dashboard.</p>`;
  root.innerHTML = `<div class="vscroll">${head}<div class="jwrap">${title}${body}</div></div>`;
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
    else { JG.toast(`Saved: ${j.title}`, { action: 'See my jobs', onAction: () => JG.go('#/') }); if (D && D.reload) D.reload(); }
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
  el.addEventListener('pointerdown', (e) => { if (busy || e.button > 0 || e.target.closest('a,button,.desc.open')) return; down = true; moved = false; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; el.style.transition = 'none'; });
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
    case 'more': { const d = root.querySelector('.jcard.top .desc'); d.classList.remove('clip'); d.classList.add('open'); return t.remove(); }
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

JG.views.jobs = { show, leave() {} };
})();
