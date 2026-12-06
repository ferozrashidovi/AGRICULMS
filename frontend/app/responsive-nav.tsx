"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";

export function ResponsiveNav({ label, menu, close, children, className }: {
  label: string; menu: string; close: string; children: ReactNode; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  return <div className="nav-shell" data-open={open} onKeyDown={(event) => {
    if (event.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); }
  }}>
    <button ref={toggle} type="button" className="secondary nav-toggle gap-2" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />} {open ? close : menu}
    </button>
    <nav id={id} aria-label={label} className={className} onClick={(event) => {
      if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
    }}>{children}</nav>
  </div>;
}
