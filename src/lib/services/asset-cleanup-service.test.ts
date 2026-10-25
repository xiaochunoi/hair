import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), updateMany: vi.fn(), deleteObject: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  generateJob: { findMany: mocks.findMany },
  asset: { updateMany: mocks.updateMany }
} }));
vi.mock("@/lib/storage", () => ({ deleteObject: mocks.deleteObject }));

import { cleanupExpiredGeneratedAssets } from "./asset-cleanup-service";

const expiredAsset = {
  id: "image", kind: "generated_report_image", objectKey: "generated/report.png",
  storageProvider: "local", createdAt: new Date("2020-01-01"), expiresAt: new Date("2020-01-01T01:00:00Z")
};

describe("expired generated image cleanup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findMany.mockResolvedValue([{
      id: "job", tasks: [{ id: "success", outputAssetId: "image" }, { id: "failed", outputAssetId: null }],
      outputs: [{ asset: expiredAsset }]
    }]);
    mocks.updateMany.mockResolvedValue({ count: 1 });
  });

  it("removes image bytes while keeping outputs, failed tasks and job statistics", async () => {
    const result = await cleanupExpiredGeneratedAssets();
    expect(mocks.deleteObject).toHaveBeenCalledWith("generated/report.png", "local");
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["image"] }, kind: "generated_report_image" },
      data: { objectKey: "", sizeBytes: 0, sha256: null, originalName: null }
    });
    expect(result).toMatchObject({ storageDeleted: 1, jobsDeleted: 0, assetsDeleted: 0, failed: 0 });
    expect(mocks.findMany.mock.calls[0][0].where.outputs.some.asset.objectKey).toEqual({ not: "" });
  });

  it("keeps metadata eligible for another cleanup attempt if storage deletion fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.deleteObject.mockRejectedValue(new Error("storage unavailable"));
    const result = await cleanupExpiredGeneratedAssets();
    expect(result.failed).toBe(1);
    expect(mocks.updateMany).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
