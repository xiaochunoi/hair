import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { InsufficientGenerationEntitlementError, reserveRetryTaskCredits } from "@/lib/services/credit-service";
import { refreshJobProgress } from "@/lib/services/order-service";
import { serializeJob } from "@/lib/services/job-serializer";
import { canRetryTask } from "@/lib/domain/task-state-machine";

export async function POST(_request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { taskId } = await params;
    const task = await prisma.generateTaskItem.findUnique({ where: { id: taskId }, include: { job: { include: { order: true } } } });
    if (!task || task.job.userId !== user.id) return jsonError("子任务不存在", 404, "TASK_NOT_FOUND");
    if (task.status === "success") return jsonError("该图片已生成成功，无需重试", 409, "TASK_ALREADY_SUCCESS");
    if (task.status !== "failed") return jsonError("该图片正在生成或等待生成，暂不能重试", 409, "TASK_NOT_RETRYABLE");
    if (!canRetryTask(task)) return jsonError("该图片已达到最大重试次数，请重新生成整份报告。", 409, "TASK_RETRY_LIMIT_REACHED");

    await reserveRetryTaskCredits({ userId: user.id, orderId: task.orderId, taskId: task.id, credits: task.creditCost });

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.generateTaskItem.updateMany({
        where: { id: taskId, status: "failed", attemptCount: { lt: task.maxAttempts } },
        data: {
          status: "retrying",
          stage: "not_started",
          nextRunAt: new Date(),
          lastErrorCode: null,
          lastErrorMessage: null,
          lastErrorAt: null,
          lockedBy: null,
          lockedAt: null,
          lockExpiresAt: null,
          completedAt: null
        }
      });
      if (result.count !== 1) return result;
      await tx.order.update({ where: { id: task.orderId }, data: { creditFinalizedAt: null } });
      return result;
    });
    if (updated.count !== 1) return jsonError("该图片状态已变化，请刷新后重试", 409, "TASK_STATE_CHANGED");

    await refreshJobProgress(task.jobId);
    const job = await prisma.generateJob.findUniqueOrThrow({
      where: { id: task.jobId },
      include: {
        order: true,
        tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" } },
        outputs: { include: { asset: true }, orderBy: { imageNo: "asc" } }
      }
    });
    return Response.json(serializeJob(job));
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (error instanceof InsufficientGenerationEntitlementError) return jsonError(error.message, 402, "INSUFFICIENT_GENERATION_PACKAGE");
    const message = error instanceof Error ? error.message : "重试失败";
    return jsonError(message, 500, "RETRY_FAILED");
  }
}
