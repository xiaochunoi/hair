import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn(), retryCount: vi.fn(),
  claim: vi.fn(), findMany: vi.fn(), event: vi.fn(), retry: vi.fn(), template: vi.fn(), progress: vi.fn()
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  generateTaskItem: {
    findUnique: mocks.findUnique, findUniqueOrThrow: mocks.findUniqueOrThrow,
    findMany: mocks.findMany, updateMany: mocks.claim, update: mocks.update
  },
  generateJob: { findUnique: vi.fn().mockResolvedValue({ status: "processing" }) },
  taskEvent: { create: mocks.event }, generationRetryLog: { create: mocks.retry, count: mocks.retryCount }
} }));
vi.mock("@/lib/services/order-service", () => ({ refreshJobProgress: mocks.progress }));
vi.mock("@/lib/services/credit-service", () => ({ captureTaskCredits: vi.fn() }));
vi.mock("@/lib/templates/report-template", () => ({ loadReportTemplate: mocks.template }));
vi.mock("@/lib/generation/openai-image-provider", () => ({ generateReportImage: vi.fn() }));
vi.mock("@/lib/generation/task-reference-images", () => ({ loadTaskReferenceImages: vi.fn() }));
vi.mock("@/lib/generation/prompt", () => ({ buildMockPng: vi.fn(), buildRenderedPrompt: vi.fn(), selectSourceAssetIdsForTask: vi.fn() }));
vi.mock("@/lib/storage", () => ({ putObject: vi.fn() }));

import { runTask } from "./task-runner";

describe("terminal generation failure reporting", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const task = {
      id: "task", jobId: "job", orderId: "order", imageNo: 1, status: "pending",
      taskType: "face_analysis", templateId: "face", dependencyJson: [], attemptCount: 1, maxAttempts: 3,
      job: { userId: "owner", status: "processing", order: {} }
    };
    mocks.findUnique.mockResolvedValue(task);
    mocks.findUniqueOrThrow.mockResolvedValue({ attemptCount: 1, maxAttempts: 3 });
    mocks.findMany.mockResolvedValue([task]);
    mocks.claim.mockResolvedValue({ count: 1 });
    mocks.retryCount.mockResolvedValue(0);
  });

  it("records a terminal failure timestamp so failed tasks appear in historical reports", async () => {
    mocks.template.mockRejectedValue(new Error("template unavailable"));
    await runTask("task", "owner");
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "task" },
      data: expect.objectContaining({ status: "failed", completedAt: expect.any(Date), lastErrorCode: "TEMPLATE_ERROR" })
    });
  });

  it("does not mark a scheduled retry as a completed failure", async () => {
    mocks.template.mockRejectedValue(new Error("server_error 503"));
    await runTask("task", "owner");
    const failureUpdate = mocks.update.mock.calls.find(([input]) => input.data.status === "retrying")?.[0];
    expect(failureUpdate).toBeDefined();
    expect(failureUpdate.data).not.toHaveProperty("completedAt");
  });
});
