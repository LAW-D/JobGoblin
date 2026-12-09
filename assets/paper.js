// How resumes and cover letters look: the on-screen preview, the PDF and the Word file all come from here,
// so what you see is what you download. Templates: classic (Times), modern (Helvetica, green headings), compact.
(() => {
const JG = window.JG, esc = JG.esc;
const SECTIONS = ['summary', 'experience', 'education', 'projects', 'skills', 'awards', 'extras'];
// experience entries can be a job (''), volunteering or an activity (club, sport, leadership); each kind gets its own heading
const KINDS = ['', 'volunteer', 'activity'];
const today = () => new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const S = (v) => (typeof v === 'string' ? v : '');
const A = (v) => (Array.isArray(v) ? v : []);
const T = (v) => A(v).map(S).filter((x) => x.trim());

// ---------- the documents' shape (matches api/doc.js) ----------
const blank = {
  resume: () => ({ template: 'classic', name: JG.name(), headline: '', email: (JG.me && JG.me.email) || '', phone: '', location: '', links: [], summary: '', experience: [], education: [], projects: [], skills: [], awards: [], extras: [], order: SECTIONS.slice() }),
  cover_letter: () => ({ template: 'classic', name: JG.name(), email: (JG.me && JG.me.email) || '', phone: '', location: '', date: today(), recipient: { name: '', title: '', company: '', address: '' }, greeting: 'Dear Hiring Manager,', paragraphs: [], closing: 'Sincerely,' }),
};
function normalize(kind, c = {}) {
  const b = blank[kind]();
  if (kind === 'resume') {
    const order = A(c.order).filter((x) => SECTIONS.includes(x));
    return {
      ...b, ...pick(c, ['template', 'name', 'headline', 'email', 'phone', 'location', 'summary']),
      links: T(c.links), skills: T(c.skills),
      experience: A(c.experience).map((e) => ({ title: S(e && e.title), org: S(e && e.org), location: S(e && e.location), start: S(e && e.start), end: S(e && e.end), bullets: T(e && e.bullets), kind: KINDS.includes(e && e.kind) ? e.kind : '' })),
      education: A(c.education).map((e) => ({ school: S(e && e.school), degree: S(e && e.degree), location: S(e && e.location), start: S(e && e.start), end: S(e && e.end), details: T(e && e.details) })),
      projects: A(c.projects).map((e) => ({ name: S(e && e.name), role: S(e && e.role), start: S(e && e.start), end: S(e && e.end), bullets: T(e && e.bullets) })),
      awards: A(c.awards).map((e) => ({ title: S(e && e.title), org: S(e && e.org), date: S(e && e.date), details: S(e && e.details) })),
      extras: A(c.extras).map((e) => ({ label: S(e && e.label), items: T(e && e.items) })),
      order: [...new Set([...order, ...SECTIONS])],
    };
  }
  const r = c.recipient || {};
  return { ...b, ...pick(c, ['template', 'name', 'email', 'phone', 'location', 'date', 'greeting', 'closing']), recipient: { name: S(r.name), title: S(r.title), company: S(r.company), address: S(r.address) }, paragraphs: T(c.paragraphs) };
}
function pick(c, keys) { const o = {}; for (const k of keys) if (typeof c[k] === 'string') o[k] = c[k]; if (!['classic', 'modern', 'compact'].includes(o.template)) delete o.template; return o; }

// ---------- one layout model, three outputs ----------
const dates = (a, b) => [a, b].map((x) => S(x).trim()).filter(Boolean).join(' – ');
const short = (list) => list.every((x) => x.length <= 32);
function model(kind, c) {
  const contact = [c.location, c.phone, c.email, ...(c.links || [])].map((x) => S(x).trim()).filter(Boolean);
  if (kind === 'cover_letter') return { name: c.name.trim(), contact };
  const sections = [];
  for (const key of c.order) {
    if (key === 'summary' && c.summary.trim()) sections.push({ key, title: 'Summary', text: c.summary.trim() });
    if (key === 'experience') for (const [kind, title] of [['', 'Experience'], ['volunteer', 'Volunteering'], ['activity', 'Activities and leadership']]) {
      const list = c.experience.filter((e) => (e.kind || '') === kind);
      if (list.length) sections.push({ key, title, items: list.map((e) => ({ a: e.org || e.title, ar: dates(e.start, e.end), b: e.org ? e.title : '', br: e.location, bullets: e.bullets })) });
    }
    if (key === 'education' && c.education.length) sections.push({ key, title: 'Education', items: c.education.map((e) => ({ a: e.school, ar: dates(e.start, e.end), b: e.degree, br: e.location, bullets: e.details })) });
    if (key === 'projects' && c.projects.length) sections.push({ key, title: 'Projects', items: c.projects.map((e) => ({ a: e.name, ar: dates(e.start, e.end), b: e.role, br: '', bullets: e.bullets })) });
    if (key === 'skills' && c.skills.length) sections.push({ key, title: 'Skills', text: c.skills.join(', ') });
    if (key === 'awards' && c.awards.some((x) => x.title.trim())) sections.push({ key, title: 'Awards and honors', items: c.awards.filter((x) => x.title.trim()).map((x) => ({ a: x.title, ar: x.date, b: x.org, br: '', bullets: x.details.trim() ? [x.details.trim()] : [] })) });
    if (key === 'extras') for (const x of c.extras) if (x.label.trim() && x.items.length) sections.push({ key, title: x.label.trim(), ...(short(x.items) ? { text: x.items.join(', ') } : { list: x.items }) });
  }
  return { name: c.name.trim(), headline: S(c.headline).trim(), contact, sections };
}

// ---------- on-screen preview (HTML) ----------
function header(m, c, tpl) {
  const name = m.name ? esc(m.name) : '<span class="ph">Your name</span>';
  const contact = m.contact.length ? m.contact.map(esc).join(tpl === 'compact' ? '<br>' : ' &nbsp;|&nbsp; ') : '<span class="ph">Email, phone and city</span>';
  if (tpl === 'compact') return `<div class="hd"><div><h1>${name}</h1>${m.headline ? `<div class="headline">${esc(m.headline)}</div>` : ''}</div><div class="contact">${contact}</div></div>`;
  return `<div class="hd"><h1>${name}</h1>${m.headline ? `<div class="headline">${esc(m.headline)}</div>` : ''}<div class="contact">${contact}</div></div>`;
}
function html(kind, content) {
  const c = normalize(kind, content), tpl = c.template, m = model(kind, c);
  if (kind === 'cover_letter') {
    const r = c.recipient, to = [r.name, r.title, r.company, r.address].filter((x) => x.trim());
    const body = c.paragraphs.length ? c.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('') : '<p class="ph">Your letter will appear here. Ask Gobby for a first draft, or write it in the Edit tab.</p>';
    return `<div class="paper ${tpl}">${header(m, c, tpl)}<div class="letter"><p class="lh">${esc(c.date)}</p>${to.length ? `<div class="to">${to.map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : ''}<p>${esc(c.greeting)}</p>${body}<p>${esc(c.closing)}</p><p class="sig">${m.name ? esc(m.name) : ''}</p></div></div>`;
  }
  const secs = m.sections.map((s) => `<section data-sec="${s.key}"><h2>${esc(s.title)}</h2>${
    s.items ? s.items.map((it) => `<div class="it"><div class="row"><b>${esc(it.a)}</b><span class="d">${esc(it.ar)}</span></div>${it.b || it.br ? `<div class="row sub2"><span>${esc(it.b)}</span><span class="d">${esc(it.br)}</span></div>` : ''}${it.bullets.length ? `<ul>${it.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`).join('')
    : s.list ? `<ul>${s.list.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : `<p class="sk">${esc(s.text)}</p>`}</section>`).join('');
  return `<div class="paper ${tpl}">${header(m, c, tpl)}${secs || '<p class="ph">Your sections show up here as you add them: experience, education, skills and more.</p>'}</div>`;
}

// ---------- files ----------
// PDFs use the built-in PDF fonts, which only know Western European characters. Swap or drop the rest.
const ansi = (s) => S(s).replace(/[‐‑‒−]/g, '-').replace(/→/g, '->').replace(/[   ]/g, ' ')
  .replace(/[^\u0000-ÿ–—‘’‚“”„†‡•…‰‹›€™ŒœŠšŸŽžƒˆ˜]/g,
    (ch) => ch.normalize('NFKD').replace(/[^\u0000-ÿ]/g, ''));
const LIBS = {
  pdf: [['https://cdn.jsdelivr.net/npm/pdfmake@0.3.15/build/pdfmake.min.js', 'sha384-lJjkNYQHjhYWjPQ1J+VRmUWLHQmI3rSWm4a1O5DgTZE9pnOWGEIZrB1+6CPiCBO4'],
    ['https://cdn.jsdelivr.net/npm/pdfmake@0.3.15/build/standard-fonts/Times.js', 'sha384-y/dBmhl0YEph+tuAYmmisNrcQrcV4KVDpYKBda0pT8Cd/VLggAFt7VDMaumsFChM'],
    ['https://cdn.jsdelivr.net/npm/pdfmake@0.3.15/build/standard-fonts/Helvetica.js', 'sha384-oc8NVA5lSfuFGKejddabIsnC5cXhEXQrtQN3ZTnWALixt3NXTp8ILiLb6I8MZy+D']],
  docx: [['https://cdn.jsdelivr.net/npm/docx@9.16.2/dist/index.iife.js', 'sha384-N5FalU11rkMn4iXbuLNeqDkaEDkS8A5qj2AO0BPRYee6aqexA451/IAX89Uis0N5']],
};
const loaded = {};
function lib(name) {
  return loaded[name] || (loaded[name] = LIBS[name].reduce((p, [src, integrity]) => p.then(() => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.integrity = integrity; s.crossOrigin = 'anonymous';
    s.onload = res; s.onerror = () => { delete loaded[name]; rej(new Error('Couldn\'t load the file maker. Check your connection and try again.')); };
    document.head.append(s);
  })), Promise.resolve()));
}
const look = (tpl) => ({
  font: tpl === 'classic' ? 'Times' : 'Helvetica', word: tpl === 'classic' ? 'Times New Roman' : 'Arial',
  size: tpl === 'compact' ? 9.5 : tpl === 'modern' ? 10 : 11, accent: tpl === 'modern' ? '#1f3d36' : '#222222',
  margin: tpl === 'compact' ? 40 : 54, center: tpl === 'classic',
});

function pdfDef(kind, content) {
  const c = normalize(kind, content), m = model(kind, c), L = look(c.template), W = 612 - 2 * L.margin, a = ansi;
  const body = [];
  if (c.template === 'compact') {
    body.push({ columns: [{ stack: [{ text: a(m.name), fontSize: 20, bold: true }, m.headline ? { text: a(m.headline), margin: [0, 2, 0, 0] } : ''] }, { width: 'auto', text: m.contact.map(a).join('\n'), alignment: 'right', fontSize: 9 }] });
    body.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 1.5, lineColor: '#222222' }], margin: [0, 6, 0, 4] });
  } else {
    const al = L.center ? 'center' : 'left';
    body.push({ text: a(m.name), fontSize: c.template === 'modern' ? 24 : 22, bold: true, color: L.accent, alignment: al });
    if (m.headline) body.push({ text: a(m.headline), alignment: al, margin: [0, 3, 0, 0], color: '#333333' });
    body.push({ text: m.contact.map(a).join('   |   '), alignment: al, fontSize: L.size - 1, color: '#333333', margin: [0, 4, 0, 6] });
  }
  if (kind === 'cover_letter') {
    const r = c.recipient, to = [r.name, r.title, r.company, r.address].filter((x) => x.trim());
    body.push({ text: a(c.date), margin: [0, 16, 0, 0] });
    if (to.length) body.push({ text: to.map(a).join('\n'), margin: [0, 14, 0, 0] });
    body.push({ text: a(c.greeting), margin: [0, 16, 0, 10] });
    for (const p of c.paragraphs) body.push({ text: a(p), margin: [0, 0, 0, 10], alignment: 'left' });
    body.push({ text: a(c.closing), margin: [0, 4, 0, 0] }, { text: a(m.name), margin: [0, 28, 0, 0] });
  } else {
    for (const s of m.sections) {
      body.push({ text: a(s.title).toUpperCase(), bold: true, fontSize: L.size - 0.5, characterSpacing: 0.8, color: c.template === 'compact' ? '#555555' : L.accent, margin: [0, c.template === 'compact' ? 8 : 11, 0, 2] });
      if (c.template !== 'compact') body.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: c.template === 'modern' ? 1.5 : 0.6, lineColor: L.accent }], margin: [0, 0, 0, 5] });
      if (s.items) for (const it of s.items) body.push({ unbreakable: it.bullets.length <= 6, margin: [0, 0, 0, 6], stack: [
        { columns: [{ text: a(it.a), bold: true }, { width: 'auto', text: a(it.ar), fontSize: L.size - 1, color: '#333333' }], columnGap: 12 },
        ...(it.b || it.br ? [{ columns: [{ text: a(it.b), italics: true }, { width: 'auto', text: a(it.br), italics: true, fontSize: L.size - 1, color: '#333333' }], columnGap: 12 }] : []),
        ...(it.bullets.length ? [{ ul: it.bullets.map(a), margin: [8, 2, 0, 0] }] : []),
      ] });
      else if (s.list) body.push({ ul: s.list.map(a), margin: [8, 0, 0, 4] });
      else body.push({ text: a(s.text), margin: [0, 0, 0, 4] });
    }
  }
  return { pageSize: 'LETTER', pageMargins: [L.margin, L.margin - 4, L.margin, L.margin - 4], content: body,
    defaultStyle: { font: L.font, fontSize: L.size, lineHeight: 1.15 }, info: { title: `${m.name || 'Untitled'} ${kind === 'resume' ? 'resume' : 'cover letter'}`, creator: 'JobGoblin' } };
}

async function wordFile(kind, content) {
  await lib('docx');
  const D = window.docx, c = normalize(kind, content), m = model(kind, c), L = look(c.template);
  const tw = (pt) => Math.round(pt * 20), half = (pt) => Math.round(pt * 2), color = L.accent.slice(1);
  const marg = tw(L.margin), width = 12240 - 2 * marg, al = L.center ? D.AlignmentType.CENTER : D.AlignmentType.LEFT;
  const run = (text, o = {}) => new D.TextRun({ text: S(text), ...o });
  const P = (o) => new D.Paragraph(o);
  const out = [
    P({ alignment: al, children: [run(m.name, { bold: true, size: half(c.template === 'modern' ? 24 : c.template === 'compact' ? 20 : 22), color })] }),
    ...(m.headline ? [P({ alignment: al, spacing: { before: 40 }, children: [run(m.headline, { color: '333333' })] })] : []),
    P({ alignment: al, spacing: { before: 60, after: 120 }, children: [run(m.contact.join('   |   '), { size: half(L.size - 1), color: '333333' })] }),
  ];
  const twoSides = (left, right, o = {}) => P({ tabStops: [{ type: D.TabStopType.RIGHT, position: width }], children: [run(left, o), new D.TextRun({ children: [new D.Tab(), S(right)], size: half(L.size - 1), color: '333333', italics: !!o.italics })] });
  const bullet = (t) => P({ numbering: { reference: 'dots', level: 0 }, spacing: { after: 20 }, children: [run(t)] });
  if (kind === 'cover_letter') {
    const r = c.recipient, to = [r.name, r.title, r.company, r.address].filter((x) => x.trim());
    out.push(P({ spacing: { before: 240 }, children: [run(c.date)] }));
    if (to.length) out.push(P({ spacing: { before: 200 }, children: to.flatMap((x, i) => (i ? [new D.TextRun({ text: x, break: 1 })] : [run(x)])) }));
    out.push(P({ spacing: { before: 240, after: 160 }, children: [run(c.greeting)] }));
    for (const p of c.paragraphs) out.push(P({ spacing: { after: 160 }, children: [run(p)] }));
    out.push(P({ spacing: { before: 80 }, children: [run(c.closing)] }), P({ spacing: { before: 480 }, children: [run(m.name)] }));
  } else {
    for (const s of m.sections) {
      out.push(P({ spacing: { before: 220, after: 80 }, border: c.template === 'compact' ? undefined : { bottom: { style: D.BorderStyle.SINGLE, size: c.template === 'modern' ? 12 : 6, color, space: 1 } },
        children: [run(s.title.toUpperCase(), { bold: true, color: c.template === 'compact' ? '555555' : color, characterSpacing: 16 })] }));
      if (s.items) for (const it of s.items) {
        out.push(twoSides(it.a, it.ar, { bold: true }));
        if (it.b || it.br) out.push(twoSides(it.b, it.br, { italics: true }));
        it.bullets.forEach((b) => out.push(bullet(b)));
        out.push(P({ spacing: { after: 60 }, children: [] }));
      } else if (s.list) s.list.forEach((b) => out.push(bullet(b)));
      else out.push(P({ children: [run(s.text)] }));
    }
  }
  const doc = new D.Document({
    creator: 'JobGoblin', title: `${m.name || 'Untitled'} ${kind === 'resume' ? 'resume' : 'cover letter'}`,
    styles: { default: { document: { run: { font: L.word, size: half(L.size) } } } },
    numbering: { config: [{ reference: 'dots', levels: [{ level: 0, format: D.LevelFormat.BULLET, text: '•', alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 220 } } } }] }] },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: marg - 80, bottom: marg - 80, left: marg, right: marg } } }, children: out }],
  });
  return D.Packer.toBlob(doc);
}

function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const fileName = (kind, c, ext) => `${(S(c.name).trim() || 'My').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-')}-${kind === 'resume' ? 'Resume' : 'Cover-Letter'}.${ext}`;
async function download(kind, content, type) {
  const c = normalize(kind, content);
  if (type === 'pdf') {
    await lib('pdf');
    const blob = await window.pdfMake.createPdf(pdfDef(kind, c)).getBlob();
    save(blob, fileName(kind, c, 'pdf'));
  } else save(await wordFile(kind, c), fileName(kind, c, 'docx'));
}

JG.paper = { blank, normalize, html, download, pdfDef, SECTIONS, KINDS, today };
})();
