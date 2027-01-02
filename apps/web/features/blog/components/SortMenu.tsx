"use client";

import { useEffect, useRef, useState } from "react";
import { SORTS, type Sort } from "@/features/blog/lib/browse";
import { cn } from "@/lib/cn";

const OPTIONS = Object.entries(SORTS) as [Sort, string][];

export function SortMenu({ value, onPick }: { value: Sort; onPick: (s: Sort) => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && open) return close();
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!open) return setOpen(true);
    const items = [...list.current!.querySelectorAll<HTMLElement>("[role=option]")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]!.focus();
  };

  return (
    <div className="relative z-20 shrink-0" onKeyDown={onKey} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button ref={button} type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`Sort: ${SORTS[value]}`} onClick={() => setOpen(!open)} className="flex h-11 w-[156px] items-center justify-between !rounded-full border border-tv-stone pl-5 pr-4 text-[15px] font-medium transition-colors duration-200 hover:border-tv-ink aria-expanded:border-tv-ink">
        <span key={value} className="tv-swap">
          {SORTS[value]}
        </span>
        <svg viewBox="0 0 16 16" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn("tv-chevron", open && "rotate-180")}>
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      <div ref={list} role="listbox" aria-label="Sort posts" data-open={open || undefined} className="tv-menu tv-squircle absolute right-0 top-full mt-2 w-52 rounded-[26px] border border-tv-stone bg-[#fff] p-2 shadow-[0_18px_48px_rgba(17,18,20,0.12)]">
        {OPTIONS.map(([id, label], i) => (
          <button
            key={id}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={id === value}
            style={{ "--i": i } as React.CSSProperties}
            onClick={() => {
              close();
              if (id !== value) onPick(id);
            }}
            className="tv-menu-item flex h-11 w-full items-center justify-between !rounded-[14px] px-3.5 text-left text-[15px] hover:bg-tv-paper focus-visible:bg-tv-paper focus-visible:!outline-none"
          >
            {label}
            {id === value && (
              <svg viewBox="0 0 16 16" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3.5 8.5l3 3 6-7" />
              </svg>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
