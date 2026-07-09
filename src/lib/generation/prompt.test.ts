import { describe, expect, it } from "vitest";
import type { Asset, Order } from "@prisma/client";
import type { ReportTemplate } from "../templates/report-template";
import { buildMockPng, buildRenderedPrompt, readSourceAssetIds } from "./prompt";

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
