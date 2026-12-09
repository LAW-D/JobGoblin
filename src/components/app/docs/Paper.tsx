import { buildModel } from "@/lib/documents/model";
import type { Letter, Resume } from "@/lib/documents/shape";

export function Paper({ kind, content, flash = [] }: { kind: "resume" | "cover_letter"; content: Resume | Letter; flash?: string[] }) {
  const m = buildModel(kind, content), tpl = content.template;
  const name = m.name || <span className="ph">Your name</span>;
  const contact = m.contact.length
    ? (tpl === "compact" ? m.contact.flatMap((c, i) => (i ? [<br key={i} />, c] : [c])) : m.contact.join("  |  "))
    : <span className="ph">Email, phone and city</span>;
  const header = tpl === "compact"
    ? <div className="hd"><div><h1>{name}</h1>{m.headline && <div className="headline">{m.headline}</div>}</div><div className="contact">{contact}</div></div>
    : <div className="hd"><h1>{name}</h1>{m.headline && <div className="headline">{m.headline}</div>}<div className="contact">{contact}</div></div>;
  if (kind === "cover_letter") {
    const c = content as Letter, r = c.recipient, to = [r.name, r.title, r.company, r.address].filter((x) => x.trim());
    return (
      <div className={`paper ${tpl}`}>{header}
        <div className="letter">
          <p className="lh">{c.date}</p>
          {to.length > 0 && <div className="to">{to.map((x, i) => <div key={i}>{x}</div>)}</div>}
          <p>{c.greeting}</p>
          {c.paragraphs.length ? c.paragraphs.map((p, i) => <p key={i}>{p}</p>) : <p className="ph">Your letter will appear here. Ask Gobby for a first draft, or write it in the Edit tab.</p>}
          <p>{c.closing}</p><p className="sig">{m.name}</p>
        </div>
      </div>
    );
  }
  return (
    <div className={`paper ${tpl}`}>{header}
      {m.sections.length ? m.sections.map((s, i) => (
        <section key={s.key + i} data-sec={s.key} className={flash.includes(s.key) ? "flash" : undefined}>
          <h2>{s.title}</h2>
          {s.items ? s.items.map((it, k) => (
            <div className="it" key={k}>
              <div className="row"><b>{it.a}</b><span className="d">{it.ar}</span></div>
              {(it.b || it.br) && <div className="row sub2"><span>{it.b}</span><span className="d">{it.br}</span></div>}
              {it.bullets.length > 0 && <ul>{it.bullets.map((b, n) => <li key={n}>{b}</li>)}</ul>}
            </div>
          )) : s.list ? <ul>{s.list.map((b, n) => <li key={n}>{b}</li>)}</ul> : <p className="sk">{s.text}</p>}
        </section>
      )) : <p className="ph">Your sections show up here as you add them: experience, education, skills and more.</p>}
    </div>
  );
}
