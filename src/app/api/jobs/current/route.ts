import { JobStatus } from "@prisma/client";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { finalizeExpiredGenerationTasks } from "@/lib/generation/task-runner";
import { serializeJob } from "@/lib/services/job-serializer";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    await finalizeExpiredGenerationTasks({ userId: user.id });

    const now = new Date();
    const recentJob = await prisma.generateJob.findFirst({
      where: {
        userId: user.id,
        status: JobStatus.completed,
        outputs: { some: { asset: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } } }
      },
      include: {
        order: true,
        tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" } },
        outputs: { include: { asset: true }, orderBy: { imageNo: "asc" } }
      },
      orderBy: { updatedAt: "desc" }
    });

    return Response.json({ job: recentJob ? serializeJob(recentJob) : null });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "读取当前生成任务失败";
    return jsonError(message, 500, "CURRENT_JOB_READ_FAILED");
  }
}
