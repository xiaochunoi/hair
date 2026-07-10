import { AssetKind, JobStatus, type Asset, type GenerateJob, type GenerateTaskItem, type GenerationOutput } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { expiredGeneratedAssetWhere, liveGeneratedAssetWhere } from "@/lib/services/generated-asset-retention";
import { deleteObject } from "@/lib/storage";

type CleanupJob = GenerateJob & {
  tasks: Array<Pick<GenerateTaskItem, "id" | "outputAssetId">>;
  outputs: Array<GenerationOutput & { asset: Asset }>;
};

const terminalJobStatuses = [JobStatus.completed, JobStatus.partial_failed, JobStatus.success, JobStatus.closed];

export async function cleanupExpiredGeneratedAssets(limit = Number(process.env.ASSET_CLEANUP_BATCH_SIZE ?? 50)) {
  const now = new Date();
  const take = Math.max(1, Math.min(500, Math.floor(limit) || 50));
  const liveAssetWhere = liveGeneratedAssetWhere(now);
  const jobs = await prisma.generateJob.findMany({
    where: {
      status: { in: terminalJobStatuses },
      outputs: { some: { asset: { kind: AssetKind.generated_report_image } } },
      NOT: { outputs: { some: { asset: liveAssetWhere } } }
    },
    include: {
      tasks: { select: { id: true, outputAssetId: true } },
      outputs: { include: { asset: true } }
    },
    orderBy: [{ completedAt: "asc" }, { updatedAt: "asc" }],
    take
  });

  let storageDeleted = 0;
  let jobsDeleted = 0;
  let assetsDeleted = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      const generatedAssets = await getGeneratedAssetsForJob(job);
      for (const asset of generatedAssets) {
        if (asset.objectKey) {
          await deleteObject(asset.objectKey, asset.storageProvider);
          storageDeleted += 1;
        }
      }

      const deleteResult = await deleteGeneratedJobData(job, generatedAssets.map((asset) => asset.id));
      jobsDeleted += deleteResult.jobsDeleted;
      assetsDeleted += deleteResult.assetsDeleted;
    } catch (error) {
      failed += 1;
      console.error(`[asset-cleanup] failed to delete expired generated job ${job.id}`, error);
    }
  }

  return { checked: jobs.length, storageDeleted, jobsDeleted, assetsDeleted, failed, deleted: storageDeleted };
}

async function getGeneratedAssetsForJob(job: CleanupJob) {
  const assetsById = new Map<string, Asset>();
  for (const output of job.outputs) {
    if (output.asset.kind === AssetKind.generated_report_image) assetsById.set(output.asset.id, output.asset);
  }

  const missingTaskAssetIds = job.tasks
    .map((task) => task.outputAssetId)
    .filter((assetId): assetId is string => Boolean(assetId && !assetsById.has(assetId)));

  if (missingTaskAssetIds.length > 0) {
    const taskAssets = await prisma.asset.findMany({
      where: {
        id: { in: missingTaskAssetIds },
        kind: AssetKind.generated_report_image,
        ...expiredGeneratedAssetWhere()
      }
    });
    for (const asset of taskAssets) assetsById.set(asset.id, asset);
  }

  return [...assetsById.values()];
}

async function deleteGeneratedJobData(job: CleanupJob, generatedAssetIds: string[]) {
  const jobIds = [job.id];
  const taskIds = job.tasks.map((task) => task.id);
  const uniqueAssetIds = [...new Set(generatedAssetIds)];

  return prisma.$transaction(async (tx) => {
    await tx.generationOutput.deleteMany({ where: { jobId: { in: jobIds } } });
    if (taskIds.length > 0) {
      await tx.creditLedger.updateMany({ where: { taskId: { in: taskIds } }, data: { taskId: null } });
      await tx.generationRetryLog.deleteMany({ where: { taskId: { in: taskIds } } });
    }
    await tx.taskEvent.deleteMany({ where: { jobId: { in: jobIds } } });
    if (taskIds.length > 0) await tx.generateTaskItem.deleteMany({ where: { id: { in: taskIds } } });
    const jobDelete = await tx.generateJob.deleteMany({ where: { id: { in: jobIds } } });
    const assetDelete = uniqueAssetIds.length > 0
      ? await tx.asset.deleteMany({ where: { id: { in: uniqueAssetIds }, kind: AssetKind.generated_report_image } })
      : { count: 0 };

    return { jobsDeleted: jobDelete.count, assetsDeleted: assetDelete.count };
  });
}
