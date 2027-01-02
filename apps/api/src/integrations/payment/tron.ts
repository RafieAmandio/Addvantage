import { USDT_WALLET } from "@tradevantage/shared/schema";

const USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

export interface UsdtTransfer {
  txId: string;
  /** In USDT, as an exact decimal string. */
  amount: string;
  sentAt: Date;
}
interface Row {
  transaction_id: string;
  block_timestamp: number;
  to: string;
  type: string;
  value: string;
  token_info?: { address?: string; decimals?: number };
}

/** "849630000" with 6 decimals is "849.630000". Never through a float. */
export const fromUnits = (value: string, decimals = 6) => {
  const s = value.padStart(decimals + 1, "0");
  return `${s.slice(0, -decimals)}.${s.slice(-decimals)}`;
};

/** Confirmed USDT transfers into the desk's wallet since `since`, from TronGrid's public API. Throws if it can't be read. */
export async function incomingUsdt(since: Date): Promise<UsdtTransfer[]> {
  // ponytail: one page of 200; follow meta.links.next if a week ever holds more.
  const q = new URLSearchParams({ only_to: "true", only_confirmed: "true", limit: "200", contract_address: USDT_CONTRACT, min_timestamp: String(since.getTime()) });
  const res = await fetch(`https://api.trongrid.io/v1/accounts/${USDT_WALLET}/transactions/trc20?${q}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`TronGrid ${res.status}`);
  const json = (await res.json()) as { success?: boolean; data?: Row[] };
  if (!json.success || !Array.isArray(json.data)) throw new Error("TronGrid: unexpected answer");
  return json.data
    .filter((r) => r.type === "Transfer" && r.to === USDT_WALLET && r.token_info?.address === USDT_CONTRACT)
    .map((r) => ({ txId: r.transaction_id, amount: fromUnits(r.value), sentAt: new Date(r.block_timestamp) }));
}
