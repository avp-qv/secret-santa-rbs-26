// Shared by server and client components. Everything is shown in India time.

const dateTime = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function formatDateTimeIST(d: Date | string): string {
  return `${dateTime.format(new Date(d))} IST`;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function formatInr(n: number): string {
  return inr.format(n);
}

/** "in 3 days, 4 hours", "in 2 hours, 5 min", "in 12 min", or null once passed. */
export function timeUntil(target: number, now: number): string | null {
  const ms = target - now;
  if (ms <= 0) return null;
  const min = Math.floor(ms / 60_000);
  const days = Math.floor(min / 1440);
  const hours = Math.floor((min % 1440) / 60);
  const mins = min % 60;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (days > 0) return `in ${plural(days, "day")}${hours ? `, ${plural(hours, "hour")}` : ""}`;
  if (hours > 0) return `in ${plural(hours, "hour")}${mins ? `, ${mins} min` : ""}`;
  return mins > 0 ? `in ${mins} min` : "in under a minute";
}

const istDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const istHour = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" });
const istShortDay = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });

/**
 * An hour-long window in India time, for things whose exact time is kept
 * vague on purpose (hints): "Today · 2–3 PM", "Yesterday · 11 AM–12 PM",
 * "Tue, 8 Dec · 11 PM–12 AM". `start` is the start of the hour.
 */
export function formatHourWindowIST(start: Date | string, now: number = Date.now()): string {
  const d = new Date(start);
  const day = istDay.format(d);
  const dayLabel =
    day === istDay.format(now) ? "Today" : day === istDay.format(now - 86_400_000) ? "Yesterday" : istShortDay.format(d);
  const h = Number(istHour.format(d)) % 24;
  const label = (hour: number) => ({ n: hour % 12 === 0 ? 12 : hour % 12, m: hour < 12 ? "AM" : "PM" });
  const a = label(h);
  const b = label((h + 1) % 24);
  return `${dayLabel} · ${a.m === b.m ? a.n : `${a.n} ${a.m}`}–${b.n} ${b.m}`;
}
