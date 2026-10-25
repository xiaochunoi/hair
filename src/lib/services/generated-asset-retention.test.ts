import { AssetKind } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  expiredGeneratedAssetWhere,
  generatedAssetExpiresAt,
  generatedAssetRetentionCutoff,
  generatedAssetRetentionMs,
  isGeneratedAssetExpired,
  isGeneratedAssetLive,
  liveGeneratedAssetWhere,
  publicGeneratedAssetExpiresAt
} from "./generated-asset-retention";

const createdAt = new Date("2026-10-26T00:00:00.000Z");
const expiresAt = new Date("2026-10-27T00:00:00.000Z");
const asset = { kind: AssetKind.generated_report_image, objectKey: "generated/report.png", createdAt, expiresAt };

describe("generated image retention", () => {
  it("keeps newly generated images for 24 hours", () => {
    expect(generatedAssetRetentionMs).toBe(86_400_000);
    expect(generatedAssetExpiresAt(createdAt)).toEqual(expiresAt);
    expect(generatedAssetRetentionCutoff(expiresAt)).toEqual(createdAt);
    expect(publicGeneratedAssetExpiresAt(asset)).toEqual(expiresAt);
  });

  it.each([
    ["after one hour", "2026-10-26T01:00:00.000Z", false],
    ["just before 24 hours", "2026-10-26T23:59:59.999Z", false],
    ["at 24 hours", "2026-10-27T00:00:00.000Z", true],
    ["after 24 hours", "2026-10-27T00:00:00.001Z", true]
  ])("checks expiry %s", (_label, timestamp, expired) => {
    const now = new Date(timestamp);
    expect(isGeneratedAssetExpired(asset, now)).toBe(expired);
    expect(isGeneratedAssetLive(asset, now)).toBe(!expired);
  });

  it("preserves an earlier stored expiry for existing images", () => {
    const oldAsset = { ...asset, expiresAt: new Date("2026-10-26T01:00:00.000Z") };
    expect(isGeneratedAssetExpired(oldAsset, oldAsset.expiresAt)).toBe(true);
    expect(publicGeneratedAssetExpiresAt(oldAsset)).toEqual(oldAsset.expiresAt);
  });

  it("limits missing or later stored expiry to 24 hours", () => {
    for (const storedExpiry of [null, new Date("2026-10-28T00:00:00.000Z")]) {
      const current = { ...asset, expiresAt: storedExpiry };
      expect(publicGeneratedAssetExpiresAt(current)).toEqual(expiresAt);
      expect(isGeneratedAssetExpired(current, new Date("2026-10-26T23:59:59.999Z"))).toBe(false);
      expect(isGeneratedAssetExpired(current, expiresAt)).toBe(true);
    }
  });

  it("excludes deleted files and source photos from live generated images", () => {
    expect(isGeneratedAssetLive({ ...asset, objectKey: "" }, createdAt)).toBe(false);
    expect(isGeneratedAssetLive({ ...asset, kind: "source_photo" }, createdAt)).toBe(false);
  });

  it("uses the same 24-hour boundary in visibility and cleanup queries", () => {
    expect(liveGeneratedAssetWhere(expiresAt)).toEqual({
      kind: AssetKind.generated_report_image,
      objectKey: { not: "" },
      createdAt: { gt: createdAt },
      OR: [{ expiresAt: null }, { expiresAt: { gt: expiresAt } }]
    });
    expect(expiredGeneratedAssetWhere(expiresAt)).toEqual({
      kind: AssetKind.generated_report_image,
      OR: [{ expiresAt: { lte: expiresAt } }, { createdAt: { lte: createdAt } }, { objectKey: "" }]
    });
  });
});
