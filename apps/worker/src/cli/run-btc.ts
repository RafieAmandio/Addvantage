import "dotenv/config";
import { writeFileSync } from "node:fs";
import { fetchAll } from "../btc/sources";
import { buildSnapshot } from "../btc/build";

/** Build the BTC cycle snapshot without the DB: `pnpm run:btc [out.json]`. */
const t0 = Date.now();
const f = await fetchAll();
const t1 = Date.now();
const { snapshot } = buildSnapshot(f);
console.log(`fetched ${(t1 - t0) / 1000}s, built ${(Date.now() - t1) / 1000}s, data day ${snapshot.dataDay}`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(snapshot));
console.log(JSON.stringify({ errors: snapshot.errors, posture: snapshot.posture.word, summary: snapshot.posture.summary, cwRisk: snapshot.cwRisk.score, band: snapshot.cwRisk.band }, null, 1));
