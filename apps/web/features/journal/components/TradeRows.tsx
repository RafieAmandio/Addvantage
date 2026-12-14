"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { fmtPrice } from "@/features/dashboard/components/PriceStrip";
import { editImportedTrade, saveTrade } from "../queries";
import { MAX_RISK, MISTAKES, SETUPS, SETUP_LABEL, SOURCE_LABEL, isImported, riskFor, manageTrade, overRisk, plannedR, tradeR, type Setup, type Trade } from "../lib/journal";
import { chip, fmtR, input, label, motion, primary, rCls, secondary, small, useBars, wibShort } from "./ui";

const toLocal = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const sym = (s: string) => s.replace("/", "");

function Head({ t }: { t: Trade }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="font-num text-[19px] font-semibold leading-6 text-white">{sym(t.symbol)}</span>
      <span className={cn("text-[13px] font-semibold capitalize", t.side === "buy" ? "text-up" : "text-down")}>{t.side}</span>
      <span className="text-[13px] text-white/55">{SETUP_LABEL[t.setup]}</span>
      <span className="text-[12px] text-white/30">{t.timeframe === "other" ? "" : t.timeframe}</span>
      {isImported(t) && <span className="rounded-full border border-white/[0.12] px-2 py-px text-[11px] font-medium text-white/55">{SOURCE_LABEL[t.source!] ?? t.source}</span>}
    </div>
  );
}

function Prices({ t }: { t: Trade }) {
  const r = t.stop === null ? null : plannedR(t.entry, t.stop, t.target);
  return (
    <p className="text-[13px] text-white/55">
      <span className="font-num text-[15px] font-semibold text-white">{fmtPrice(t.entry)}</span> stop <span className="font-num text-[15px] font-semibold text-white/80">{t.stop === null ? "·" : fmtPrice(t.stop)}</span>
      {t.target !== null && (
        <>
          {" "}
          target <span className="font-num text-[15px] font-semibold text-white/80">{fmtPrice(t.target)}</span>
        </>
      )}
      <span className="text-white/40">
        {" "}
        · {t.riskPct === null ? "risk unknown" : `${t.riskPct}% risk`}{r !== null ? ` · ${r.toFixed(2)}R planned` : ""}
      </span>
    </p>
  );
}

function Manager({ t }: { t: Trade }) {
  const bars = useBars(t.symbol, t.openedAt);
  const m = useMemo(() => (bars ? manageTrade(t, bars.hourly) : null), [bars, t]);
  if (!bars) return <p className="text-[12px] text-white/30">Reading hourly candles</p>;
  if (!m) return <p className="text-[12px] text-white/30">No hourly candles since the entry yet</p>;
  return (
    <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-4">
      <span>
        <span className="block text-white/40">Last close</span>
        <span className="font-num text-[15px] font-semibold text-white">{fmtPrice(m.last)}</span>
      </span>
      <span>
        <span className="block text-white/40">Evolving R</span>
        <span className={cn("font-num text-[15px] font-semibold", m.exit ? "text-down" : "text-white")}>{m.evolvingR === null ? "·" : m.evolvingR.toFixed(2)}</span>
      </span>
      <span>
        <span className="block text-white/40">Trail to</span>
        <span className="font-num text-[15px] font-semibold text-white">{m.trail === null ? "·" : fmtPrice(m.trail)}</span>
      </span>
      <span>
        <span className="block text-white/40">MAE so far</span>
        <span className="font-num text-[15px] font-semibold text-white">{m.maeR.toFixed(2)}R</span>
      </span>
      {m.past ? (
        <p className="col-span-full text-[13px] text-up">Price is through the target. Take it or trail it tight.</p>
      ) : (
        m.exit && <p className="col-span-full text-[13px] text-down">Evolving R under 0.2, the method says exit.</p>
      )}
      {m.trail !== null && !m.exit && <p className="col-span-full text-[12px] text-white/40">Trail behind the last hourly candle that closed through a swing.</p>}
    </div>
  );
}

