"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mark } from "@/components/brand/Logo";
import { Gobby } from "@/components/brand/Gobby";
import { Icon } from "@/components/ui/Icon";
import { Markdown } from "@/components/ui/Markdown";
import { packMessage, replaceText, unpackMessage } from "@/lib/chat/attachments";
import { chatMessages, truncateAfter } from "@/lib/chat/db";
import { plainText } from "@/lib/chat/text";
import { isUuid } from "@/lib/format";
import { useGreeting, useLocalStorage } from "@/lib/hooks";
import type { ChatMessage } from "@/lib/types";
import { useApp } from "../AppContext";
import { createDocument, pendingAsk } from "../docs";
import { ATTACH_TYPES, fileText, pickFiles } from "../files";
import { AiErrorMessage } from "../plans";
import { startTurn, type LiveTurn } from "./stream";

const TIERS = [
  { id: "auto", name: "Auto", level: "Picks for you", bars: 0, desc: "Tin for quick questions, Iron for real work. Never spends Gold." },
  { id: "tin", name: "Tin", level: "Low", bars: 1, desc: "Fast answers for quick questions" },
  { id: "iron", name: "Iron", level: "Medium", bars: 2, desc: "Balanced speed and depth for everyday job help" },
  { id: "gold", name: "Gold", level: "High", bars: 3, desc: "Deepest thinking for resumes and big decisions" },
] as const;
type TierId = (typeof TIERS)[number]["id"];
const tierName = (id?: string | null) => TIERS.find((x) => x.id === id)?.name;
const CHIPS = ["Polish my resume", "Practice an interview", "Write a cover letter", "What should I wear to an interview?"];
interface Att { name: string; state: "reading" | "ready" | "error"; text?: string; err?: string }
const START_KEY = "jg-start";
const noop = () => () => {};
export function queueChat(text: string) { try { sessionStorage.setItem(START_KEY, text); } catch {} }

