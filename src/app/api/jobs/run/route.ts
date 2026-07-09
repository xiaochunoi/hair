import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { runDueTasks } from "@/lib/generation/task-runner";
import { getJobRunState, serializeJob } from "@/lib/services/job-serializer";

export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const body = await request.json().catch(() => ({}));
    const jobId = typeof body.jobId === "string" && body.jobId.trim() ? body.jobId.trim() : null;
    if (!jobId) return jsonError("缺少生成任务 ID", 400, "JOB_ID_REQUIRED");

    const currentJob = await prisma.generateJob.findFirst({
      where: { id: jobId, userId: user.id },
      include: { tasks: true }
    });
    if (!currentJob) return jsonError("生成任务不存在", 404, "JOB_NOT_FOUND");

    const currentRunState = getJobRunState(currentJob);
    if (currentRunState.isTerminal) {
      const job = await loadSerializedJob(jobId, user.id);
      return Response.json({ processed: 0, job, run: buildRunMeta(jobId, "completed", job.runState) });
    }

    if (currentRunState.hasInFlightTask) {
      const job = await loadSerializedJob(jobId, user.id);
      return Response.json({ processed: 0, job, run: buildRunMeta(jobId, "in_progress", job.runState) });
    }

    const processed = await runDueTasks(1, user.id, 1, jobId);
    const job = await loadSerializedJob(jobId, user.id);
    const status = job.runState.isTerminal ? "completed" : processed > 0 ? "processed" : "no_runnable_task";
    return Response.json({ processed, job, run: buildRunMeta(jobId, status, job.runState) });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "执行生成任务失败";
    return jsonError(message, 500, "RUN_JOBS_FAILED");
  }
}

async function loadSerializedJob(jobId: string, userId: string) {
  const job = await prisma.generateJob.findFirstOrThrow({
    where: { id: jobId, userId },
    include: {
      order: true,
      tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" } },
      outputs: { include: { asset: true }, orderBy: { imageNo: "asc" } }
    }
  });
  return serializeJob(job);
}

function buildRunMeta(
  jobId: string,
  status: "processed" | "completed" | "in_progress" | "no_runnable_task",
  runState: ReturnType<typeof getJobRunState>
) {
  return {
    jobId,
    status,
    effectiveLimit: 1,
    generatedCount: runState.generatedCount,
    totalCount: runState.totalCount,
    remainingCount: runState.remainingCount,
    processingCount: runState.processingCount,
    canContinue: runState.canContinue,
    nextRunAt: runState.nextRunAt
  };
}
