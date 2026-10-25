import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), findMany: vi.fn(), finalize: vi.fn(), cleanup: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ requireCurrentUser: mocks.user, isAuthRequiredError: () => false }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { generateJob: { findMany: mocks.findMany } } }));
vi.mock("@/lib/generation/task-runner", () => ({ finalizeExpiredGenerationTasks: mocks.finalize }));
vi.mock("@/lib/services/asset-cleanup-service", () => ({ cleanupExpiredGeneratedAssets: mocks.cleanup }));

import { GET } from "./route";

describe("generation history failure recovery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: "owner" });
    mocks.findMany.mockResolvedValue([]);
    mocks.cleanup.mockResolvedValue({});
  });

  it("includes failed-only jobs and failed children alongside live images", async () => {
    mocks.findMany.mockResolvedValue([{
      id: "older-failed-job", status: "partial_failed", totalTasks: 5, outputs: [],
      tasks: [{ id: "failed-image", status: "failed", lastErrorCode: "TIMEOUT", outputAsset: null }]
    }]);
    const response = await GET();
    const body = await response.json();
    expect(body.jobs[0].tasks[0]).toMatchObject({ id: "failed-image", status: "failed", outputUrl: null });
    const query = mocks.findMany.mock.calls[0][0];
    expect(query.where.userId).toBe("owner");
    expect(query.where.OR).toContainEqual({ tasks: { some: { status: "failed" } } });
    expect(query.include.tasks.where.OR).toContainEqual({ status: "failed" });
    expect(query.where.status.in).not.toContain("closed");
  });

  it("keeps result retention filters for successful images", async () => {
    await GET();
    const query = mocks.findMany.mock.calls[0][0];
    expect(query.where.OR[0].outputs.some.asset).toMatchObject({ kind: "generated_report_image", objectKey: { not: "" } });
    expect(query.include.tasks.where.OR[0].outputAsset.is).toEqual(query.include.outputs.where.asset);
  });
});
