import { AssetKind } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { generatedAssetRetentionMs } from "@/lib/services/generated-asset-retention";
import { deleteObject } from "@/lib/storage";

export async function cleanupExpiredGeneratedAssets(limit = Number(process.env.ASSET_CLEANUP_BATCH_SIZE ?? 50)) {
  const now = new Date();
  const take = Math.max(1, Math.min(500, Math.floor(limit) || 50));
  const assets = await prisma.asset.findMany({
    where: {
      kind: AssetKind.generated_report_image,
      OR: [
        { expiresAt: { lte: now } },
        { createdAt: { lte: new Date(now.getTime() - generatedAssetRetentionMs) } }
      ],
      objectKey: { not: "" }
    },
    orderBy: { expiresAt: "asc" },
    take
  });

  let deleted = 0;
  let failed = 0;

  for (const asset of assets) {
    try {
      await deleteObject(asset.objectKey, asset.storageProvider);
      await prisma.asset.update({
        where: { id: asset.id },
        data: { objectKey: "" }
      });
      deleted += 1;
    } catch (error) {
      failed += 1;
      console.error(`[asset-cleanup] failed to delete expired asset ${asset.id}`, error);
    }
  }

  return { checked: assets.length, deleted, failed };
}
