import { describe, expect, it } from "vitest";
import { classifyUnknownError, getNextRetryPlan, getRetryDelayMinutes } from "./retry-policy";

describe("generation retry batches", () => {
  const now = new Date("2026-10-22T00:00:00.000Z");

  it("retries immediately until the current 15-attempt batch is exhausted", () => {
    const plan = getNextRetryPlan({ attemptCount: 14, maxAttempts: 15, retryRound: 0 }, "PROVIDER_ERROR", now);

    expect(plan).toEqual({
      retryRound: 0,
      delayMinutes: 0,
      nextRunAt: now,
      resetAttemptCount: false
    });
  });

  it("waits 1, 2, 5, then a repeating 10 minutes between batches", () => {
    expect(getRetryDelayMinutes(1)).toBe(1);
    expect(getRetryDelayMinutes(2)).toBe(2);
    expect(getRetryDelayMinutes(3)).toBe(5);
    expect(getRetryDelayMinutes(4)).toBe(10);
    expect(getRetryDelayMinutes(100)).toBe(10);
  });

  it("resets the attempt counter after each completed batch", () => {
    expect(getNextRetryPlan({ attemptCount: 15, maxAttempts: 15, retryRound: 0 }, "PROVIDER_ERROR", now)).toEqual({
      retryRound: 1,
      delayMinutes: 1,
      nextRunAt: new Date("2026-10-22T00:01:00.000Z"),
      resetAttemptCount: true
    });
    expect(getNextRetryPlan({ attemptCount: 15, maxAttempts: 15, retryRound: 3 }, "PROVIDER_5XX", now)).toEqual({
      retryRound: 4,
      delayMinutes: 10,
      nextRunAt: new Date("2026-10-22T00:10:00.000Z"),
      resetAttemptCount: true
    });
  });

  it("uses at least 15 attempts for older tasks with a smaller stored maximum", () => {
    expect(getNextRetryPlan({ attemptCount: 5, maxAttempts: 5, retryRound: 0 }, "TIMEOUT", now)?.delayMinutes).toBe(0);
    expect(getNextRetryPlan({ attemptCount: 15, maxAttempts: 5, retryRound: 0 }, "TIMEOUT", now)?.delayMinutes).toBe(1);
  });

  it("continues creating 10-minute batches without a total retry limit", () => {
    const plan = getNextRetryPlan({ attemptCount: 15, maxAttempts: 15, retryRound: 99 }, "UNKNOWN", now);

    expect(plan).toEqual({
      retryRound: 100,
      delayMinutes: 10,
      nextRunAt: new Date("2026-10-22T00:10:00.000Z"),
      resetAttemptCount: true
    });
  });

  it("does not retry deterministic input, content, source-image, or template errors", () => {
    const task = { attemptCount: 1, maxAttempts: 15, retryRound: 0 };
    expect(getNextRetryPlan(task, "INVALID_PROMPT", now)).toBeNull();
    expect(getNextRetryPlan(task, "CONTENT_REJECTED", now)).toBeNull();
    expect(getNextRetryPlan(task, "BAD_SOURCE_IMAGE", now)).toBeNull();
    expect(getNextRetryPlan(task, "TEMPLATE_ERROR", now)).toBeNull();
  });
});

describe("provider error classification", () => {
  it("treats every image-provider HTTP status as the same retryable provider error", () => {
    expect(classifyUnknownError(new Error("image_provider_http_status=400: 非常抱歉"))).toMatchObject({ code: "PROVIDER_ERROR" });
    expect(classifyUnknownError(new Error("image_provider_http_status=504: 图片生成超时"))).toMatchObject({ code: "PROVIDER_ERROR" });
    expect(classifyUnknownError(new Error("image_provider_http_status=401: unauthorized"))).toMatchObject({ code: "PROVIDER_ERROR" });
  });
});