export function ChatView({ initialId, onHistory }: { initialId: string | null; onHistory: () => void }) {
  const app = useApp();
  const { sb, live, firstName, toast, setChats, loadChats, me, ask } = app;
  const router = useRouter();
  const [convId, setConvId] = useState<string | null>(isUuid(initialId) ? initialId : null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [turn, setTurn] = useState<LiveTurn | null>(null);
  const [, force] = useState(0);
  const [waiting, setWaiting] = useState<"none" | "waiting" | "failed">("none");
  const [loading, setLoading] = useState(!!convId);
  const [editing, setEditing] = useState<number | null>(null);
  const [tier, setTier] = useLocalStorage<TierId>("jg-tier", "auto", TIERS.map((t) => t.id));
  const storedDraft = useSyncExternalStore(noop, () => { try { return localStorage.getItem(`jg-draft:${isUuid(initialId) ? initialId : "new"}`) || ""; } catch { return ""; } }, () => "");
  const [typed, setInput] = useState<string | null>(null);
  const input = typed ?? storedDraft;
  const [atts, setAtts] = useState<Att[]>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const draftKey = `jg-draft:${convId || "new"}`;

  const hello = useGreeting();

  const watch = useCallback((T: LiveTurn) => {
    setTurn(T);
    const f = () => force((n) => n + 1);
    T.listeners.add(f);
    return () => { T.listeners.delete(f); };
  }, []);
  useEffect(() => {
    if (!turn) return;
    const f = () => force((n) => n + 1);
    turn.listeners.add(f);
    return () => { turn.listeners.delete(f); };
  }, [turn]);

  const refresh = useCallback(async (id: string) => {
    const list = await chatMessages(sb, id);
    if (list) setMessages(list);
    return list;
  }, [sb]);

  const needsOpening = useEffectEvent(() => loading);
  const showChat = useEffectEvent((id: string, data: ChatMessage[] | null) => {
    setLoading(false);
    if (!data) { toast("Couldn't open that chat."); return; }
    let list = data;
    const T = live.get(id) as LiveTurn | undefined;
    if (T && !T.consumed) {
      if (!T.regen && list.length && list[list.length - 1].role === "user" && list[list.length - 1].content === T.q) list = list.slice(0, -1);
      setMessages(list); watch(T);
      if (T.done) finishTurn(T);
    } else {
      setMessages(list);
      const last = list[list.length - 1];
      if (last && last.role === "user" && Date.now() - Date.parse(last.created_at || "") < 3 * 60e3) pollReply(id, last.id!);
    }
  });
  useEffect(() => {
    if (!convId || !needsOpening()) return;
    let gone = false;
    chatMessages(sb, convId).then((data) => { if (!gone) showChat(convId, data); });
    return () => { gone = true; };
  }, [convId, sb]);

  async function pollReply(id: string, afterId: number) {
    setWaiting("waiting");
    for (let i = 0; i < 48; i++) {
      await new Promise((z) => setTimeout(z, 2500));
      if (location.pathname !== `/app/chat/${id}`) return;
      const { data } = await sb.from("messages").select("id").eq("conversation_id", id).eq("role", "assistant").gt("id", afterId).limit(1);
      if (data?.length) { await refresh(id); setWaiting("none"); return; }
    }
    setWaiting("failed");
  }

  const finishTurn = useCallback((T: LiveTurn) => {
    if (T.consumed) return;
    if (T.error) return;
    T.consumed = true;
    setMessages((m) => [
      ...m,
      ...(T.regen ? [] : [{ role: "user" as const, content: T.q }]),
      ...(T.acc ? [{ role: "assistant" as const, content: T.acc, tier: T.used, stopped: T.stopped }] : []),
    ]);
    setTurn(null);
    if (T.conv) { const id = T.conv; refresh(id); if (T.stopped) setTimeout(() => { if (location.pathname === `/app/chat/${id}`) refresh(id); }, 1500); }
  }, [refresh]);
  useEffect(() => { if (turn?.done && !turn.error) finishTurn(turn); }, [turn, turn?.done, finishTurn]);

  const near = useRef(true);
  const [away, setAway] = useState(false);
  useLayoutEffect(() => { const s = scroll.current; if (s && near.current) s.scrollTop = s.scrollHeight; });
  const onScroll = () => {
    const s = scroll.current; if (!s) return;
    near.current = s.scrollHeight - s.scrollTop - s.clientHeight < 120;
    if (away === near.current) setAway(!near.current);
  };
  const toBottom = () => { const s = scroll.current; if (!s) return; near.current = true; setAway(false); s.scrollTo({ top: s.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };

  const busy = !!turn && !turn.done;
  const ready = atts.filter((a) => a.state === "ready");
  const canSend = !busy && !atts.some((a) => a.state === "reading") && !!(input.trim() || ready.length);

  function begin(id: string | null, q: string, regenerate = false, made = false) {
    if (turn?.error) setTurn(null);
    near.current = true;
    const T = startTurn(live, {
      conv: id, q, tier, regenerate,
      onDone: async (done) => {
        if (done.error && made && !done.acc.trim()) {
          await sb.from("conversations").delete().eq("id", id!);
          setChats((c) => c.filter((x) => x.id !== id));
          if (location.pathname === `/app/chat/${id}`) { window.history.replaceState(null, "", "/app/chat"); setConvId(null); }
        } else { loadChats(); setTimeout(loadChats, 6000); }
      },
    });
    watch(T);
  }

  async function submit(text = input) {
    const t = text.trim();
    if (busy || atts.some((a) => a.state === "reading") || !(t || ready.length)) return;
    const q = packMessage(t, ready.map((a) => ({ name: a.name, text: a.text! })));
    try { localStorage.removeItem(draftKey); } catch {}
    setInput(""); setAtts([]);
    if (area.current) area.current.style.height = "auto";
    let id = convId, made = false;
    if (!id) {
      const { data, error } = await sb.from("conversations").insert({ title: (t || ready[0].name).replace(/\s+/g, " ").slice(0, 60) }).select("id,title").single();
      if (!error && data) { id = data.id; made = true; setChats((c) => [{ id: data.id, title: data.title }, ...c]); setConvId(id); window.history.replaceState(null, "", `/app/chat/${id}`); }
    }
    begin(id, q, false, made);
  }

  const idx = (id: number) => messages.findIndex((m) => m.id === id);

  async function resend(id: number, text: string) {
    const i = idx(id), m = messages[i];
    if (!convId || !m || busy) return;
    const content = replaceText(m.content, text);
    setEditing(null);
    if (!text.trim() && !unpackMessage(m.content).files.length) return;
    if (content === m.content && i === messages.length - 1) { begin(convId, content, true); return; }
    let up = await sb.from("messages").update({ content, edited_at: new Date().toISOString() }).eq("id", id);
    if (up.error) up = await sb.from("messages").update({ content }).eq("id", id);
    if (up.error || !(await truncateAfter(sb, convId, id))) return toast("Couldn't edit that message. Try again.");
    setMessages((list) => [...list.slice(0, i), { ...m, content }]);
    begin(convId, content, true);
  }

  async function regenerate(id: number) {
    const i = idx(id);
    if (!convId || i < 1 || busy) return;
    let q = i - 1;
    while (q >= 0 && messages[q].role !== "user") q--;
    const qm = messages[q];
    if (!qm?.id) return;
    if (!(await truncateAfter(sb, convId, qm.id))) return toast("Couldn't do that. Try again.");
    setMessages((list) => list.slice(0, q + 1));
    begin(convId, qm.content, true);
  }

  async function branch(id: number) {
    if (!convId) return;
    const { data, error } = await sb.rpc("branch_conversation", { src: convId, upto: id });
    if (error || typeof data !== "string") return toast("Couldn't branch this chat. Try again.");
    await loadChats();
    toast("Opened a copy of this chat up to that message.");
    router.push(`/app/chat/${data}`);
  }

  async function remove(id: number) {
    const i = idx(id), m = messages[i];
    if (!m) return;
    const pair = m.role === "user" && messages[i + 1]?.role === "assistant" ? messages[i + 1] : null;
    const ok = await ask({
      title: pair ? "Delete this message and Gobby's answer?" : m.role === "user" ? "Delete this message?" : "Delete this answer?",
      body: "Gobby will forget it in this chat. This can't be undone.", confirm: "Delete", danger: true,
    });
    if (!ok) return;
    const ids = [id, ...(pair?.id ? [pair.id] : [])];
    const { error } = await sb.from("messages").delete().in("id", ids);
    if (error) return toast("Couldn't delete that. Try again.");
    setMessages((list) => list.filter((x) => !x.id || !ids.includes(x.id)));
  }

  async function copy(text: string, md: boolean) {
    try { await navigator.clipboard.writeText(md ? text : plainText(text)); toast(md ? "Copied as Markdown." : "Copied."); }
    catch { toast("Couldn't copy. Select the text and copy it instead."); }
  }

  const takeQueued = useEffectEvent(() => {
    if (convId) return;
    let q: string | null = null;
    try { q = sessionStorage.getItem(START_KEY); sessionStorage.removeItem(START_KEY); } catch { q = null; }
    if (q) submit(q);
  });
  useEffect(() => { takeQueued(); }, []);

  async function addFiles(list: FileList | File[]) {
    for (const f of Array.from(list)) {
      if (atts.length >= 3) { toast("You can attach up to 3 files to one message."); break; }
      const a: Att = { name: f.name || "file", state: "reading" };
      setAtts((x) => [...x, a]);
      try { const text = await fileText(f, app.api); setAtts((x) => x.map((y) => (y === a ? { ...a, state: "ready", text } : y))); }
      catch (e) { setAtts((x) => x.map((y) => (y === a ? { ...a, state: "error", err: (e as Error).message || "Couldn't read it" } : y))); }
    }
    area.current?.focus();
  }
  async function chip(c: string) {
    if (c === "Polish my resume") {
      const { count } = await sb.from("documents").select("id", { count: "exact", head: true }).eq("kind", "resume");
      const id = await createDocument(sb, me, "resume", { title: count ? "New resume" : "My resume", note: "Started a new resume" });
      if (id) { pendingAsk.set(id, "Help me build my resume step by step. Ask me one question at a time."); router.push(`/app/docs/${id}`); }
      else toast("Couldn't create that. Try again.");
      return;
    }
    if (c === "Write a cover letter") return router.push("/app/profile?letter=1");
    submit(c);
  }

  const started = !!convId || messages.length > 0 || !!turn;
  const pick = TIERS.find((x) => x.id === tier)!;
  const lastUser = [...messages].reverse().find((m) => m.role === "user" && m.id);
  const composer = (
    <Composer input={input} setInput={(v) => { setInput(v); try { if (v) localStorage.setItem(draftKey, v); else localStorage.removeItem(draftKey); } catch {} }}
      atts={atts} removeAtt={(i) => setAtts((x) => x.filter((_, j) => j !== i))} addFiles={addFiles} canSend={canSend} submit={() => submit()} area={area}
      busy={busy} stop={() => turn?.stop()} editLast={lastUser && !busy ? () => setEditing(lastUser.id!) : undefined} />
  );
  const fine = <p className="fine">Gobby is AI and can make mistakes, so double-check anything important.</p>;
  const tools = !busy && !!convId;
  const liveName = turn ? (turn.used ? `${tierName(turn.used)}${turn.tier === "auto" ? " (Auto)" : ""}` : tierName(turn.tier)) : "";

  return (
    <section className="chatview" aria-label="Chat with Gobby">
      <header className="chathead">
        <button className="iconbtn hist-btn" onClick={onHistory} aria-label="Your chats"><Icon name="clock" size={22} /></button>
        <TierPicker tier={tier} setTier={(t) => setTier(t as TierId)} />
      </header>
      <div className="scrollarea" ref={scroll} onScroll={onScroll}>
        {!started ? (
          <section className="home">
            <Gobby size={92} interactive name={firstName || ""} />
            <h1>{hello}{firstName ? `, ${firstName}` : ""}.<br />How can I <em>help</em> with your job hunt?</h1>
            <div className="composer">{composer}
              <div className="chips">{CHIPS.map((c) => <button key={c} type="button" className="chip" onClick={() => chip(c)}>{c}</button>)}</div>
              {fine}
            </div>
          </section>
        ) : (
          <section className="chat" aria-live="polite" aria-busy={busy}>
            <h1 className="vh">Chat with Gobby</h1>
            {loading && <p className="pending">Loading this chat…</p>}
            {messages.map((m, i) => (
              <Message key={m.id ?? `m${i}`} m={m}
                editing={editing === m.id && !!m.id} onEditDone={(t) => (t === null ? setEditing(null) : resend(m.id!, t))}
                tools={tools && !!m.id ? {
                  edit: m.role === "user" ? () => setEditing(m.id!) : undefined,
                  regenerate: m.role === "assistant" ? () => regenerate(m.id!) : undefined,
                  branch: () => branch(m.id!), remove: () => remove(m.id!), copy: (md) => copy(m.role === "user" ? unpackMessage(m.content).text : m.content, md),
                } : undefined} />
            ))}
            {turn && !turn.consumed && (
              <>
                {!turn.regen && <Message m={{ role: "user", content: turn.q }} />}
                <div className="msg bot"><Gobby size={30} busy={!turn.done} className="mini" /><div className="body"><div className="who">Gobby{liveName && ` · ${liveName}`}</div>
                  <div className="txt">{turn.error ? <AiErrorMessage data={turn.error.data} status={turn.error.status} /> : turn.acc.trim() && !turn.acc.startsWith("\u0000") ? <Markdown text={turn.acc} /> : <span className="thinking" aria-label="Gobby is writing"><span className="dot" /><span className="dot" /><span className="dot" /></span>}</div>
                </div></div>
              </>
            )}
            {waiting !== "none" && <div className="msg bot"><Mark size={30} className="mini" /><div className="body"><div className="who">Gobby</div><p className="pending">{waiting === "waiting" ? "Still writing this answer. It will show up here in a moment." : "This answer didn't finish. Try asking again."}</p></div></div>}
          </section>
        )}
      </div>
      {started && (
        <div className="dock">
          {away && <button type="button" className="to-latest" onClick={toBottom}><Icon name="downc" size={18} /><span>{busy ? "Gobby is writing" : "Latest"}</span></button>}
          <div className="composer">{composer}{fine}</div>
        </div>
      )}
      <span className="vh" aria-live="polite">{pick.name} selected</span>
    </section>
  );
}

interface Tools { edit?: () => void; regenerate?: () => void; branch: () => void; remove: () => void; copy: (md: boolean) => void }

function Message({ m, tools, editing, onEditDone }: { m: ChatMessage; tools?: Tools; editing?: boolean; onEditDone?: (text: string | null) => void }) {
  if (m.role === "user") {
    const { text, files } = unpackMessage(m.content);
    return (
      <div className={`msg user${editing ? " editing" : ""}`}><div className="stack">
        {files.length > 0 && <div className="atts">{files.map((f, i) => <span className="att" key={i}><Icon name="file" /><span>{f}</span></span>)}</div>}
        {editing ? <EditBox text={text} onDone={onEditDone!} /> : text && <div className="bub">{text}</div>}
        {tools && !editing && <MsgTools role="user" tools={tools} />}
      </div></div>
    );
  }
  return (
    <div className="msg bot"><Mark size={30} className="mini" /><div className="body">
      <div className="who">Gobby{m.tier && tierName(m.tier) ? ` · ${tierName(m.tier)}` : ""}{m.stopped && <span className="stopped">Stopped</span>}</div>
      <div className="txt"><Markdown text={m.content} /></div>
      {tools && <MsgTools role="assistant" tools={tools} />}
    </div></div>
  );
}

function EditBox({ text, onDone }: { text: string; onDone: (t: string | null) => void }) {
  const [v, setV] = useState(text);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ref.current; if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }, []);
  return (
    <form className="editbox" onSubmit={(e) => { e.preventDefault(); onDone(v); }}>
      <label className="vh" htmlFor="edit-msg">Edit your message</label>
      <textarea id="edit-msg" ref={ref} value={v} rows={2} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onDone(null); } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onDone(v); } }} />
      <div className="editbox-row">
        <span className="editbox-hint">Gobby answers again from here. Later messages are removed.</span>
        <button type="button" className="btn sm" onClick={() => onDone(null)}>Cancel</button>
        <button className="btn sm primary" disabled={!v.trim()}>Send</button>
      </div>
    </form>
  );
}

