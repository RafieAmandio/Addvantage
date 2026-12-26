// @vitest-environment node
import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

const SECRET = "test-secret-test-secret-test-secret";
vi.mock("@/lib/config/public", () => ({ isMockMode: () => false }));
vi.mock("@/lib/config/server", () => ({
  serverConfig: { JWT_SECRET: "test-secret-test-secret-test-secret", NODE_ENV: "production", NEXT_PUBLIC_API_URL: "http://api.test" },
}));

import { updateSession } from "@/lib/auth/middleware";

const NOW = Math.floor(Date.now() / 1000);
const token = (iat = NOW, exp = NOW + 3600) =>
  new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject("u1").setIssuedAt(iat).setExpirationTime(exp).sign(new TextEncoder().encode(SECRET));
const open = (cookies: Record<string, string>) =>
  updateSession(
    new NextRequest("https://tradevantage.gg/app", {
      headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") },
    }),
  );
const refresh = () => {
  const fetcher = vi.fn(async () => Response.json({ data: { accessToken: "new-access", refreshToken: "new-refresh" } }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
};
afterEach(() => {
  vi.unstubAllGlobals();
});

it("a login made on Labs opens the app, and is shared on the parent domain", async () => {
  const fetcher = refresh();
  const res = await open({ tv_session: await token() });
  expect(res.headers.get("location")).toBeNull();
  expect(fetcher).toHaveBeenCalledOnce();
  const shared = res.headers.getSetCookie().find((c) => c.startsWith("tv_session=")) ?? "";
  expect(shared).toContain("new-refresh");
  expect(shared).toContain("Domain=.tradevantage.gg");
  expect(shared).toContain("HttpOnly");
});

it("an expired own login falls through to the shared one", async () => {
  refresh();
  const res = await open({ refresh_token: await token(NOW - 900, NOW - 60), tv_session: await token() });
  expect(res.headers.get("location")).toBeNull();
});

it("signing out on Labs ends the login here", async () => {
  const fetcher = refresh();
  const old = await token(NOW - 600);
  const res = await open({ access_token: old, refresh_token: old, tv_signed_out: String(Date.now()) });
  expect(res.headers.get("location")).toContain("/login");
  expect(fetcher).not.toHaveBeenCalled();
});

it("a valid login is untouched, and no login goes to the login page", async () => {
  const fetcher = refresh();
  expect((await open({ access_token: await token() })).headers.get("location")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
  expect((await open({})).headers.get("location")).toContain("/login");
  expect((await open({ tv_session: "forged" })).headers.get("location")).toContain("/login");
});
