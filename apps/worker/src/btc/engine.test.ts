import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmBands, daysSinceHalving, halvingPhase, rankStrict, zones } from "./engine";

test("rankStrict counts only values strictly below", () => {
  assert.equal(rankStrict([1, 2, 2, 3], 2), 0.25);
});

test("a band confirms after 5 closes and holds until another band gets 5", () => {
  const s = [0.5, 0.5, 0.5, 0.5, 0.5, 0.2, 0.2, 0.2, 0.2, 0.25, 0.2].map((score, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, score }));
  const out = confirmBands(s);
  assert.equal(out[4]!.band, "hold");
  assert.equal(out[8]!.band, "hold");
  assert.equal(out[9]!.band, "buy");
  assert.equal(out[9]!.since, "2026-01-06");
});

test("zones match CryptoWatch to the cent on its 12 Dec realized price", () => {
  const z = zones(51037, 48075.5);
  assert.equal(z.find((x) => x.key === "B")!.from.toFixed(2), "56651.07");
  assert.equal(z.find((x) => x.key === "E")!.from.toFixed(2), "35725.90");
  assert.equal(z.find((x) => x.current)!.key, "D");
});

test("halving day 966 on 12 Dec 2026 reads late bear", () => {
  assert.equal(daysSinceHalving("2026-12-12"), 966);
  assert.equal(halvingPhase(966), "late bear");
});

test("Black-Scholes delta: ATM call near 0.5, put = call - 1", async () => {
  const { bsDelta } = await import("./sources");
  const c = bsDelta("C", 100, 100, 0.5, 7 / 365);
  assert.ok(Math.abs(c - 0.5) < 0.02);
  assert.ok(Math.abs(bsDelta("P", 100, 100, 0.5, 7 / 365) - (c - 1)) < 1e-12);
});