function MsgTools({ role, tools }: { role: "user" | "assistant"; tools: Tools }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>(".mt-menu [role=menuitem]")?.focus();
    const out = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  const menuKeys = (e: React.KeyboardEvent) => {
    const it = [...(wrap.current?.querySelectorAll<HTMLElement>(".mt-menu [role=menuitem]") || [])], i = it.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); it[(i + (e.key === "ArrowDown" ? 1 : -1) + it.length) % it.length]?.focus(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); wrap.current?.querySelector<HTMLElement>(".mt-more")?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
  const act = (f: () => void) => () => { setOpen(false); f(); };
  return (
    <div className={`msg-tools ${role}${open ? " show" : ""}`} ref={wrap}>
      {tools.edit && <button type="button" className="mt-btn" onClick={tools.edit} title="Edit and resend"><Icon name="edit" size={16} /><span className="vh">Edit and resend</span></button>}
      <button type="button" className="mt-btn" onClick={() => tools.copy(false)} title="Copy"><Icon name="copy" size={16} /><span className="vh">Copy</span></button>
      {tools.regenerate && <button type="button" className="mt-btn" onClick={tools.regenerate} title="Regenerate"><Icon name="refresh" size={16} /><span className="vh">Regenerate</span></button>}
      <span className="mt-wrap">
        <button type="button" className="mt-btn mt-more" aria-haspopup="menu" aria-expanded={open} onClick={(e) => { setUp(e.currentTarget.getBoundingClientRect().bottom > window.innerHeight - 200); setOpen(!open); }} title="More"><Icon name="dots" size={16} /><span className="vh">More</span></button>
        {open && (
          <div className={`mt-menu${up ? " up" : ""}`} role="menu" aria-label="Message options" onKeyDown={menuKeys}>
            {role === "assistant" && <button type="button" role="menuitem" onClick={act(() => tools.copy(true))}><Icon name="copy" size={16} />Copy as Markdown</button>}
            <button type="button" role="menuitem" onClick={act(tools.branch)}><Icon name="branch" size={16} />Branch from here</button>
            <button type="button" role="menuitem" className="danger" onClick={act(tools.remove)}><Icon name="trash" size={16} />Delete</button>
          </div>
        )}
      </span>
    </div>
  );
}

