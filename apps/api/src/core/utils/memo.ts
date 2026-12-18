/**
 * In-process read cache for data that is the same for every user.
 *
 * - Fresh for `ttlMs`. Up to MAX_STALE x ttl the last value is served at once while
 *   one background refresh runs. Older than that the reader waits for a fresh load,
 *   and only falls back to the old value if that load fails (database down/stalled).
 * - Concurrent misses share one query (single flight).
 * - Empty results (null/undefined) are not stored, so made-up ids can't fill the cache.
 * - `clearMemo()` drops everything except `ext:` keys; app.ts calls it after any successful
 *   write request so admin edits show up immediately. `ext:` keys hold third-party data
 *   (Polymarket) that no write of ours can change, so they survive.
 *
 * ponytail: per-process Map, each API replica warms its own copy; move to
 * Redis only if replicas grow and the duplicate warm-up starts to matter.
 */
type Entry = { value: unknown; at: number };

const MAX_ENTRIES = 500;
const MAX_STALE = 5;
const SWEEP_AFTER_MS = 15 * 60_000;
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
let generation = 0;
const EXTERNAL = "ext:";
let sets = 0;

function sweep(now: number) {
  for (const [k, e] of store) if (now - e.at > SWEEP_AFTER_MS) store.delete(k);
}

function load<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const gen = generation;
  const p: Promise<T> = fn()
    .then((value) => {
      // A clear during the query means this value may predate a write: do not keep it.
      if ((gen === generation || key.startsWith(EXTERNAL)) && value != null) {
        const now = Date.now();
        store.delete(key);
        store.set(key, { value, at: now });
        if (++sets % 100 === 0) sweep(now);
        if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
      }
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === p) inflight.delete(key);
    });
  inflight.set(key, p);
  return p;
}

export async function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (!hit) return load(key, fn);
  const age = Date.now() - hit.at;
  if (age < ttlMs) return hit.value as T;
  if (age < ttlMs * MAX_STALE) {
    load(key, fn).catch(() => {});
    return hit.value as T;
  }
  try {
    return await load(key, fn);
  } catch {
    return hit.value as T;
  }
}

export function clearMemo(): void {
  generation++;
  for (const k of store.keys()) if (!k.startsWith(EXTERNAL)) store.delete(k);
  for (const k of inflight.keys()) if (!k.startsWith(EXTERNAL)) inflight.delete(k);
}
