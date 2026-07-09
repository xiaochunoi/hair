import { JobStatus } from "@prisma/client";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { finalizeExpiredGenerationTasks } from "@/lib/generation/task-runner";
import { jsonError } from "@/lib/http";
import { serializeJob } from "@/lib/services/job-serializer";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    await finalizeExpiredGenerationTasks({ userId: user.id });

    const jobs = await prisma.generateJob.findMany({
      where: {
        userId: user.id,
        status: JobStatus.completed,
        outputs: { some: {} }
      },
      include: {
        order: true,
        tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" } },
        outputs: { include: { asset: true }, orderBy: { imageNo: "asc" } }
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
