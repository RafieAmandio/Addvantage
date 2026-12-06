/**
 * TwelveData returns "YYYY-MM-DD HH:MM:SS" (UTC) or "YYYY-MM-DD" for 1day.
 * Convert to ISO 8601 with trailing Z.
 */
export function toIsoUtc(datetime: string): string {
  // Already ISO with a zone (e.g. from Date#toISOString): adding another Z makes it an Invalid Date.
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(datetime)) return datetime;
  const withT = datetime.includes(" ") ? datetime.replace(" ", "T") : datetime;
  const withTime = withT.length === 10 ? `${withT}T00:00:00` : withT;
  return `${withTime}Z`;
}

export function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
