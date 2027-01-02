import { vi } from "vitest";

/** A fake BingX: answers each allowed GET from `routes`, records every call. */
export function fakeBingx(routes: Partial<Record<string, (q: URLSearchParams) => unknown>>) {
  const calls: { method: string; path: string; q: URLSearchParams; headers: Record<string, string> }[] = [];
  const fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    calls.push({ method: init?.method ?? "GET", path: u.pathname, q: u.searchParams, headers: (init?.headers ?? {}) as Record<string, string> });
    const h = routes[u.pathname];
    const body = h ? { code: 0, msg: "", data: h(u.searchParams) } : { code: 100400, msg: "unknown path" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}
