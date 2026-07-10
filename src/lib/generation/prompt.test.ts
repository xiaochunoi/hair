import { describe, expect, it } from "vitest";
import type { Asset, Order } from "@prisma/client";
import type { ReportTemplate } from "../templates/report-template";
import { buildMockPng, buildRenderedPrompt, readSourceAssetIds, selectSourceAssetIdsForTask } from "./prompt";

const template: ReportTemplate = {
  template_id: "face_body_prompt",
  template_name: "五官和身材美学分析图",
  template_version: "txt-1.0.0",
  task_type: "face_base_analysis",
  image_no: 1,
  prompt_file: "五官和身材.txt",
  prompt_text: "这是来自 txt 文件的完整提示词。",
  output_config: { width: 1080, height: 1920, format: "png", style: "vertical_chinese_image_report" }
};

const sourceAsset = {
  id: "asset-headshot",
  ownerUserId: null,
  kind: "source_headshot",
  status: "validated",
  storageProvider: "local",
  objectKey: "source/asset-headshot.png",
  originalName: "headshot.png",
  mimeType: "image/png",
  sizeBytes: 128,
  width: null,
  height: null,
  sha256: null,
  metadataJson: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z")
} as Asset;

const fullBodyAsset = {
  ...sourceAsset,
  id: "asset-full-body",
  kind: "source_full_body",
  objectKey: "source/asset-full-body.png",
  originalName: "full-body.png"
} as Asset;

const halfBodyAsset = {
  ...sourceAsset,
  id: "asset-half-body",
  kind: "source_half_body",
  objectKey: "source/asset-half-body.png",
  originalName: "half-body.png"
} as Asset;

const order = {
  id: "order-id",
  userId: null,
  orderNo: "IMG20260101000000ABCDEF",
  amountFen: 0,
  currency: "CNY",
  status: "paid",
  headshotAssetId: sourceAsset.id,
  halfBodyAssetId: null,
  fullBodyAssetId: null,
  sourceAssetsJson: [{ assetId: sourceAsset.id, originalIndex: 0, inferredRole: "headshot", confidence: 0.9, reason: "test" }],
  paidAt: new Date("2026-01-01T00:00:00.000Z"),
  completedAt: null,
  expiresAt: null,
  creditReserved: 0,
  creditCaptured: 0,
  creditRefunded: 0,
  creditFinalizedAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z")
} as Order;

describe("prompt generation", () => {
  it("reads ordered source asset ids from order json", () => {
    expect(readSourceAssetIds(order.sourceAssetsJson)).toEqual(["asset-headshot"]);
  });

  it("selects task-specific reference assets when three photos are available", () => {
    const threePhotoOrder = {
      ...order,
      headshotAssetId: sourceAsset.id,
      halfBodyAssetId: halfBodyAsset.id,
      fullBodyAssetId: fullBodyAsset.id,
      sourceAssetsJson: [
        { assetId: sourceAsset.id, originalIndex: 0, inferredRole: "headshot", confidence: 0.9, reason: "test" },
        { assetId: halfBodyAsset.id, originalIndex: 1, inferredRole: "half_body", confidence: 0.9, reason: "test" },
        { assetId: fullBodyAsset.id, originalIndex: 2, inferredRole: "full_body", confidence: 0.9, reason: "test" }
      ]
    } as Order;

    expect(selectSourceAssetIdsForTask("face_base_analysis", threePhotoOrder)).toEqual([sourceAsset.id, fullBodyAsset.id]);
    expect(selectSourceAssetIdsForTask("hairstyle_recommendation", threePhotoOrder)).toEqual([sourceAsset.id, halfBodyAsset.id]);
    expect(selectSourceAssetIdsForTask("glasses_analysis", threePhotoOrder)).toEqual([sourceAsset.id]);
    expect(selectSourceAssetIdsForTask("color_makeup_outfit", threePhotoOrder)).toEqual([sourceAsset.id, halfBodyAsset.id]);
    expect(selectSourceAssetIdsForTask("final_image_report", threePhotoOrder)).toEqual([fullBodyAsset.id, halfBodyAsset.id]);
  });

  it("keeps all uploaded reference assets when one or two photos are available", () => {
    const twoPhotoOrder = {
      ...order,
      headshotAssetId: sourceAsset.id,
      halfBodyAssetId: halfBodyAsset.id,
      sourceAssetsJson: [
        { assetId: sourceAsset.id, originalIndex: 0, inferredRole: "headshot", confidence: 0.9, reason: "test" },
        { assetId: halfBodyAsset.id, originalIndex: 1, inferredRole: "half_body", confidence: 0.9, reason: "test" }
      ]
    } as Order;

    expect(selectSourceAssetIdsForTask("glasses_analysis", order)).toEqual([sourceAsset.id]);
    expect(selectSourceAssetIdsForTask("glasses_analysis", twoPhotoOrder)).toEqual([sourceAsset.id, halfBodyAsset.id]);
  });
  it("uses the loaded txt prompt as the rendered user prompt", () => {
    const rendered = buildRenderedPrompt(template, order, [sourceAsset], [{ imageNo: 1, assetId: "prior-asset", objectKey: "generated/01.png" }]);

    expect(rendered.system).toBe("");
    expect(rendered.user).toBe("这是来自 txt 文件的完整提示词。");
    expect(rendered.user).not.toContain("最终生成提示词");
    expect(rendered.user).not.toContain("assetId=asset-headshot");
    expect(rendered.user).not.toContain("prior-asset");
  });

  it("builds a valid PNG fallback image with template dimensions", () => {
    const png = buildMockPng(template, order);

    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1920);
  });
});
