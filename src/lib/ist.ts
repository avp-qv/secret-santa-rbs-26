// India Standard Time helpers for <input type="datetime-local"> values.
// IST is UTC+05:30 all year (no daylight saving), so a fixed offset is exact.

const IST_OFFSET_MS = 330 * 60_000;
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Date -> "YYYY-MM-DDTHH:mm" as shown on an Indian clock. */
export function toIstInput(d: Date | null): string {
  if (!d) return "";
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" on an Indian clock -> Date. Empty means "not set". Throws on garbage. */
export function parseIstInput(value: string): Date | null {
  if (value === "") return null;
  const m = LOCAL_RE.exec(value);
  if (!m) throw new Error("bad date");
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const utc = Date.UTC(y, mo - 1, d, h, mi) - IST_OFFSET_MS;
  const date = new Date(utc);
  // Reject impossible dates such as 2026-02-30 (Date.UTC would roll them over).
  if (toIstInput(date) !== value) throw new Error("bad date");
  return date;
}
