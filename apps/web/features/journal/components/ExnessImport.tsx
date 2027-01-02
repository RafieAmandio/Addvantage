"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { importExness } from "../queries";
import { eyebrow, primary, secondary } from "./ui";

const STEPS = [
  <>
    Open your Exness account in <b className="font-semibold text-white">MetaTrader 5</b> on a computer and go to the <b className="font-semibold text-white">History</b> tab.
  </>,
  <>Right click the list, pick a period (Last 3 months or All history), then press it again and choose <b className="font-semibold text-white">Report, HTML</b>.</>,
  <>Upload that file here. Upload again whenever you like: new trades are added, your notes stay.</>,
];

/**
 * Exness has no API for trade history, so members upload the MT5 history report. No password and no key
 * ever leave their computer; the report only holds closed positions, with the stop they set.
 */
export function ExnessImport({ onImported, startOpen = true }: { onImported?: () => void; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function upload(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const r = await importExness(f);
      setNote(r.added ? `${r.added} new trade${r.added === 1 ? "" : "s"} imported${r.updated ? `, ${r.updated} refreshed` : ""}.` : `Up to date, ${r.updated} trade${r.updated === 1 ? "" : "s"} checked.`);
      onImported?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the report.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={primary}>
        Import from Exness
      </button>
    );

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-[19px] text-white/55">
        Import your closed Exness MT5 positions with the stop you set, so the 2% check runs on every trade. No password, no key: you upload the report MT5 makes.
      </p>
      <div>
        <p className={cn(eyebrow, "mb-2")}>Export the report</p>
        <ol className="space-y-2">
          {STEPS.map((s, i) => (
            <li key={i} className="flex gap-3 text-[13px] leading-[19px] text-white/60">
              <span className="font-num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-raised text-[11px] font-semibold text-white/70">{i + 1}</span>
              <span className="min-w-0">{s}</span>
            </li>
          ))}
        </ol>
      </div>
      <input ref={file} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      {note && <p className="text-[13px] text-up">{note}</p>}
      {error && (
        <p role="alert" className="rounded-xl border border-down/30 bg-down/10 px-3 py-2 text-[13px] leading-[19px] text-down">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => file.current?.click()} className={primary}>
          {busy ? "Reading the report" : "Upload MT5 report"}
        </button>
        {!startOpen && (
          <button type="button" onClick={() => setOpen(false)} className={secondary}>
            Close
          </button>
        )}
      </div>
    </div>
  );
}
