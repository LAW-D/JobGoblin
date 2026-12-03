// Reading files students attach or upload.
// Word (.docx) and text files are read right here in the browser. PDFs and photos are read by JobGoblin's server.
(() => {
const JG = window.JG;
const MAX = 3e6; // 3 MB, so uploads stay under the server's limit
const ext = (n) => (String(n).split('.').pop() || '').toLowerCase();
const friendly = (r) => r.data && r.data.error ? r.data.error : 'JobGoblin couldn\'t read that file. Try again.';

// Opens the file picker. Resolves to the chosen files (an empty list if the picker is closed).
function pick(accept, multiple) {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.hidden = true;
    i.addEventListener('change', () => { res([...i.files]); i.remove(); });
    i.addEventListener('cancel', () => { res([]); i.remove(); });
    document.body.append(i); i.click();
  });
}

// A .docx is a zip file; the words live in word/document.xml.
async function docxText(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('That Word file looks damaged. Try saving it again or use a PDF.');
  const dec = new TextDecoder();
  let p = dv.getUint32(end + 16, true);
  for (let n = dv.getUint16(end + 10, true); n > 0; n--) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), noteLen = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
    if (dec.decode(buf.subarray(p + 46, p + 46 + nameLen)) === 'word/document.xml') {
      const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true);
      const data = buf.subarray(start, start + size);
      let xml;
      if (method === 0) xml = dec.decode(data);
      else if (method === 8 && window.DecompressionStream) xml = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      else throw new Error('This browser can\'t open that Word file. Try a PDF instead.');
      return wordXmlText(xml);
    }
    p += 46 + nameLen + extraLen + noteLen;
  }
  throw new Error('That doesn\'t look like a Word file. Save it as .docx or PDF and try again.');
}
function wordXmlText(xml) {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const skip = (n) => n.namespaceURI === MC && n.localName === 'Fallback'; // text boxes are stored twice; read them once
  const lines = [];
  for (const p of doc.getElementsByTagNameNS(W, 'p')) {
    let up = p.parentNode, hidden = false;
    for (; up; up = up.parentNode) if (up.nodeType === 1 && skip(up)) { hidden = true; break; }
    if (hidden) continue;
    let line = '';
    const walk = doc.createTreeWalker(p, NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => (n !== p && n.namespaceURI === W && n.localName === 'p') || skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.namespaceURI !== W) continue;
      if (n.localName === 't') line += n.textContent;
      else if (n.localName === 'tab') line += '\t';
      else if (n.localName === 'br' || n.localName === 'cr') line += '\n';
    }
    const style = p.getElementsByTagNameNS(W, 'pStyle')[0], listy = style && /list|bullet/i.test(style.getAttributeNS(W, 'val') || style.getAttribute('w:val') || '');
    if (line.trim() && (listy || p.getElementsByTagNameNS(W, 'numPr').length)) line = '- ' + line.trim();
    lines.push(line);
  }
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new Error('That Word file is empty.');
  return text.slice(0, 30000);
}

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// Photos are shrunk to a sensible size before uploading.
async function photo(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('JobGoblin can\'t open that picture. Try a JPG or PNG.'); }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  return { type: 'image/jpeg', data: b64(new Uint8Array(await blob.arrayBuffer())) };
}
async function pdf(file) {
  if (file.size > MAX) throw new Error('That PDF is over 3 MB. Try a smaller one.');
  return { type: 'application/pdf', data: b64(new Uint8Array(await file.arrayBuffer())) };
}
const kindOf = (f) => {
  const e = ext(f.name), t = f.type || '';
  if (e === 'docx') return 'docx';
  if (e === 'doc') return 'olddoc';
  if (e === 'pdf' || t === 'application/pdf') return 'pdf';
  if (t.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'heic', 'gif'].includes(e)) return 'photo';
  if (['txt', 'md', 'rtf'].includes(e) || t.startsWith('text/')) return 'text';
  return 'other';
};
const UNSUPPORTED = 'JobGoblin can read PDFs, Word files (.docx), text files and photos.';

// For chat attachments: returns the file's text.
async function text(file) {
  const k = kindOf(file);
  if (k === 'docx') return docxText(file);
  if (k === 'text') { const t = (await file.text()).trim(); if (!t) throw new Error('That file is empty.'); return t.slice(0, 30000); }
  if (k === 'olddoc') throw new Error('Old .doc files can\'t be read. Save it as .docx or PDF.');
  if (k !== 'pdf' && k !== 'photo') throw new Error(UNSUPPORTED);
  const body = k === 'pdf' ? await pdf(file) : await photo(file);
  const r = await JG.api('/api/extract', { ...body, name: file.name });
  if (!r.ok) throw new Error(friendly(r));
  return r.data.text;
}

// For the resume builder: turns an uploaded resume into an editable one. Returns the resume content.
async function importResume(file) {
  const k = kindOf(file);
  let body;
  if (k === 'docx') body = { text: await docxText(file) };
  else if (k === 'text') body = { text: (await file.text()).slice(0, 30000) };
  else if (k === 'pdf') body = { file: await pdf(file) };
  else if (k === 'photo') body = { file: await photo(file) };
  else if (k === 'olddoc') throw new Error('Old .doc files can\'t be read. Save it as .docx or PDF.');
  else throw new Error(UNSUPPORTED);
  const r = await JG.api('/api/doc', { mode: 'import', ...body });
  if (!r.ok) throw Object.assign(new Error(friendly(r)), { status: r.status, data: r.data });
  return r.data.content;
}

JG.files = { pick, text, importResume, docxText, RESUME_TYPES: '.pdf,.docx,.txt,image/*' };
})();
