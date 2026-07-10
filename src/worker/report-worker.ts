import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const once = process.argv.includes("--once");
const intervalMs = Number(process.env.WORKER_INTERVAL_MS ?? 3000);
const batchSize = Number(process.env.WORKER_BATCH_SIZE ?? 5);
const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 1);
const assetCleanupIntervalMs = Number(process.env.ASSET_CLEANUP_INTERVAL_MS ?? 5 * 60_000);
let lastAssetCleanupAt = 0;

async function main() {
  const [{ runDueTasks }, { cleanupExpiredGeneratedAssets }, { prisma }] = await Promise.all([
    import("@/lib/generation/task-runner"),
    import("@/lib/services/asset-cleanup-service"),
    import("@/lib/db/prisma")
  ]);

  async function tick() {
    const processed = await runDueTasks(batchSize, undefined, concurrency);
    if (processed > 0) {
      console.log(`[report-worker] processed ${processed} task(s)`);
    }

    const shouldCleanupAssets = once || Date.now() - lastAssetCleanupAt >= assetCleanupIntervalMs;
    if (shouldCleanupAssets) {
      lastAssetCleanupAt = Date.now();
      const cleanup = await cleanupExpiredGeneratedAssets();
      if (cleanup.jobsDeleted > 0 || cleanup.storageDeleted > 0 || cleanup.assetsDeleted > 0 || cleanup.failed > 0) {
        console.log(`[report-worker] asset cleanup checked=${cleanup.checked} storageDeleted=${cleanup.storageDeleted} jobsDeleted=${cleanup.jobsDeleted} assetsDeleted=${cleanup.assetsDeleted} failed=${cleanup.failed}`);
      }
    }
  }

  console.log(`[report-worker] started; storage=${process.env.STORAGE_PROVIDER ?? "local"}; imageProvider=${process.env.IMAGE_GENERATION_PROVIDER ?? "mock"}; batch=${batchSize}; concurrency=${concurrency}`);
  try {
    if (once) {
      await tick();
      return;
    }
    while (true) {
      await tick();
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  } finally {
    if (once || process.exitCode) {
      await prisma.$disconnect();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