function Composer({ input, setInput, atts, removeAtt, addFiles, canSend, submit, area, busy, stop, editLast }: {
  input: string; setInput: (v: string) => void; atts: Att[]; removeAtt: (i: number) => void; addFiles: (f: FileList | File[]) => void;
  canSend: boolean; submit: () => void; area: React.RefObject<HTMLTextAreaElement | null>; busy: boolean; stop: () => void; editLast?: () => void;
}) {
  const [drop, setDrop] = useState(false);
  return (
    <form className={`box${drop ? " drop" : ""}`} autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (busy) stop(); else submit(); }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }} onDragLeave={() => setDrop(false)}
      onDrop={(e) => { e.preventDefault(); setDrop(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}
      onPaste={(e) => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); addFiles(fs); } }}>
      {atts.length > 0 && (
        <div className="atts">{atts.map((a, i) => (
          <span key={i} className={`att${a.state === "error" ? " err" : ""}`}><Icon name="file" /><span>{a.name}</span>
            {a.state === "reading" && <em>Reading…</em>}{a.state === "error" && <em>{a.err}</em>}
            <button type="button" onClick={() => removeAtt(i)} aria-label={`Remove ${a.name}`}>×</button></span>
        ))}</div>
      )}
      <label className="vh" htmlFor="chat-input">Message Gobby</label>
      <textarea id="chat-input" ref={area} rows={1} value={input} placeholder="Ask Gobby anything about jobs, resumes or interviews"
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) submit(); }
          else if (e.key === "Escape" && busy) { e.preventDefault(); stop(); }
          else if (e.key === "ArrowUp" && !input && editLast) { e.preventDefault(); editLast(); }
        }} />
      <div className="row">
        <button type="button" className="ghost" onClick={async () => { const fs = await pickFiles(ATTACH_TYPES, true); if (fs.length) addFiles(fs); }}><Icon name="attach" size={16} /><span>Attach</span><span className="vh"> a file</span></button>
        <div className="spacer" />
        {busy
          ? <button className="send stop" type="submit" title="Stop (Esc)"><span className="stop-sq" aria-hidden="true" /><span className="vh">Stop Gobby</span></button>
          : <button className="send" type="submit" aria-label="Send" disabled={!canSend}><Icon name="send" strokeWidth={2.5} /></button>}
      </div>
    </form>
  );
}

