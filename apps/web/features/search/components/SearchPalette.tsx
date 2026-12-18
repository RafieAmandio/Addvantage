"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { useAppState } from "@/lib/state";
import { Highlight } from "@/components/ui/Highlight";
import { AssetLogo } from "@/features/instrument/components/AssetLogo";
import { search, groupResults, KIND_META, type SearchResult } from "@/features/search/search";
import { getRecentVisits, type RecentVisit } from "@/lib/visits";
import { loadRecentSearches, pushRecentSearch, saveRecentSearches } from "@/features/search/lib/recent-searches";

/** Pairs offered before anything is typed. */
const QUICK = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "AUDUSD", "USDCAD", "GBPJPY", "SPX"];

const Label = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => (
  <div className="flex items-center justify-between px-3 pb-1.5 pt-3">
    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/40">{children}</span>
    {right && <span className="font-mono text-[11px] text-white/25">{right}</span>}
  </div>
);

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] text-white/55">{children}</kbd>
);

function Icon({ kind }: { kind: SearchResult["kind"] }) {
  const d: Record<string, string> = {
    page: "M3 3h10v10H3z M3 6h10",
    news: "M2 3h9v10H3a1 1 0 01-1-1V3z M11 6h3v6a1 1 0 01-1 1h-2 M4 6h5 M4 9h5",
    hashtag: "M5 2L4 14 M11 2l-1 12 M2 6h12 M2 10h12",
    consult: "M3 3h10v7H7l-3 3v-3H3z",
    plan: "M2 13l4-7 3 3 5-6",
    primer: "M8 3L1 6l7 3 7-3z M3 8v3c0 1 2 2 5 2s5-1 5-2V8",
    channel: "M3 3h10v7H7l-3 3v-3H3z",
  };
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white/55">
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden>
        <path d={d[kind] ?? d.page} />
      </svg>
    </span>
  );
}

function Row({ r, index, active, query, onHover, onCommit }: { r: SearchResult; index: number; active: boolean; query: string; onHover: (i: number) => void; onCommit: (r: SearchResult) => void }) {
  return (
    <button
      type="button"
      data-result-index={index}
      onMouseMove={() => !active && onHover(index)}
      onClick={() => onCommit(r)}
      className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left", active ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}
    >
      {r.kind === "instrument" ? <AssetLogo symbol={r.id} size={26} className="w-8" /> : <Icon kind={r.kind} />}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px] text-white", r.kind === "instrument" && "font-num font-semibold")}>
          <Highlight text={r.title} query={query} />
        </span>
        {r.snippet && (
          <span className="block truncate text-[13px] text-white/45">
            <Highlight text={r.snippet} query={query} />
          </span>
        )}
      </span>
      {r.meta && <span className="shrink-0 text-[12px] text-white/35">{r.meta}</span>}
      {active && <span className="shrink-0 text-[13px] text-white/40" aria-hidden>↵</span>}
    </button>
  );
}

export function SearchPalette() {
  const { searchOpen, setSearchOpen } = useAppState();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [visits, setVisits] = useState<RecentVisit[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setRecent(loadRecentSearches()), []);

  useEffect(() => {
    if (!searchOpen) return;
    setVisits(getRecentVisits());
    setQuery("");
    setResults([]);
    setActive(0);
    requestAnimationFrame(() => inputRef.current?.focus());
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [searchOpen]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    // Aborted on the next keystroke so a slow older response can't overwrite a newer query.
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const next = await search(q, 30, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setResults(next);
      setSearching(false);
    }, 120);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  // Before typing, the list is recent pages then quick pairs; afterwards, grouped results.
  const quick: SearchResult[] = QUICK.map((s) => ({ kind: "instrument", id: s, title: s, snippet: "", href: `/app/instrument/${s}`, score: 0 }));
  const recentRows: SearchResult[] = visits.slice(0, 5).map((v) => ({ kind: "page", id: v.href, title: v.label, snippet: v.kind, href: v.href, score: 0 }));
  const grouped = query ? groupResults(results) : ([] as ReturnType<typeof groupResults>);
  const flat = query ? grouped.flatMap(([, items]) => items) : [...recentRows, ...quick];

  useEffect(() => {
    if (active >= flat.length) setActive(0);
  }, [flat.length, active]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-result-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const commit = useCallback(
    (r: SearchResult) => {
      if (query.trim()) {
        const next = pushRecentSearch(recent, query);
        setRecent(next);
        saveRecentSearches(next);
      }
      setSearchOpen(false);
      router.push(r.href);
    },
    [recent, query, setSearchOpen, router],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flat[active];
      if (target) commit(target);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setSearchOpen(false);
    }
  };

  if (!searchOpen) return null;

  let idx = 0;
  const rows = (items: SearchResult[]) =>
    items.map((r) => {
      const i = idx++;
      return <Row key={`${r.kind}-${r.id}`} r={r} index={i} active={i === active} query={query} onHover={setActive} onCommit={commit} />;
    });

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[10vh]" role="dialog" aria-modal="true" aria-label="Search">
      <div onClick={() => setSearchOpen(false)} className="absolute inset-0 bg-black/70 backdrop-blur-sm" />

      <div className="relative flex max-h-[72vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl bg-[#161616] shadow-[0_24px_80px_rgba(0,0,0,.6)] ring-1 ring-white/[0.08]">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-4">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="shrink-0 text-white/40" aria-hidden>
            <circle cx="9" cy="9" r="6" />
            <path d="M14 14l4 4" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search pairs, pages, news"
            aria-label="Search"
            className="h-14 flex-1 bg-transparent text-[17px] text-white outline-none placeholder:text-white/30 focus-visible:outline-none"
          />
          {query && searching && <span className="text-[12px] text-white/30">Searching…</span>}
          <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search" className="focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand">
            <Kbd>esc</Kbd>
          </button>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto px-2 pb-2">
          {!query ? (
            <>
              {recent.length > 0 && (
                <>
                  <Label>Recent searches</Label>
                  <div className="flex flex-wrap gap-1.5 px-3 pb-1">
                    {recent.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setQuery(q);
                          inputRef.current?.focus();
                        }}
                        className="h-8 rounded-full bg-white/[0.06] px-3 text-[13px] text-white/70 hover:bg-white/[0.1] hover:text-white"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {recentRows.length > 0 && (
                <>
                  <Label>Jump back to</Label>
                  {rows(recentRows)}
                </>
              )}
              <Label>Instruments</Label>
              {rows(quick)}
            </>
          ) : results.length === 0 && !searching ? (
            <div className="px-4 py-12 text-center">
              <p className="text-[15px] text-white">No results for &ldquo;{query}&rdquo;</p>
              <p className="mt-1 text-[13px] text-white/40">Try a pair like EURUSD, a page like Calendar, or a topic like CPI.</p>
            </div>
          ) : (
            grouped.map(([kind, items]) => (
              <div key={kind}>
                <Label right={items.length}>{KIND_META[kind].label}</Label>
                {rows(items)}
              </div>
            ))
          )}
        </div>

        <div className="hidden items-center gap-4 border-t border-white/[0.07] px-4 py-2.5 text-[12px] text-white/35 sm:flex">
          <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
          <span className="flex items-center gap-1.5"><Kbd>↵</Kbd> open</span>
          <span className="flex items-center gap-1.5"><Kbd>⌘K</Kbd> or <Kbd>/</Kbd> anywhere</span>
        </div>
      </div>
    </div>
  );
}
