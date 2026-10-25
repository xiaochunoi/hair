import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: vi.fn() } }));
vi.mock("@/lib/services/credit-service", () => ({ reserveGenerationCredits: vi.fn(), refundOrderUnusedCredits: vi.fn() }));
vi.mock("@/lib/vision/photo-classifier", () => ({ classifySourceAssets: vi.fn(), selectPrimaryAssets: vi.fn() }));
vi.mock("@/lib/storage", () => ({ putObject: vi.fn() }));
import { prisma } from "@/lib/db/prisma";
import { ActiveGenerationError, createOrderWithTasks } from "./order-service";
import { serializeJob } from "./job-serializer";

describe("saved styling selection", () => {
  it.each([undefined, "male", "female"] as const)("persists %s on every task and returns it to other clients", async (stylingGender) => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      asset: { findMany: vi.fn().mockResolvedValue([{ id: "head" }, { id: "full" }]) },
      order: {
        create: vi.fn().mockResolvedValue({ id: "order" }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ id: "order" })
      },
      payment: { create: vi.fn() },
      generateJob: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockImplementation(async ({ data }) => ({
        id: "job", status: "processing", totalTasks: 5,
        tasks: data.tasks.create.map((task: object) => ({ ...task, status: "pending", outputAsset: null })),
        outputs: []
      })) }
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => (callback as (client: typeof tx) => unknown)(tx));
    const { job } = await createOrderWithTasks({ userId: "user", headshotAssetId: "head", fullBodyAssetId: "full", stylingGender });
    const expected = stylingGender ?? "male";
    expect(tx.generateJob.create.mock.calls[0][0].data.tasks.create).toHaveLength(5);
    for (const task of tx.generateJob.create.mock.calls[0][0].data.tasks.create) {
      expect(task.inputJson.stylingGender).toBe(expected);
    }
    expect(serializeJob(job as Parameters<typeof serializeJob>[0]).stylingGender).toBe(expected);
    expect(tx.$queryRaw).toHaveBeenCalledBefore(tx.generateJob.findFirst);
    expect(tx.generateJob.findFirst).toHaveBeenCalledBefore(tx.order.create);
  });

  it("rejects another order before reserving credits when the account has active tasks", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      generateJob: { findFirst: vi.fn().mockResolvedValue({ id: "already-running" }) },
      order: { create: vi.fn() }
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => (callback as (client: typeof tx) => unknown)(tx));
    await expect(createOrderWithTasks({ userId: "user", headshotAssetId: "head" })).rejects.toBeInstanceOf(ActiveGenerationError);
    expect(tx.order.create).not.toHaveBeenCalled();
    expect(tx.generateJob.findFirst).toHaveBeenCalledWith({
      where: {
        userId: "user", status: { not: "closed" },
        tasks: { some: { status: { in: ["pending", "processing", "retrying", "blocked"] } } }
      }, select: { id: true }
    });
  });
});
