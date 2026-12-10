import { describe, expect, it } from "vitest";
import { formatDateTimeIST, formatHourWindowIST, formatInr, timeUntil } from "@/lib/format";

describe("timeUntil", () => {
  const now = Date.UTC(2026, 11, 1, 0, 0);
  const min = 60_000;
  it("formats days, hours and minutes", () => {
    expect(timeUntil(now + (3 * 1440 + 4 * 60 + 5) * min, now)).toBe("in 3 days, 4 hours");
    expect(timeUntil(now + 1440 * min, now)).toBe("in 1 day");
    expect(timeUntil(now + 125 * min, now)).toBe("in 2 hours, 5 min");
    expect(timeUntil(now + 12 * min, now)).toBe("in 12 min");
    expect(timeUntil(now + 30_000, now)).toBe("in under a minute");
  });
  it("returns null once the time has passed", () => {
    expect(timeUntil(now, now)).toBeNull();
    expect(timeUntil(now - min, now)).toBeNull();
  });
});

describe("formatting", () => {
  it("shows dates in India time and rupees without decimals", () => {
    // 18:30 UTC is midnight IST the next day.
    expect(formatDateTimeIST(new Date(Date.UTC(2026, 11, 24, 18, 30)))).toMatch(/25 Dec.*12:00\s?am IST/i);
    expect(formatInr(1500)).toBe("₹1,500");
  });
});

describe("formatHourWindowIST", () => {
  // 10 Dec 2026, 15:00 IST = 09:30 UTC.
  const now = Date.UTC(2026, 11, 10, 9, 30);
  const istHour = (day: number, hour: number) => new Date(Date.UTC(2026, 11, day, hour, 0) - 330 * 60_000);
  it("shows today, yesterday or the date, and an hour-long window", () => {
    expect(formatHourWindowIST(istHour(10, 14), now)).toBe("Today · 2–3 PM");
    expect(formatHourWindowIST(istHour(9, 11), now)).toBe("Yesterday · 11 AM–12 PM");
    expect(formatHourWindowIST(istHour(8, 23), now)).toMatch(/^Tue,? 8 Dec · 11 PM–12 AM$/);
    expect(formatHourWindowIST(istHour(10, 0), now)).toBe("Today · 12–1 AM");
  });
});
