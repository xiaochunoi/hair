import { JobStatus } from "@prisma/client";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { finalizeExpiredGenerationTasks } from "@/lib/generation/task-runner";
import { serializeJob } from "@/lib/services/job-serializer";
import { liveGeneratedAssetWhere } from "@/lib/services/generated-asset-retention";

const jobInclude = {
  order: true,
  tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" as const } },
  outputs: { include: { asset: true }, orderBy: { imageNo: "asc" as const } }
};

export async function GET() {
  try {
    const user = await requireCurrentUser();
    await finalizeExpiredGenerationTasks({ userId: user.id });

    const activeJob = await prisma.generateJob.findFirst({
      where: {
        userId: user.id,
        status: { in: [JobStatus.pending, JobStatus.processing] }
      },
      include: jobInclude,
      orderBy: { updatedAt: "desc" }
    });
    if (activeJob) return Response.json({ job: serializeJob(activeJob) });

    const partialJob = await prisma.generateJob.findFirst({
      where: {
        userId: user.id,
        status: JobStatus.partial_failed
      },
      include: jobInclude,
      orderBy: { updatedAt: "desc" }
    });
    if (partialJob) return Response.json({ job: serializeJob(partialJob) });

    const completedJob = await prisma.generateJob.findFirst({
      where: {
        userId: user.id,
        status: { in: [JobStatus.completed, JobStatus.success] },
        outputs: { some: { asset: liveGeneratedAssetWhere() } }
      },
      include: jobInclude,
      orderBy: [{ completedAt: "desc" }, { updatedAt: "desc" }]
    });

    return Response.json({ job: completedJob ? serializeJob(completedJob) : null });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "读取当前生成任务失败";
    return jsonError(message, 500, "CURRENT_JOB_READ_FAILED");
  }
}
