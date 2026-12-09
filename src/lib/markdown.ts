import { noEmDash } from "./format";

export type Inline = { bold: boolean; text: string };
type Block = { type: "p"; parts: Inline[] } | { type: "ul"; items: Inline[][] };

function inline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ bold: false, text: s.slice(last, m.index) });
    out.push({ bold: true, text: m[1] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ bold: false, text: s.slice(last) });
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  let list: Inline[][] | null = null;
  for (const raw of noEmDash(String(src)).split("\n")) {
    const l = raw.trim();
    const b = l.match(/^[-*•]\s+(.*)/) || l.match(/^\d+[.)]\s+(.*)/);
    if (b) { if (!list) { list = []; blocks.push({ type: "ul", items: list }); } list.push(inline(b[1])); continue; }
    list = null;
    if (l) blocks.push({ type: "p", parts: inline(l.replace(/^#+\s*/, "")) });
  }
  return blocks;
}