function CloseForm({ t, onDone, onCancel }: { t: Trade; onDone: (t: Trade) => void; onCancel: () => void }) {
  const [exit, setExit] = useState("");
  const [at, setAt] = useState(() => toLocal(Date.now()));
  const [followed, setFollowed] = useState<boolean | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const x = exit.trim() === "" ? null : Number(exit);
  const r = x !== null && Number.isFinite(x) ? tradeR({ ...t, exit: x }) : null;

  async function save() {
    const closed = Date.parse(at);
    if (x === null || !Number.isFinite(x) || x <= 0) return setError("Enter the exit price.");
    if (followed === null) return setError("Did you follow the plan?");
    if (!Number.isFinite(closed) || closed < Date.parse(t.openedAt)) return setError("The close time is before the entry.");
    setBusy(true);
    try {
      const { id, createdAt: _c, updatedAt: _u, ...rest } = t;
      onDone(await saveTrade({ ...rest, status: "closed", exit: x, closedAt: new Date(closed).toISOString(), followedPlan: followed, mistakes: tags }, id));
    } catch {
      setError("Could not close the trade. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-raised/60 p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5">
          <span className={label}>Exit price</span>
          <input autoFocus className={cn(input, "bg-panel font-num text-[17px]")} inputMode="decimal" value={exit} onChange={(e) => setExit(e.target.value)} />
        </label>
        <label className="block space-y-1.5">
          <span className={label}>Closed</span>
          <input type="datetime-local" className={cn(input, "bg-panel px-3 text-[14px] [color-scheme:dark]")} value={at} onChange={(e) => setAt(e.target.value)} />
        </label>
      </div>
      {r !== null && (
        <p className="text-[13px] text-white/55">
          Result <span className={cn("font-num text-[17px] font-semibold", rCls(r))}>{fmtR(r)}</span>
        </p>
      )}
      <div className="space-y-1.5">
        <span className={label}>Followed the plan?</span>
        <div className="flex gap-2">
          {([true, false] as const).map((v) => (
            <button key={String(v)} type="button" aria-pressed={followed === v} onClick={() => setFollowed(v)} className={chip(followed === v)}>
              {v ? "Yes" : "No, I broke a rule"}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <span className={label}>Demon Finder · tag what went wrong</span>
        <div className="flex flex-wrap gap-1.5">
          {MISTAKES.map((m) => (
            <button key={m} type="button" aria-pressed={tags.includes(m)} onClick={() => setTags((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))} className={chip(tags.includes(m))}>
              {m}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-[13px] text-down">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => void save()} className={primary}>
          Close trade
        </button>
        <button type="button" onClick={onCancel} className={secondary}>
          Cancel
        </button>
      </div>
    </div>
  );
}

interface RowProps {
  t: Trade;
  fresh: boolean;
  onEdit: (t: Trade) => void;
  onChange: (t: Trade) => void;
  onDelete: (t: Trade) => void;
}

export function ActiveRow({ t, fresh, onEdit, onChange, onDelete }: RowProps) {
  const [closing, setClosing] = useState(false);
  return (
    <li className={cn("py-4", fresh && motion.slideIn)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <Head t={t} />
          <Prices t={t} />
          <p className="text-[12px] text-white/40">
            {t.status === "planned" ? "Planned" : "Opened"} {wibShort(t.openedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {t.status === "open" && !closing && (
            <button type="button" onClick={() => setClosing(true)} className={small}>
              Close
            </button>
          )}
          <button type="button" onClick={() => onEdit(t)} className={small}>
            {t.status === "planned" ? "Open it" : "Edit"}
          </button>
          {t.status === "planned" && (
            <button
              type="button"
              onClick={async () => {
                const { id, createdAt: _c, updatedAt: _u, ...rest } = t;
                onChange(await saveTrade({ ...rest, status: "cancelled" }, id));
              }}
              className={small}
            >
              Cancel
            </button>
          )}
          <button type="button" onClick={() => onDelete(t)} className={cn(small, "text-white/40")}>
            Delete
          </button>
        </div>
      </div>
      {t.status === "open" && <Manager t={t} />}
      {closing && (
        <CloseForm
          t={t}
          onCancel={() => setClosing(false)}
          onDone={(x) => {
            setClosing(false);
            onChange(x);
          }}
        />
      )}
    </li>
  );
}

const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 6 });
const quote = (sym: string) => sym.split("/")[1] ?? "";
const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The member's half of an imported trade: the stop first, then how it went. The exchange fields stay as the broker sent them. */
function ImportedEdit({ t, equity, onDone, onCancel }: { t: Trade; equity: number; onDone: (t: Trade) => void; onCancel: () => void }) {
  const [stop, setStop] = useState(t.stop === null ? "" : String(t.stop));
  const [setup, setSetup] = useState<Setup>(t.setup);
  const [followed, setFollowed] = useState<boolean | null>(t.followedPlan);
  const [tags, setTags] = useState<string[]>(t.mistakes);
  const [notes, setNotes] = useState(t.notes);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const s = stop.trim() === "" ? null : Number(stop);
  const valid = s !== null && Number.isFinite(s) && s > 0;
  const wrongSide = valid && (t.side === "buy" ? s >= t.entry : s <= t.entry);
  const risk = valid && !wrongSide ? riskFor(t, s, equity) : null;
  const r = valid && !wrongSide ? tradeR({ ...t, stop: s }) : null;

  async function save() {
    if (s !== null && !valid) return setError("Enter the stop as a price.");
    if (wrongSide) return setError(`A ${t.side} needs the stop ${t.side === "buy" ? "under" : "over"} the entry ${fmtPrice(t.entry)}.`);
    setBusy(true);
    try {
      onDone(await editImportedTrade(t, { ...(s !== null ? { stop: s } : {}), setup, followedPlan: followed, mistakes: tags, notes: notes.trim() }));
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith("A ") ? e.message : "Could not save. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-raised/60 p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5">
          <span className={label}>Your stop</span>
          <input autoFocus className={cn(input, "bg-panel font-num text-[17px]")} inputMode="decimal" placeholder={t.side === "buy" ? "Under the entry" : "Over the entry"} value={stop} onChange={(e) => setStop(e.target.value)} />
        </label>
        <label className="block space-y-1.5">
          <span className={label}>Setup</span>
          <select className={cn(input, "bg-panel")} value={setup} onChange={(e) => setSetup(e.target.value as Setup)}>
            {SETUPS.map((x) => (
              <option key={x} value={x}>
                {SETUP_LABEL[x]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {risk !== null && (
        <p className="text-[13px] text-white/55">
          Risked{" "}
          <span className={cn("font-num text-[17px] font-semibold", risk > MAX_RISK ? "text-down" : "text-white")}>{risk.toFixed(2)}%</span> of {qty(equity)}
          {r !== null && (
            <>
              {" "}
              · result <span className={cn("font-num text-[17px] font-semibold", rCls(r))}>{fmtR(r)}</span>
            </>
          )}
          {risk > MAX_RISK && <span className="block text-down">Over the {MAX_RISK}% hard cap. The journal will flag this trade.</span>}
        </p>
      )}
      {wrongSide && <p className="text-[13px] text-down">A {t.side} needs the stop {t.side === "buy" ? "under" : "over"} the entry {fmtPrice(t.entry)}.</p>}
      <div className="space-y-1.5">
        <span className={label}>Followed the plan?</span>
        <div className="flex gap-2">
          {([true, false] as const).map((v) => (
            <button key={String(v)} type="button" aria-pressed={followed === v} onClick={() => setFollowed(followed === v ? null : v)} className={chip(followed === v)}>
              {v ? "Yes" : "No, I broke a rule"}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <span className={label}>Demon Finder · tag what went wrong</span>
        <div className="flex flex-wrap gap-1.5">
          {MISTAKES.map((m) => (
            <button key={m} type="button" aria-pressed={tags.includes(m)} onClick={() => setTags((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))} className={chip(tags.includes(m))}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <label className="block space-y-1.5">
        <span className={label}>Notes</span>
        <textarea className={cn(input, "h-auto bg-panel py-3")} rows={2} placeholder="Why you took it, what you would change" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {error && <p className="text-[13px] text-down">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => void save()} className={primary}>
          Save
        </button>
        <button type="button" onClick={onCancel} className={secondary}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function ClosedRow({ t, fresh, equity, onEdit, onChange, onDelete }: RowProps & { equity: number }) {
  const [editing, setEditing] = useState(false);
  const r = tradeR(t);
  const imported = isImported(t);
  const over = overRisk(t);
  return (
    <li className={cn("py-3.5", fresh && motion.slideIn)}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <Head t={t} />
          <p className="text-[13px] text-white/55">
            <span className="font-num text-[15px] font-semibold text-white">{fmtPrice(t.entry)}</span> to{" "}
            <span className="font-num text-[15px] font-semibold text-white">{t.exit !== null ? fmtPrice(t.exit) : "·"}</span>
            <span className="text-white/40">
              {" "}
              · {imported && t.stop !== null ? `stop ${fmtPrice(t.stop)} · ` : ""}
              {t.riskPct === null ? (imported ? "risk unknown" : "") : `${t.riskPct.toFixed(2).replace(/\.?0+$/, "")}% risk`} · {t.closedAt ? wibShort(t.closedAt) : t.status}
            </span>
          </p>
          {imported && (t.pnl != null || t.size !== null) && (
            <p className="text-[12px] text-white/40">
              {t.size !== null && <>Size {qty(t.size)} · </>}
              {t.pnl != null && (
                <>
                  PnL <span className={cn("font-num font-semibold", rCls(t.pnl))}>{signed(t.pnl)}</span> {quote(t.symbol)}
                </>
              )}
              {t.fees != null && <> · fees {t.fees.toFixed(2)}</>}
            </p>
          )}
          {(t.followedPlan === false || t.mistakes.length > 0 || over) && (
            <div className="flex flex-wrap gap-1 pt-1">
              {over && <span className="rounded-full border border-down/40 px-2 py-px text-[11px] text-down">over {MAX_RISK}% risk</span>}
              {t.followedPlan === false && <span className="rounded-full border border-down/40 px-2 py-px text-[11px] text-down">rule broken</span>}
              {t.mistakes.map((m) => (
                <span key={m} className="rounded-full border border-white/[0.12] px-2 py-px text-[11px] text-white/60">
                  {m}
                </span>
              ))}
            </div>
          )}
          {imported && t.stop === null && !editing && (
            <button type="button" onClick={() => setEditing(true)} className={cn(small, "mt-1.5 border-brand/50 text-brand hover:bg-brand/10 hover:text-brand")}>
              Add your stop
            </button>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5">
          {t.status === "cancelled" ? (
            <span className="text-[13px] text-white/30">Cancelled</span>
          ) : r !== null ? (
            <span className={cn("font-num text-[22px] font-semibold leading-6", rCls(r))}>{fmtR(r)}</span>
          ) : (
            imported && <span className="text-right text-[13px] leading-6 text-white/30">R needs a stop</span>
          )}
          <span className="flex gap-1">
            <button
              type="button"
              onClick={() => (imported ? setEditing((x) => !x) : onEdit(t))}
              className="rounded-full px-2 py-0.5 text-[12px] text-white/45 transition-colors duration-150 hover:bg-raised hover:text-white active:scale-[0.97]"
            >
              Edit
            </button>
            <button type="button" onClick={() => onDelete(t)} className="rounded-full px-2 py-0.5 text-[12px] text-white/30 transition-colors duration-150 hover:bg-raised hover:text-down active:scale-[0.97]" aria-label="Delete trade">
              Delete
            </button>
          </span>
        </div>
      </div>
      {editing && (
        <ImportedEdit
          t={t}
          equity={equity}
          onCancel={() => setEditing(false)}
          onDone={(x) => {
            setEditing(false);
            onChange(x);
          }}
        />
      )}
    </li>
  );
}
