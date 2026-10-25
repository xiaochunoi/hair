import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCurrentUser: vi.fn(), findFirst: vi.fn(), finalize: vi.fn()
}));
vi.mock("@/lib/auth/current-user", () => ({ requireCurrentUser: mocks.requireCurrentUser, isAuthRequiredError: () => false }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { generateJob: { findFirst: mocks.findFirst } } }));
vi.mock("@/lib/generation/task-runner", () => ({ finalizeExpiredGenerationTasks: mocks.finalize }));

import { GET } from "./route";

describe("current generation job recovery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCurrentUser.mockResolvedValue({ id: "account" });
    mocks.finalize.mockResolvedValue(undefined);
  });

  it("only prioritizes jobs that still have active child tasks", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await GET();
    expect(mocks.findFirst.mock.calls[0][0].where).toEqual({
      userId: "account", status: { in: ["pending", "processing"] },
      tasks: { some: { status: { in: ["pending", "processing", "retrying", "blocked"] } } }
    });
  });

  it("selects partial and successful results together by creation time", async () => {
    mocks.findFirst.mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(mocks.findFirst).toHaveBeenCalledTimes(2);
    expect(mocks.findFirst.mock.calls[1][0]).toMatchObject({
      where: {
        userId: "account", status: { not: "closed" },
        OR: [
          { outputs: { some: { asset: expect.any(Object) } } },
          { status: "partial_failed" }
        ]
      },
      orderBy: { createdAt: "desc" }
    });
  });

  it("returns live results even when the parent summary still says processing", async () => {
    mocks.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: "latest", status: "processing", totalTasks: 5, tasks: [], outputs: []
    });
    const response = await GET();
    expect((await response.json()).job.id).toBe("latest");
  });
});
