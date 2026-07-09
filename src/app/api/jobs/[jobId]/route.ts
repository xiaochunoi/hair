import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { finalizeExpiredGenerationTasks } from "@/lib/generation/task-runner";
import { serializeJob } from "@/lib/services/job-serializer";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { jobId } = await params;
    await finalizeExpiredGenerationTasks({ jobId, userId: user.id });
    const job = await prisma.generateJob.findFirst({
      where: { id: jobId, userId: user.id },
      include: {
        order: true,
        tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" } },
        outputs: { include: { asset: true }, orderBy: { imageNo: "asc" } }
      }
    });
    if (!job) return jsonError("生成任务不存在", 404, "JOB_NOT_FOUND");

    return Response.json(serializeJob(job));
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "读取生成任务失败";
    return jsonError(message, 500, "JOB_READ_FAILED");
  }
}
