export const generatedAssetRetentionMs = 60 * 60 * 1000;

export function generatedAssetExpiresAt(createdAt = new Date()) {
  return new Date(createdAt.getTime() + generatedAssetRetentionMs);
}

export function isGeneratedAssetExpired(asset: { createdAt: Date; expiresAt?: Date | null }, now = new Date()) {
  const fixedExpiresAt = generatedAssetExpiresAt(asset.createdAt);
  const expiresAt = asset.expiresAt && asset.expiresAt.getTime() < fixedExpiresAt.getTime() ? asset.expiresAt : fixedExpiresAt;
  return expiresAt.getTime() <= now.getTime();
}

export function publicGeneratedAssetExpiresAt(asset: { createdAt: Date; expiresAt?: Date | null }) {
  const fixedExpiresAt = generatedAssetExpiresAt(asset.createdAt);
  if (asset.expiresAt && asset.expiresAt.getTime() < fixedExpiresAt.getTime()) return asset.expiresAt;
  return fixedExpiresAt;
}
