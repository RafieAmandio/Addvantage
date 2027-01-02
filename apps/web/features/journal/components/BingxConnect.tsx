"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { isMockMode } from "@/lib/config/public";
import { connectBingx, disconnectBingx, listConnections, syncBingx, type Connection } from "../queries";
import { eyebrow, input, label, primary, secondary, small } from "./ui";

// ponytail: the API server's outbound IP for BingX's optional whitelist. Fill in before launch; empty skips that step.
const SERVER_IP = "";

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

function Steps() {
  const steps = [
    <>
      On BingX open <b className="font-semibold text-white">Account, API Management</b> and press <b className="font-semibold text-white">Create API</b>.
    </>,
    <>
      Name it TradeVantage and tick <b className="font-semibold text-white">Read</b> only. Leave spot trading, perpetual futures trading, transfer and withdraw <b className="font-semibold text-white">off</b>.
    </>,
    SERVER_IP ? (
      <>
        Optional: restrict the key to our server IP <span className="font-num font-semibold text-white">{SERVER_IP}</span>.
      </>
    ) : (
      <>Optional: an IP whitelist. Leave it off for now, our server IP is not published yet.</>
    ),
    <>Copy the API key and the secret key (BingX shows the secret once) and paste both below.</>,
  ];
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3 text-[13px] leading-[19px] text-white/60">
          <span className="font-num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-raised text-[11px] font-semibold text-white/70">{i + 1}</span>
          <span className="min-w-0">{s}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Connect a read-only BingX key, sync, disconnect. The web only ever holds the last 4 characters of the key;
 * the pasted key and secret go straight to the API and are cleared from the form.
 */
export function BingxConnect({ onSynced, startOpen = true }: { onSynced?: () => void; startOpen?: boolean }) {
  const [conn, setConn] = useState<Connection | null | undefined>(undefined);
  const [open, setOpen] = useState(startOpen);
  const [apiKey, setApiKey] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState<null | "connect" | "sync" | "disconnect">(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    listConnections().then((xs) => setConn(xs.find((x) => x.exchange === "bingx") ?? null), () => setConn(null));
  }, []);

  async function sync() {
    setBusy("sync");
    setError(null);
    try {
      const r = await syncBingx();
      setConn(r.connection);
      setNote(r.added ? `${r.added} new trade${r.added === 1 ? "" : "s"} imported${r.updated ? `, ${r.updated} refreshed` : ""}.` : `Up to date, ${r.updated} trade${r.updated === 1 ? "" : "s"} checked.`);
      onSynced?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sync failed.");
    } finally {
      setBusy(null);
    }
  }

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    if (!apiKey.trim() || !secret.trim()) return setError("Paste both the API key and the secret key.");
    setBusy("connect");
    setError(null);
    try {
      const c = await connectBingx(apiKey, secret);
      setApiKey("");
      setSecret("");
      setConn(c);
      setBusy(null);
      await sync();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect.");
      setBusy(null);
    }
  }

  if (conn === undefined) return <p className="text-[14px] text-white/30">Loading</p>;

  if (conn)
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-[220px] flex-1">
            <p className="text-[15px] font-semibold text-white">
              BingX <span className="font-num text-[13px] font-normal text-white/45">key ending {conn.keyLast4}</span>
            </p>
            <p className={cn("text-[13px]", conn.status === "error" ? "text-down" : "text-white/55")}>
              {conn.status === "error" ? conn.lastError ?? "Last sync failed." : conn.lastSyncedAt ? `Read only. Last synced ${ago(conn.lastSyncedAt)}, then every 6 hours.` : "Read only. Not synced yet."}
            </p>
          </div>
          <div className="flex gap-1.5">
            <button type="button" disabled={busy !== null} onClick={() => void sync()} className={small}>
              {busy === "sync" ? "Syncing" : "Sync now"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={async () => {
                if (!window.confirm("Disconnect BingX? Trades already imported stay in your journal.")) return;
                setBusy("disconnect");
                await disconnectBingx().catch(() => setError("Could not disconnect. Try again."));
                setConn(null);
                setNote(null);
                setBusy(null);
              }}
              className={cn(small, "text-white/45")}
            >
              Disconnect
            </button>
          </div>
        </div>
        {note && <p className="text-[13px] text-up">{note}</p>}
        {error && <p className="text-[13px] text-down">{error}</p>}
      </div>
    );

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={primary}>
        Connect BingX
      </button>
    );

  return (
    <form className="space-y-4" onSubmit={(e) => void connect(e)}>
      <p className="text-[13px] leading-[19px] text-white/55">
        Import your BingX USDT-M futures and spot history as closed trades. Use a <b className="font-semibold text-white">read-only</b> key: we refuse any key that can trade or withdraw, store it encrypted, and only ever read your history.
      </p>
      <div>
        <p className={cn(eyebrow, "mb-2")}>Make a read-only key</p>
        <Steps />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block min-w-0 space-y-1.5">
          <span className={label}>API key</span>
          <input className={cn(input, "font-num text-[14px]")} autoComplete="off" spellCheck={false} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Paste the API key" />
        </label>
        <label className="block min-w-0 space-y-1.5">
          <span className={label}>Secret key</span>
          <input className={cn(input, "font-num text-[14px]")} type="password" autoComplete="new-password" spellCheck={false} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Paste the secret key" />
        </label>
      </div>
      {isMockMode() && <p className="text-[12px] text-white/35">Demo: any 16+ character key connects. Put &quot;trade&quot; in it to see a key with trading permission refused.</p>}
      {error && (
        <p role="alert" className="rounded-xl border border-down/30 bg-down/10 px-3 py-2 text-[13px] leading-[19px] text-down">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy !== null} className={primary}>
          {busy === "connect" ? "Checking the key" : busy === "sync" ? "Importing" : "Connect and import"}
        </button>
        {!startOpen && (
          <button type="button" onClick={() => setOpen(false)} className={secondary}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
