import { describe, expect, it } from "vitest";
import { endedBySignOut, sharedCookieOptions } from "@/lib/auth/shared";

describe("shared login", () => {
  const out = String(1_800_000_000_500);

  it("ends tokens issued before the last sign-out, and only those", () => {
    expect(endedBySignOut(1_799_999_999, out)).toBe(true);
    // signing in again within the same second still counts
    expect(endedBySignOut(1_800_000_000, out)).toBe(false);
    expect(endedBySignOut(1_799_999_999, undefined)).toBe(false);
    expect(endedBySignOut(1_799_999_999, "junk")).toBe(false);
    expect(endedBySignOut(undefined, out)).toBe(true);
  });

  it("reaches every tradevantage.gg host in production, and only this host locally", () => {
    expect(sharedCookieOptions(true)).toMatchObject({ domain: ".tradevantage.gg", secure: true, httpOnly: true });
    expect(sharedCookieOptions(false)).not.toHaveProperty("domain");
  });
});
