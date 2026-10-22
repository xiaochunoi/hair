import { describe, expect, it } from "vitest";
import { getNextRetryPlan, getRetryDelayMinutes } from "./retry-policy";

describe("persistent generation retry policy", () => {
  const task = { attemptCount: 3, maxAttempts: 3, retryRound: 0 };
  const now = new Date("2026-10-22T00:00:00.000Z");

  it("starts the cooling schedule after three failed attempts", () => {
    const plan = getNextRetryPlan(task, "PROVIDER_5XX", now);

    expect(plan?.retryRound).toBe(1);
    expect(plan?.delayMinutes).toBe(3);
    expect(plan?.nextRunAt).toEqual(new Date("2026-10-22T00:03:00.000Z"));
  });

  it("uses 5, 10, then a repeating 30-minute delay", () => {
    expect(getRetryDelayMinutes(2)).toBe(5);
    expect(getRetryDelayMinutes(3)).toBe(10);
    expect(getRetryDelayMinutes(4)).toBe(30);
    expect(getRetryDelayMinutes(5)).toBe(30);
    expect(getRetryDelayMinutes(100)).toBe(30);
  });

  it("immediately retries remaining attempts within a batch", () => {
    const plan = getNextRetryPlan({ attemptCount: 1, maxAttempts: 3, retryRound: 2 }, "RATE_LIMIT");

    expect(plan?.retryRound).toBe(2);
    expect(plan?.delayMinutes).toBe(0);
    expect(plan?.nextRunAt).toEqual(expect.any(Date));
  });

  it("does not retry input or content errors", () => {
    expect(getNextRetryPlan(task, "INVALID_PROMPT")).toBeNull();
    expect(getNextRetryPlan(task, "CONTENT_REJECTED")).toBeNull();
  });
});
