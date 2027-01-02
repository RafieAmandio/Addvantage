import { describe, it, expect } from "vitest";
import { ReportError, decodeReport, exnessRiskPct, parseReport, plainSymbol } from "../exness.import.js";

// Shape of an MT5 "Trade History Report" (ReportHistory.htm template): section title rows, a header row,
// data rows with a hidden comment cell, spacer rows, then Orders and Deals that we must ignore.
const row = (cells: string[]) => `<tr bgcolor="#FFFFFF" align="right">${cells.map((c) => `<td>${c}</td>`).join("")}<td class="hidden" colspan="8">tp hit</td></tr>`;
const REPORT = `<html><body><table>
<tr align="left"><th colspan="13"><div><b>Trade History Report</b></div></th></tr>
<tr align="left"><th colspan="3">Name:</th><th colspan="10"><b>Dio</b></th></tr>
<tr align="left"><th colspan="3">Account:</th><th colspan="10"><b>12345678 (USD, Exness-MT5Real8, real, Hedge)</b></th></tr>
<tr align="center"><th colspan="13" style="height: 25px"><div><b>Positions</b></div></th></tr>
<tr align="center" bgcolor="#E5F0FC"><td>Time</td><td>Position</td><td>Symbol</td><td>Type</td><td class="hidden" colspan="8"></td><td>Volume</td><td>Price</td><td>S / L</td><td>T / P</td><td>Time</td><td>Price</td><td>Commission</td><td>Swap</td><td>Profit</td></tr>
${row(["2026.12.01 08:15:02", "90001", "XAUUSDm", "buy", "0.10", "4 210.115", "4 195.115", "4 240.000", "2026.12.01 13:40:55", "4 239.870", "-0.70", "0.00", "297.55"])}
${row(["2026.12.02 09:00:00", "90002", "EURUSDm", "sell", "1.00", "1.08650", "1.08850", "", "2026.12.02 17:00:00", "1.08350", "-7.00", "-1.20", "300.00"])}
${row(["2026.12.03 10:00:00", "90003", "USDJPYm", "buy", "0.50", "155.400", "0", "0", "2026.12.03 11:00:00", "155.100", "0.00", "0.00", "-96.53"])}
<tr><td colspan="13" style="height: 10px"></td></tr>
${row(["2026.12.04 10:00:00", "90004", "EURGBPm", "buy", "0.20", "0.84100", "0.83900", "0", "2026.12.04 12:00:00", "0.84200", "0.00", "0.00", "25.00"])}
<tr align="center"><th colspan="13"><div><b>Orders</b></div></th></tr>
<tr><td>Open Time</td><td>Order</td><td>Symbol</td><td>Type</td><td>Volume</td><td>Price</td><td>S / L</td><td>T / P</td><td>Time</td><td>State</td><td>Comment</td></tr>
${row(["2026.12.01 08:15:02", "80001", "XAUUSDm", "buy", "0.10 / 0.10", "4 210.115", "", "", "2026.12.01 08:15:02", "filled", ""])}
<tr align="center"><th colspan="13"><div><b>Deals</b></div></th></tr>
</table></body></html>`;

describe("Exness MT5 report", () => {
  it("reads closed positions, prices unrounded, fees and net pnl", () => {
    const t = parseReport(REPORT);
    expect(t.map((x) => x.externalId)).toEqual(["90001", "90002", "90003", "90004"]);
    expect(t[0]).toMatchObject({ symbol: "XAUUSD", rawSymbol: "XAUUSDm", side: "buy", entry: 4210.115, exit: 4239.87, size: 0.1, stop: 4195.115, pnl: 296.85, fees: 0.7 });
    expect(t[0]!.openedAt.toISOString()).toBe("2026-12-01T08:15:02.000Z");
    expect(t[0]!.closedAt.toISOString()).toBe("2026-12-01T13:40:55.000Z");
    expect(t[1]).toMatchObject({ side: "sell", entry: 1.0865, stop: 1.0885, pnl: 291.8, fees: 8.2 });
    expect(t[2]!.stop).toBeNull(); // MT5 prints 0 for no stop
  });

  it("decodes UTF-16 LE reports, the MT5 desktop default", () => {
    const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(REPORT, "utf16le")]);
    expect(parseReport(decodeReport(buf))).toHaveLength(4);
    expect(parseReport(decodeReport(Buffer.from(REPORT, "utf8")))).toHaveLength(4);
  });

  it("refuses files that are not reports", () => {
    expect(() => parseReport("hello")).toThrow(ReportError);
  });

  it("risk in % of equity for USD-quoted, USD-based, unknown and cent symbols", () => {
    // 0.10 lot gold, 15.00 to the stop: 10 oz x 15 = 150 USD on 10,000 = 1.5%
    expect(exnessRiskPct("XAUUSDm", 0.1, 4210.115, 4195.115, 10_000)).toBe(1.5);
    // 1 lot EURUSD, 20 pips: 100,000 x 0.002 = 200 USD = 2%
    expect(exnessRiskPct("EURUSDm", 1, 1.0865, 1.0885, 10_000)).toBe(2);
    // USDJPY: yen move / stop price
    expect(exnessRiskPct("USDJPYm", 1, 155.4, 154.4, 10_000)).toBeCloseTo((100_000 * 1) / 154.4 / 100, 3);
    expect(exnessRiskPct("EURGBPm", 1, 0.841, 0.839, 10_000)).toBeNull();
    expect(exnessRiskPct("EURUSDc", 1, 1.0865, 1.0885, 10_000)).toBeNull();
    expect(exnessRiskPct("US30m", 1, 44_000, 43_900, 10_000)).toBeNull();
    expect(plainSymbol("BTCUSDz")).toBe("BTCUSD");
  });
});
