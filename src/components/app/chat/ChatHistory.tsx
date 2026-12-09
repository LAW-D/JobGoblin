"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { searchChats } from "@/lib/chat/text";
import { useApp } from "../AppContext";
import { ChatView } from "./ChatView";

export function ChatScreen({ id }: { id: string | null }) {
  const { chats, setChats, sb, ask, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const path = usePathname(), router = useRouter();
  const current = path.startsWith("/app/chat/") ? path.split("/")[3] : null;
  const shown = useMemo(() => searchChats(chats, q), [chats, q]);

  const del = async (cid: string, title: string) => {
    if (!(await ask({ title: "Delete this chat?", body: `"${title}" will be deleted. This can't be undone.`, confirm: "Delete", danger: true }))) return;
    if ((await sb.from("conversations").delete().eq("id", cid)).error) return toast("Couldn't delete that chat. Try again.");
    setChats((c) => c.filter((x) => x.id !== cid));
    if (cid === current) router.push("/app/chat");
  };
  const rename = async (cid: string, title: string) => {
    setRenaming(null);
    const t = title.replace(/\s+/g, " ").trim().slice(0, 60);
    const before = chats.find((c) => c.id === cid);
    if (!t || !before || t === before.title) return;
    setChats((c) => c.map((x) => (x.id === cid ? { ...x, title: t } : x)));
    let r = await sb.from("conversations").update({ title: t, renamed: true }).eq("id", cid);
    if (r.error) r = await sb.from("conversations").update({ title: t }).eq("id", cid);
    if (r.error) { setChats((c) => c.map((x) => (x.id === cid ? before : x))); toast("Couldn't rename that chat. Try again."); }
  };

  return (
    <div className={`chatscreen${open ? " hist-open" : ""}`}>
      <aside className="history" aria-label="Your chats with Gobby" onClick={(e) => { if ((e.target as Element).closest("a")) setOpen(false); }}>
        <div className="hist-top"><h2>Chats</h2><button className="iconbtn hist-x" onClick={() => setOpen(false)} aria-label="Close chats"><Icon name="x" /></button></div>
        <Link className="btn primary newchat" href="/app/chat"><Icon name="plus" />New chat</Link>
        {chats.length > 3 && (
          <div className="hist-search">
            <Icon name="search" size={16} />
            <label className="vh" htmlFor="chat-search">Search your chats</label>
            <input id="chat-search" type="search" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && q) { e.preventDefault(); setQ(""); } }} />
            {q && <button type="button" className="hs-x" onClick={() => setQ("")} aria-label="Clear search"><Icon name="x" size={14} /></button>}
          </div>
        )}
        <nav className="recents" aria-label="Recent chats">
          {shown.length ? shown.map((c) => (
            <div className={`chatrow${c.id === current ? " on" : ""}`} key={c.id}>
              {renaming === c.id
                ? <RenameBox title={c.title} onDone={(t) => (t === null ? setRenaming(null) : rename(c.id, t))} />
                : <>
                    <Link className={`navbtn${c.id === current ? " on" : ""}`} href={`/app/chat/${c.id}`} title={c.summary || c.title} aria-current={c.id === current ? "page" : undefined}>{c.title}</Link>
                    <RowMenu title={c.title} onRename={() => setRenaming(c.id)} onDelete={() => del(c.id, c.title)} />
                  </>}
            </div>
          )) : <p className="empty">{q ? `No chats match "${q}".` : "Your chats with Gobby will show up here."}</p>}
        </nav>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />
      <ChatView key={id || "new"} initialId={id} onHistory={() => setOpen(true)} />
    </div>
  );
}

function RenameBox({ title, onDone }: { title: string; onDone: (t: string | null) => void }) {
  const [v, setV] = useState(title);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.select(); }, []);
  return (
    <form className="renamebox" onSubmit={(e) => { e.preventDefault(); onDone(v); }}>
      <label className="vh" htmlFor="rename-chat">Chat name</label>
      <input id="rename-chat" ref={ref} className="inp" value={v} maxLength={60} onChange={(e) => setV(e.target.value)}
        onBlur={() => onDone(v)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onDone(null); } }} />
    </form>
  );
}

function RowMenu({ title, onRename, onDelete }: { title: string; onRename: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const out = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  const keys = (e: React.KeyboardEvent) => {
    const it = [...(wrap.current?.querySelectorAll<HTMLElement>("[role=menuitem]") || [])], i = it.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); it[(i + (e.key === "ArrowDown" ? 1 : -1) + it.length) % it.length]?.focus(); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); wrap.current?.querySelector<HTMLElement>(".row-more")?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div className={`rowmenu${open ? " open" : ""}`} ref={wrap}>
      <button type="button" className="row-more" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="dots" size={16} /><span className="vh">Options for {title}</span></button>
      {open && (
        <div className="mt-menu" role="menu" aria-label={`Options for ${title}`} onKeyDown={keys}>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onRename(); }}><Icon name="edit" size={16} />Rename</button>
          <button type="button" role="menuitem" className="danger" onClick={() => { setOpen(false); onDelete(); }}><Icon name="trash" size={16} />Delete</button>
        </div>
      )}
    </div>
  );
}
