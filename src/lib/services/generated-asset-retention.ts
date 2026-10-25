import { AssetKind, type Prisma } from "@prisma/client";

export const generatedAssetRetentionMs = 24 * 60 * 60 * 1000;

export function generatedAssetExpiresAt(createdAt = new Date()) {
  return new Date(createdAt.getTime() + generatedAssetRetentionMs);
}

export function generatedAssetRetentionCutoff(now = new Date()) {
  return new Date(now.getTime() - generatedAssetRetentionMs);
}

export function isGeneratedAssetExpired(asset: { createdAt: Date; expiresAt?: Date | null }, now = new Date()) {
  const fixedExpiresAt = generatedAssetExpiresAt(asset.createdAt);
  const expiresAt = asset.expiresAt && asset.expiresAt.getTime() < fixedExpiresAt.getTime() ? asset.expiresAt : fixedExpiresAt;
  return expiresAt.getTime() <= now.getTime();
}

export function isGeneratedAssetLive(asset: { kind?: AssetKind | string; objectKey?: string | null; createdAt: Date; expiresAt?: Date | null }, now = new Date()) {
  if (asset.kind && asset.kind !== AssetKind.generated_report_image) return false;
  if (!asset.objectKey) return false;
  return !isGeneratedAssetExpired(asset, now);
}

export function liveGeneratedAssetWhere(now = new Date()): Prisma.AssetWhereInput {
  return {
    kind: AssetKind.generated_report_image,
    objectKey: { not: "" },
    createdAt: { gt: generatedAssetRetentionCutoff(now) },
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
  };
}

export function expiredGeneratedAssetWhere(now = new Date()): Prisma.AssetWhereInput {
  return {
    kind: AssetKind.generated_report_image,
    OR: [{ expiresAt: { lte: now } }, { createdAt: { lte: generatedAssetRetentionCutoff(now) } }, { objectKey: "" }]
  };
}

export function publicGeneratedAssetExpiresAt(asset: { createdAt: Date; expiresAt?: Date | null }) {
  const fixedExpiresAt = generatedAssetExpiresAt(asset.createdAt);
  if (asset.expiresAt && asset.expiresAt.getTime() < fixedExpiresAt.getTime()) return asset.expiresAt;
  return fixedExpiresAt;
}
