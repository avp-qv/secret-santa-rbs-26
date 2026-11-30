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
