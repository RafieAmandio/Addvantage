import { describe, it, expect, beforeAll } from "vitest";

// search.ts reads the page list from the Sidebar, which checks public env on import.
let mod: typeof import("@/features/search/search");
beforeAll(async () => {
  process.env.NEXT_PUBLIC_MOCK_MODE = "1";
  mod = await import("@/features/search/search");
});

describe("search: instruments and pages", () => {
  it("finds pairs by ticker in any spelling, and by name", () => {
    expect(mod.getInstrumentResults("eurusd")[0]?.title).toBe("EURUSD");
    expect(mod.getInstrumentResults("EUR/USD")[0]?.title).toBe("EURUSD");
    expect(mod.getInstrumentResults("eur usd")[0]?.title).toBe("EURUSD");
    expect(mod.getInstrumentResults("gold").map((r) => r.title)).toContain("XAUUSD");
    expect(mod.getInstrumentResults("eur").length).toBeGreaterThan(3);
  });
  it("finds pages by name, never admin", () => {
    expect(mod.getPageResults(["calendar"])[0]?.href).toBe("/app/calendar");
    expect(mod.getPageResults(["admin"]).find((r) => r.href.startsWith("/admin"))).toBeUndefined();
  });
});
