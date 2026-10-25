import { describe, expect, it } from "vitest";
import { getBusinessDayStart, getBusinessHour } from "./business-time";

describe("Shanghai business hours", () => {
  it("places UTC timestamps into China business hours", () => {
    expect(getBusinessHour(new Date("2026-10-24T10:00:00Z"))).toBe(18);
  });

  it("handles midnight and date rollover", () => {
    expect(getBusinessHour(new Date("2026-10-24T16:00:00Z"))).toBe(0);
    expect(getBusinessHour(new Date("2026-10-24T15:59:59Z"))).toBe(23);
  });

  it("returns the UTC instant for the start of the Shanghai business day", () => {
    expect(getBusinessDayStart(new Date("2026-10-25T03:00:00Z"))).toEqual(new Date("2026-10-24T16:00:00Z"));
    expect(getBusinessDayStart(new Date("2026-10-24T15:59:59Z"))).toEqual(new Date("2026-10-23T16:00:00Z"));
  });
});