function TierPicker({ tier, setTier }: { tier: string; setTier: (t: string) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const cur = TIERS.find((x) => x.id === tier)!;
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
    const out = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); wrap.current?.querySelector<HTMLElement>(".pick")?.focus(); } };
    document.addEventListener("click", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const keys = (e: React.KeyboardEvent) => {
    const it = [...(wrap.current?.querySelectorAll<HTMLElement>(".opt") || [])], i = it.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); it[(i + (e.key === "ArrowDown" ? 1 : -1) + it.length) % it.length]?.focus(); }
  };
  return (
    <div className="picker" ref={wrap}>
      <button className="pick" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>Gobby <span className="tier">{cur.name}</span><Icon name="downc" strokeWidth={2.5} /></button>
      <div className={`dd${open ? " open" : ""}`} role="menu" aria-label="Intelligence" onKeyDown={keys}>
        <h4>Intelligence</h4>
        {TIERS.map((m) => (
          <button key={m.id} className="opt" role="menuitemradio" aria-checked={m.id === tier} onClick={() => { setTier(m.id); setOpen(false); }}>
            <span className="meter" aria-hidden="true">{m.bars ? [1, 2, 3].map((i) => <i key={i} className={i <= m.bars ? "f" : ""} />) : <Icon name="sparkle" size={20} className="auto-ico" />}</span>
            <span><b>{m.name} <span>· {m.level}</span></b><span>{m.desc}</span></span>
            <Icon name="check" className="check" strokeWidth={3} />
          </button>
        ))}
        <div className="note">Higher tiers think longer before answering.</div>
      </div>
    </div>
  );
}
