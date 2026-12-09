import { parseMarkdown, type Inline } from "@/lib/markdown";

const parts = (list: Inline[]) => list.map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : <span key={i}>{p.text}</span>));

export function Markdown({ text }: { text: string }) {
  return (
    <>
      {parseMarkdown(text).map((b, i) =>
        b.type === "p" ? <p key={i}>{parts(b.parts)}</p> : <ul key={i}>{b.items.map((it, j) => <li key={j}>{parts(it)}</li>)}</ul>,
      )}
    </>
  );
}
