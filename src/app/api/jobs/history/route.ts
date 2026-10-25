import { JobStatus } from "@prisma/client";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { finalizeExpiredGenerationTasks } from "@/lib/generation/task-runner";
import { cleanupExpiredGeneratedAssets } from "@/lib/services/asset-cleanup-service";
import { serializeJob } from "@/lib/services/job-serializer";
import { liveGeneratedAssetWhere } from "@/lib/services/generated-asset-retention";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    await finalizeExpiredGenerationTasks({ userId: user.id });
    await cleanupExpiredGeneratedAssets(Number(process.env.ASSET_CLEANUP_HISTORY_BATCH_SIZE ?? 10)).catch((error) => {
      console.error("[jobs-history] expired generated asset cleanup failed", error);
    });

    const liveAssetWhere = liveGeneratedAssetWhere();
    const jobs = await prisma.generateJob.findMany({
      where: {
        userId: user.id,
        status: { in: [JobStatus.processing, JobStatus.partial_failed, JobStatus.completed, JobStatus.success] },
        OR: [
          { outputs: { some: { asset: liveAssetWhere } } },
          { tasks: { some: { status: "failed" } } }
        ]
      },
      include: {
        order: true,
        tasks: {
          where: { OR: [{ outputAsset: { is: liveAssetWhere } }, { status: "failed" }] },
          include: { outputAsset: true },
          orderBy: { imageNo: "asc" }
        },
        outputs: {
          where: { asset: liveAssetWhere },
          include: { asset: true },
          orderBy: { imageNo: "asc" }
        }
      },
      orderBy: [{ completedAt: "desc" }, { updatedAt: "desc" }],
      take: 50
    });

    return Response.json({ jobs: jobs.map((job) => serializeJob(job)) });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "读取记忆库失败";
    return jsonError(message, 500, "JOB_HISTORY_READ_FAILED");
  }
}
