import { test } from "node:test";
import assert from "node:assert/strict";
import { toIsoUtc } from "./date";

test("toIsoUtc handles TwelveData strings and ISO strings from stored bars", () => {
  assert.equal(toIsoUtc("2026-11-22 15:00:00"), "2026-11-22T15:00:00Z");
  assert.equal(toIsoUtc("2026-11-22"), "2026-11-22T00:00:00Z");
  // Bars come back via Date#toISOString; a second Z made every RSI insert fail from 2026-11-22.
  assert.equal(toIsoUtc("2026-11-22T15:00:00.000Z"), "2026-11-22T15:00:00.000Z");
});
