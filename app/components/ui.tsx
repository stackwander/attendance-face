"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { initials, type Direction } from "../lib/attendance";

export function Avatar({ name, id }: { name: string; id: string }) {
  const hue = Array.from(id).reduce((total, char) => total + char.charCodeAt(0), 0) % 6;
  return <span className={`avatar avatar-${hue}`} aria-hidden="true">{initials(name)}</span>;
}

export function Status({ direction }: { direction: Direction }) {
  return <span className={`status status-${direction}`}><span className="dot" />{direction === "in" ? "In" : "Out"}</span>;
}

export function DirectionControl({ direction, onChange }: { direction: Direction; onChange: (value: Direction) => void }) {
  return (
    <div className="segmented direction" role="group" aria-label="Scan direction">
      <button type="button" aria-pressed={direction === "in"} onClick={() => onChange("in")}>Check in</button>
      <button type="button" aria-pressed={direction === "out"} onClick={() => onChange("out")}>Check out</button>
    </div>
  );
}

export function Modal({ title, description, children, onClose, busy = false, wide = false }: {
  title: string;
  description: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref} className={wide ? "modal modal-wide" : "modal"} aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}
    >
      <div className="dialog-inner">
        <header className="dialog-header">
          <div><h2 id={titleId}>{title}</h2><p id={descriptionId}>{description}</p></div>
          <button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
