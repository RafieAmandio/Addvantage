import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { memo, clearMemo } from "../memo.js";

describe("memo", () => {
  beforeEach(() => {
    clearMemo();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("serves a fresh value without calling again", async () => {
    const fn = vi.fn().mockResolvedValue(1);
    expect(await memo("k", 1000, fn)).toBe(1);
    expect(await memo("k", 1000, fn)).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("shares one call between concurrent misses", async () => {
    const fn = vi.fn().mockResolvedValue(2);
    const [a, b] = await Promise.all([memo("k", 1000, fn), memo("k", 1000, fn)]);
    expect([a, b]).toEqual([2, 2]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("serves the stale value while refreshing, then the new one", async () => {
    const fn = vi.fn().mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    await memo("k", 1000, fn);
    vi.advanceTimersByTime(1500);
    expect(await memo("k", 1000, fn)).toBe("old");
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(await memo("k", 1000, fn)).toBe("new");
  });

  it("keeps the old value when a refresh fails", async () => {
    const fn = vi.fn().mockResolvedValueOnce("ok").mockRejectedValueOnce(new Error("db down"));
    await memo("k", 1000, fn);
    vi.advanceTimersByTime(1500);
    expect(await memo("k", 1000, fn)).toBe("ok");
    await Promise.resolve();
    await Promise.resolve();
    expect(await memo("k", 1000, fn)).toBe("ok");
  });

  it("propagates the error on a cold miss", async () => {
    await expect(memo("k", 1000, () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
  });

  it("clearMemo forces a reload and drops a result started before the clear", async () => {
    let resolve!: (v: string) => void;
    const slow = new Promise<string>((r) => (resolve = r));
    const first = memo("k", 1000, () => slow);
    clearMemo();
    resolve("before-write");
    await first;
    const fn = vi.fn().mockResolvedValue("after-write");
    expect(await memo("k", 1000, fn)).toBe("after-write");
  });
  it("waits for a fresh value once the entry is far past its ttl", async () => {
    const fn = vi.fn().mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    await memo("k", 1000, fn);
    vi.advanceTimersByTime(10_000);
    expect(await memo("k", 1000, fn)).toBe("new");
  });

  it("falls back to the old value if that fresh load fails", async () => {
    const fn = vi.fn().mockResolvedValueOnce("old").mockRejectedValueOnce(new Error("db down"));
    await memo("k", 1000, fn);
    vi.advanceTimersByTime(10_000);
    expect(await memo("k", 1000, fn)).toBe("old");
  });

  it("does not store empty results", async () => {
    const fn = vi.fn().mockResolvedValue(null);
    await memo("k", 1000, fn);
    await memo("k", 1000, fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("keeps ext: keys across clearMemo", async () => {
    const ext = vi.fn().mockResolvedValue("poly");
    const own = vi.fn().mockResolvedValue("db");
    await memo("ext:a", 60_000, ext);
    await memo("own", 60_000, own);
    clearMemo();
    await memo("ext:a", 60_000, ext);
    await memo("own", 60_000, own);
    expect(ext).toHaveBeenCalledTimes(1);
    expect(own).toHaveBeenCalledTimes(2);
  });
});
