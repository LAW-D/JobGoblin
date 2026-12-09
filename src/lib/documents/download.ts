"use client";
import type { IParagraphOptions, Paragraph } from "docx";
import type { Letter, Resume } from "./shape";
import { normalize } from "./shape";
import { buildModel, fileName, look, pdfDefinition } from "./model";

type PdfMake = typeof import("pdfmake/build/pdfmake");
let pdfReady: Promise<PdfMake> | null = null;
function loadPdf() {
  return (pdfReady ||= (async () => {
    const mod = await import("pdfmake/build/pdfmake") as PdfMake & { default?: PdfMake };
    const pdfMake = mod.default || mod;
    (globalThis as typeof globalThis & { pdfMake?: PdfMake }).pdfMake = pdfMake;
    await Promise.all([import("pdfmake/build/standard-fonts/Times"), import("pdfmake/build/standard-fonts/Helvetica")]);
    return pdfMake;
  })().catch((e) => { pdfReady = null; throw e; }));
}

async function wordFile(kind: "resume" | "cover_letter", c: Resume | Letter): Promise<Blob> {
  const D = await import("docx");
  const m = buildModel(kind, c), L = look(c.template);
  const tw = (pt: number) => Math.round(pt * 20), half = (pt: number) => Math.round(pt * 2), color = L.accent.slice(1);
  const marg = tw(L.margin), width = 12240 - 2 * marg, al = L.center ? D.AlignmentType.CENTER : D.AlignmentType.LEFT;
  const run = (text: string, o: Record<string, unknown> = {}) => new D.TextRun({ text: text || "", ...o });
  const P = (o: IParagraphOptions) => new D.Paragraph(o);
  const out: Paragraph[] = [
    P({ alignment: al, children: [run(m.name, { bold: true, size: half(c.template === "modern" ? 24 : c.template === "compact" ? 20 : 22), color })] }),
    ...(m.headline ? [P({ alignment: al, spacing: { before: 40 }, children: [run(m.headline, { color: "333333" })] })] : []),
    P({ alignment: al, spacing: { before: 60, after: 120 }, children: [run(m.contact.join("   |   "), { size: half(L.size - 1), color: "333333" })] }),
  ];
  const twoSides = (left: string, right: string, o: Record<string, unknown> = {}) => P({ tabStops: [{ type: D.TabStopType.RIGHT, position: width }], children: [run(left, o), new D.TextRun({ children: [new D.Tab(), right || ""], size: half(L.size - 1), color: "333333", italics: !!o.italics })] });
  const bullet = (t: string) => P({ numbering: { reference: "dots", level: 0 }, spacing: { after: 20 }, children: [run(t)] });
  if (kind === "cover_letter") {
    const lt = c as Letter, r = lt.recipient, to = [r.name, r.title, r.company, r.address].filter((x) => x.trim());
    out.push(P({ spacing: { before: 240 }, children: [run(lt.date)] }));
    if (to.length) out.push(P({ spacing: { before: 200 }, children: to.flatMap((x, i) => (i ? [new D.TextRun({ text: x, break: 1 })] : [run(x)])) }));
    out.push(P({ spacing: { before: 240, after: 160 }, children: [run(lt.greeting)] }));
    for (const p of lt.paragraphs) out.push(P({ spacing: { after: 160 }, children: [run(p)] }));
    out.push(P({ spacing: { before: 80 }, children: [run(lt.closing)] }), P({ spacing: { before: 480 }, children: [run(m.name)] }));
  } else {
    for (const s of m.sections) {
      out.push(P({ spacing: { before: 220, after: 80 }, border: c.template === "compact" ? undefined : { bottom: { style: D.BorderStyle.SINGLE, size: c.template === "modern" ? 12 : 6, color, space: 1 } },
        children: [run(s.title.toUpperCase(), { bold: true, color: c.template === "compact" ? "555555" : color, characterSpacing: 16 })] }));
      if (s.items) for (const it of s.items) {
        out.push(twoSides(it.a, it.ar, { bold: true }));
        if (it.b || it.br) out.push(twoSides(it.b, it.br, { italics: true }));
        it.bullets.forEach((b) => out.push(bullet(b)));
        out.push(P({ spacing: { after: 60 }, children: [] }));
      } else if (s.list) s.list.forEach((b) => out.push(bullet(b)));
      else out.push(P({ children: [run(s.text || "")] }));
    }
  }
  const doc = new D.Document({
    creator: "JobGoblin", title: `${m.name || "Untitled"} ${kind === "resume" ? "resume" : "cover letter"}`,
    styles: { default: { document: { run: { font: L.word, size: half(L.size) } } } },
    numbering: { config: [{ reference: "dots", levels: [{ level: 0, format: D.LevelFormat.BULLET, text: "•", alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 220 } } } }] }] },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: marg - 80, bottom: marg - 80, left: marg, right: marg } } }, children: out }],
  });
  return D.Packer.toBlob(doc);
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export async function downloadDocument(kind: "resume" | "cover_letter", content: unknown, type: "pdf" | "docx") {
  const c = normalize(kind, content);
  try {
    if (type === "pdf") {
      const pdfMake = await loadPdf();
      const blob: Blob = await pdfMake.createPdf(pdfDefinition(kind, c)).getBlob();
      saveBlob(blob, fileName(kind, c, "pdf"));
    } else saveBlob(await wordFile(kind, c), fileName(kind, c, "docx"));
  } catch (e) {
    console.warn(e);
    throw new Error("Couldn't make that file. Check your connection and try again.");
  }
}
