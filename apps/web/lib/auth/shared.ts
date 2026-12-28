/**
 * One login across tradevantage.gg and Labs (chart.tradevantage.gg).
 * Both sites set these on the parent domain; Labs does so in
 * packages/auth/src/tradevantage.ts of the tradevantage-chart repo.
 */

/** HttpOnly copy of the refresh token that either site can sign in from. */
export const SHARED_SESSION_COOKIE = "tv_session";
/** When the member last signed out on either site (unix ms). Older tokens are over. */
export const SIGNED_OUT_COOKIE = "tv_signed_out";

const WEEK = 7 * 24 * 60 * 60;

export function sharedCookieOptions(production: boolean, maxAge = WEEK) {
  return {
    httpOnly: true,
    secure: production,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
    ...(production ? { domain: ".tradevantage.gg" } : {}),
  };
}

/** True when a token was issued before the member's last sign-out (`iat` is in whole seconds). */
export function endedBySignOut(iat: number | undefined, signedOutAt: string | undefined) {
  const at = Number(signedOutAt ?? 0);
  return Number.isFinite(at) && (iat ?? 0) < Math.floor(at / 1000);
}
