"use client";
import { useEffect, useRef } from "react";

export function Modal({ onClose, className = "dlg", label, labelledBy, children, dismissable = true }: {
  onClose: () => void; className?: string; label?: string; labelledBy?: string; children: React.ReactNode; dismissable?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => { if (d?.open) d.close(); };
  }, []);
  return (
    <dialog ref={ref} className={className} aria-label={label} aria-labelledby={labelledBy}
      onCancel={(e) => { e.preventDefault(); if (dismissable) closeRef.current(); }}
      onClick={(e) => { if (dismissable && e.target === ref.current) closeRef.current(); }}>
      {children}
    </dialog>
  );
}
