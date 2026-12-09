"use client";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { useApp } from "./AppContext";

const OUT = 256;
const VIEW = 248;
const MAX_ZOOM = 4;

type Pic = { url: string; w: number; h: number };
type View = { zoom: number; x: number; y: number };

const cover = (p: Pic) => VIEW / Math.min(p.w, p.h);
function clamp(p: Pic, v: View): View {
  const s = cover(p) * v.zoom, w = p.w * s, h = p.h * s;
  const mx = Math.max(0, (w - VIEW) / 2), my = Math.max(0, (h - VIEW) / 2);
  return { zoom: v.zoom, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}

async function readPicture(file: File): Promise<Pic> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error("decode"); }
  if (!img.naturalWidth || !img.naturalHeight) { URL.revokeObjectURL(url); throw new Error("decode"); }
  return { url, w: img.naturalWidth, h: img.naturalHeight };
}

async function render(p: Pic, v: View): Promise<string> {
  const img = new Image();
  img.src = p.url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = OUT;
  const g = c.getContext("2d");
  if (!g) throw new Error("canvas");
  const k = OUT / VIEW, s = cover(p) * v.zoom * k;
  g.imageSmoothingQuality = "high";
  g.fillStyle = "#fff";
  g.fillRect(0, 0, OUT, OUT);
  g.drawImage(img, OUT / 2 + v.x * k - (p.w * s) / 2, OUT / 2 + v.y * k - (p.h * s) / 2, p.w * s, p.h * s);
  const webp = c.toDataURL("image/webp", 0.86);
  return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.88);
}

export function AvatarDialog({ onClose }: { onClose: () => void }) {
  const { profile, saveProfile, toast, me } = useApp();
  const current = profile?.avatar || null;
  const [pic, setPic] = useState<Pic | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; v: View } | null>(null);

  useEffect(() => () => { if (pic) URL.revokeObjectURL(pic.url); }, [pic]);

  const choose = async (f: File | undefined) => {
    setErr("");
    if (!f) return;
    if (!/^image\//.test(f.type)) return setErr("Pick a photo (JPG, PNG or WebP).");
    if (f.size > 20 * 1024 * 1024) return setErr("That photo is over 20 MB. Pick a smaller one.");
    try { const p = await readPicture(f); setPic(p); setView({ zoom: 1, x: 0, y: 0 }); }
    catch { setErr("That photo can't be opened here. Try a JPG or PNG."); }
  };
  const zoomTo = (z: number) => pic && setView((v) => clamp(pic, { ...v, zoom: Math.min(MAX_ZOOM, Math.max(1, z)) }));
  const nudge = (dx: number, dy: number) => pic && setView((v) => clamp(pic, { ...v, x: v.x + dx, y: v.y + dy }));

  const save = async () => {
    if (!pic) return;
    setBusy(true);
    try {
      const data = await render(pic, view);
      if (await saveProfile({ avatar: data })) { toast("Profile picture saved."); onClose(); }
    } catch { setErr("Couldn't save that photo. Try another one."); }
    setBusy(false);
  };
  const remove = async () => {
    const was = current;
    setBusy(true);
    if (await saveProfile({ avatar: null })) {
      onClose();
      toast("Photo removed. Your initials are back.", { action: "Undo", onAction: () => { if (was) saveProfile({ avatar: was }); } });
    }
    setBusy(false);
  };

  const s = pic ? cover(pic) * view.zoom : 1;
  return (
    <Modal onClose={onClose} labelledBy="av-title" className="dlg avdlg">
      <div className="in">
      <h2 id="av-title">Profile picture</h2>
      <p className="sub">Only you can see it. It shows on your profile and in the menu.</p>
      {pic ? (
        <>
          <div className="av-crop" tabIndex={0} role="group" aria-label="Photo position. Drag, or use the arrow keys to move it, and plus or minus to zoom."
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, v: view }; }}
            onPointerMove={(e) => { const d = drag.current; if (d && d.id === e.pointerId) setView(clamp(pic, { ...d.v, x: d.v.x + e.clientX - d.x, y: d.v.y + e.clientY - d.y })); }}
            onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
            onWheel={(e) => zoomTo(view.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 24 : 6;
              const keys: Record<string, () => void> = { ArrowLeft: () => nudge(-step, 0), ArrowRight: () => nudge(step, 0), ArrowUp: () => nudge(0, -step), ArrowDown: () => nudge(0, step), "+": () => zoomTo(view.zoom * 1.1), "=": () => zoomTo(view.zoom * 1.1), "-": () => zoomTo(view.zoom / 1.1) };
              if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
            }}>
            <img src={pic.url} alt="" draggable={false} style={{ width: pic.w * s, height: pic.h * s, transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))` }} />
            <span className="av-ring" aria-hidden="true" />
          </div>
          <div className="av-zoom">
            <button type="button" className="iconbtn" onClick={() => zoomTo(view.zoom / 1.2)} aria-label="Zoom out" disabled={view.zoom <= 1}><Icon name="minus" size={18} /></button>
            <input type="range" className="range" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="Zoom" style={{ ["--fill" as string]: `${((view.zoom - 1) / (MAX_ZOOM - 1)) * 100}%` }} />
            <button type="button" className="iconbtn" onClick={() => zoomTo(view.zoom * 1.2)} aria-label="Zoom in" disabled={view.zoom >= MAX_ZOOM}><Icon name="plus" size={18} /></button>
          </div>
        </>
      ) : (
        <div className="av-now">
          <Avatar src={current} name={me.name} email={me.email} className="av-big" />
          {current && <p className="av-note">Removing it brings back your initials.</p>}
        </div>
      )}
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif" hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      {err && <p className="errline" role="alert">{err}</p>}
      <div className="acts">
        {pic ? <button type="button" className="btn" onClick={() => file.current?.click()} disabled={busy}>Pick another</button>
          : current ? <button type="button" className="btn danger" onClick={remove} disabled={busy}><Icon name="trash" />Remove photo</button> : <span />}
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        {pic ? <button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          : <button type="button" className="btn primary" onClick={() => file.current?.click()} autoFocus><Icon name="upload" />{current ? "Change photo" : "Choose a photo"}</button>}
      </div>
      </div>
    </Modal>
  );
}
