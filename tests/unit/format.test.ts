import { describe, expect, it } from "vitest";
import { formatDateTimeIST, formatInr, timeUntil } from "@/lib/format";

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

describe("parsePriceInr", () => {
  it("accepts common ways of writing rupees", () => {
    expect(parsePriceInr("")).toBeNull();
    expect(parsePriceInr(null)).toBeNull();
    expect(parsePriceInr("1500")).toBe(1500);
    expect(parsePriceInr("₹ 1,500")).toBe(1500);
    expect(parsePriceInr("Rs.1500")).toBe(1500);
    expect(parsePriceInr("rs 0")).toBe(0);
  });
  it("rejects decimals, negatives, words and huge values", () => {
    for (const bad of ["12.5", "-5", "abc", "1e5", "2000000"]) expect(() => parsePriceInr(bad)).toThrow();
  });
});
