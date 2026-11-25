const pad = (n: number) => String(n).padStart(2, '0');

/** DATE column -> "YYYY-MM-DD" (db/pool.ts parses DATE as a UTC midnight Date). */
export const toIsoDate = (value: Date | null | undefined): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

/**
 * Timestamp (timestamptz, stored in UTC) -> ISO 8601 in UTC, e.g. "2026-11-24T13:05:00.000Z".
 * The API never formats timestamps for display: the browser shows them in the user's time zone (MM/DD/YYYY).
 */
export const toIsoDateTime = (value: Date | null | undefined): string | null => (value ? value.toISOString() : null);

/**
 * Accepts "YYYY-MM-DD", "YYYY-MM-DD hh:mm AM|PM" or any ISO-8601 string. The UI sends timestamps as ISO 8601
 * with "Z" / an offset (the user's local time converted to UTC); values without a zone are taken as UTC.
 */
export const parseDateTime = (value: string): Date | null => {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
  if (!match) {
    const fallback = new Date(value);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }
  const [, y, m, d, hh = '0', mm = '0', ss = '0', meridiem] = match;
  let hours = Number(hh);
  if (meridiem) {
    const isPm = meridiem.toUpperCase() === 'PM';
    if (hours === 12) hours = isPm ? 12 : 0;
    else if (isPm) hours += 12;
  }
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), hours, Number(mm), Number(ss)));
  return Number.isNaN(date.getTime()) ? null : date;
};

/** DECIMAL columns arrive as numbers; the UI expects fixed 2-dp strings. */
export const toMoney = (value: number | null | undefined): string | null =>
  value === null || value === undefined ? null : Number(value).toFixed(2);

/** Plain numeric string without trailing zeros (CCPP / line item quantities). */
export const toNumberString = (value: number | null | undefined): string | null =>
  value === null || value === undefined ? null : String(Number(value));
