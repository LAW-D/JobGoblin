"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { find, label, loadPlaces, nearest, suggest, type Place } from "@/lib/geo";
import { PlaceMap } from "./PlaceMap";

export function usePlaces() {
  const [all, setAll] = useState<Place[]>([]);
  useEffect(() => { loadPlaces().then(setAll); }, []);
  return all;
}

export function CityField({ value, onChange, onSubmit, recent = [], autoFocus, map = true, id }: {
  value: string; onChange: (v: string) => void; onSubmit?: (v: string) => void; recent?: string[]; autoFocus?: boolean; map?: boolean; id?: string;
}) {
  const all = usePlaces();
  const [open, setOpen] = useState(false), [active, setActive] = useState(-1);
  const [locating, setLocating] = useState(false), [locErr, setLocErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const uid = useId(), listId = `${uid}-list`, inputId = id || `${uid}-in`;
  useEffect(() => { if (autoFocus) input.current?.select(); }, [autoFocus]);

  const hits = useMemo(() => { if (!open) return []; const h = suggest(all, value); return h.length === 1 && label(h[0]).toLowerCase() === value.trim().toLowerCase() ? [] : h; }, [all, value, open]);
  const here = useMemo(() => find(all, value), [all, value]);
  const pick = (v: string, submit = false) => { onChange(v); setOpen(false); setActive(-1); if (submit) onSubmit?.(v); };

  const locate = () => {
    if (!("geolocation" in navigator)) return setLocErr("This browser can't share your location. Type your city instead.");
    setLocating(true); setLocErr("");
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const p = nearest(all.length ? all : await loadPlaces(), pos.coords.latitude, pos.coords.longitude);
      setLocating(false);
      if (p) pick(label(p)); else setLocErr("We couldn't find a US city near you. Type your city instead.");
    }, (e) => { setLocating(false); setLocErr(e.code === 1 ? "Location is turned off for this site. Type your city instead." : "Couldn't get your location. Type your city instead."); },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  };

  return (
    <div className="cityf">
      <div className="cf-box">
        <Icon name="pin" size={18} className="cf-ico" />
        <input id={inputId} ref={input} className="inp cf-in" value={value} maxLength={120} placeholder="City, state" autoComplete="off" spellCheck={false}
          role="combobox" aria-expanded={hits.length > 0} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }} onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && hits.length) { e.preventDefault(); setActive((a) => (a + 1) % hits.length); }
            else if (e.key === "ArrowUp" && hits.length) { e.preventDefault(); setActive((a) => (a <= 0 ? hits.length - 1 : a - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); if (active >= 0 && hits[active]) pick(label(hits[active]), true); else { setOpen(false); onSubmit?.(value); } }
            else if (e.key === "Escape" && hits.length) { e.stopPropagation(); setOpen(false); }
          }} />
        {hits.length > 0 && (
          <ul id={listId} className="cf-list" role="listbox" aria-label="Matching cities">
            {hits.map((p, i) => (
              <li key={label(p)} id={`${listId}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(label(p), true); }}>
                <Icon name="pin" size={15} /><b>{p[0]}</b><span>{p[1]}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="cf-quick">
        <button type="button" className="chipbtn" onClick={locate} disabled={locating}><Icon name="target" size={15} />{locating ? "Finding you…" : "Use my location"}</button>
        {recent.filter((r) => r && r.toLowerCase() !== value.trim().toLowerCase()).slice(0, 3).map((r) => (
          <button key={r} type="button" className="chipbtn" onClick={() => pick(r, true)}><Icon name="clock" size={15} />{r}</button>
        ))}
      </div>
      {locErr && <p className="cf-err" role="alert">{locErr}</p>}
      {map && <PlaceMap place={here} all={all} />}
    </div>
  );
}
