import { AssetKind, AssetStatus, JobStatus, TaskStage, TaskStatus, type Asset, type GenerateTaskItem, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { areDependenciesSatisfied, getBlockingDependencies } from "@/lib/domain/dependencies";
import { canRunTask } from "@/lib/domain/task-state-machine";
import { classifyUnknownError, getNextRetryPlan, retryBatchAttempts } from "@/lib/domain/retry-policy";
import { buildMockPng, buildRenderedPrompt, selectSourceAssetIdsForTask } from "@/lib/generation/prompt";
import { generateReportImage } from "@/lib/generation/openai-image-provider";
import { loadTaskReferenceImages } from "@/lib/generation/task-reference-images";
import { captureTaskCredits } from "@/lib/services/credit-service";
import { refreshJobProgress } from "@/lib/services/order-service";
import { generatedAssetExpiresAt } from "@/lib/services/generated-asset-retention";
import { putObject } from "@/lib/storage";
import { loadReportTemplate } from "@/lib/templates/report-template";
import { readStylingGender } from "@/lib/domain/styling-gender";

const workerId = `worker-${process.pid}-${Date.now()}`;
const defaultTaskTimeoutMs = 5 * 60_000;
const lockBufferMs = 60_000;

export async function runDueTasks(limit = 5, userId?: string, concurrency = Number(process.env.WORKER_CONCURRENCY ?? 1), jobId?: string) {
  await finalizeExpiredGenerationTasks({ userId, jobId });

  const dueTasks = await prisma.generateTaskItem.findMany({
    where: {
      ...(jobId ? { jobId } : {}),
      status: { in: [TaskStatus.pending, TaskStatus.retrying] },
      OR: [{ nextRunAt: null }, { nextRunAt: { lte: new Date() } }],
      job: {
        userId: userId ? userId : { not: null },
        status: { not: JobStatus.closed }
      }
    },
    orderBy: [{ createdAt: "asc" }, { imageNo: "asc" }],
    take: limit,
    include: { job: true }
  });

  let processed = 0;
  const runnableTasks = dueTasks.filter((task) => canRunTask(task));
  const safeConcurrency = Math.max(1, Math.min(Math.floor(concurrency) || 1, limit));

  for (let index = 0; index < runnableTasks.length; index += safeConcurrency) {
    const batch = runnableTasks.slice(index, index + safeConcurrency);
    const results = await Promise.allSettled(batch.map((task) => runTask(task.id, userId)));
    processed += results.filter((result) => result.status === "fulfilled" && Boolean(result.value)).length;
    for (const result of results) {
      if (result.status === "rejected") {
        console.error("[report-worker] task failed before it could be recorded", result.reason);
      }
    }
  }

  return processed;
}

export async function finalizeExpiredGenerationTasks(input: { jobId?: string; userId?: string } = {}) {
  const now = new Date();
  const config = getTaskRuntimeConfig();
  const expiredBefore = new Date(now.getTime() - config.taskTimeoutMs);
  const expiredTasks = await prisma.generateTaskItem.findMany({
    where: {
      status: { in: [TaskStatus.processing] },
      outputAssetId: null,
      AND: [
        { OR: [{ startedAt: { lte: expiredBefore } }, { lockedAt: { lte: expiredBefore } }] },
        { OR: [{ lockExpiresAt: null }, { lockExpiresAt: { lte: now } }] }
      ],
      ...(input.jobId ? { jobId: input.jobId } : {}),
      job: { userId: input.userId ? input.userId : { not: null } }
    },
    select: { id: true, jobId: true, status: true, attemptCount: true, maxAttempts: true }
  });

  const touchedJobIds = new Set<string>();
  for (const task of expiredTasks) {
    const retryPlan = getNextRetryPlan({ ...task, retryRound: await getRetryRound(task.id) }, "TIMEOUT", now);
    const timeoutMessage = retryPlan?.delayMinutes
      ? `${config.timeoutStoppedMessage}。服务暂时繁忙，将在 ${retryPlan.delayMinutes} 分钟后自动重试。`
      : config.timeoutStoppedMessage;
    const updated = await prisma.generateTaskItem.updateMany({
      where: {
        id: task.id,
        status: TaskStatus.processing,
        outputAssetId: null
      },
      data: {
        status: retryPlan ? TaskStatus.retrying : TaskStatus.failed,
        stage: TaskStage.model_request_failed,
        ...(retryPlan
          ? {
              nextRunAt: retryPlan.nextRunAt,
              attemptCount: retryPlan.resetAttemptCount ? 0 : undefined
            }
          : { nextRunAt: null, completedAt: new Date() }),
        lastErrorCode: "TIMEOUT",
        lastErrorMessage: timeoutMessage,
        lastErrorAt: now,
        lockedBy: null,
        lockedAt: null,
        lockExpiresAt: null
      }
    });
    if (updated.count !== 1) continue;

    touchedJobIds.add(task.jobId);
    await prisma.generationRetryLog.create({
      data: {
        taskId: task.id,
        fromStatus: String(task.status),
        toStatus: retryPlan ? "retrying" : "failed",
        attemptNo: task.attemptCount,
        reasonCode: "TIMEOUT",
        reasonMessage: timeoutMessage
      }
    });
    await prisma.taskEvent.create({
      data: {
        jobId: task.jobId,
        taskId: task.id,
        type: retryPlan ? "retry_scheduled" : "failed",
        payloadJson: {
          code: "TIMEOUT",
          message: timeoutMessage,
          source: "deadline-finalizer",
          retryRound: retryPlan?.retryRound ?? null,
          nextRunAt: retryPlan?.nextRunAt.toISOString() ?? null
        }
      }
    });
  }

  for (const jobId of touchedJobIds) {
    await refreshJobProgress(jobId);
  }

  return expiredTasks.length;
}

export async function runTask(taskId: string, userId?: string) {
  const current = await prisma.generateTaskItem.findUnique({
    where: { id: taskId },
    include: {
      job: { include: { order: { include: { headshotAsset: true, halfBodyAsset: true, fullBodyAsset: true } } } }
    }
  });
  if (!current) throw new Error("任务不存在");
  if (userId && current.job.userId !== userId) throw new Error("任务不存在");
  if (!current.job.userId) throw new Error("任务缺少用户信息");
  if (current.job.status === JobStatus.closed) return current;
  if (!canRunTask(current)) return current;

  const siblings = await prisma.generateTaskItem.findMany({ where: { jobId: current.jobId } });
  if (!areDependenciesSatisfied(current, siblings)) {
    const blocking = getBlockingDependencies(current, siblings);
    await prisma.generateTaskItem.update({
      where: { id: current.id },
      data: {
        status: TaskStatus.blocked,
        stage: TaskStage.dependency_blocked,
        lastErrorMessage: `等待前置图片：${blocking.join(",")}`,
        lockedBy: null,
        lockedAt: null,
        lockExpiresAt: null
      }
    });
    await prisma.taskEvent.create({ data: { jobId: current.jobId, taskId: current.id, type: "dependency_blocked", payloadJson: { blocking } } });
    await refreshJobProgress(current.jobId);
    return current;
  }

  const claimed = await claimTask(current, userId);
  if (!claimed) {
    return prisma.generateTaskItem.findUnique({ where: { id: taskId } });
  }

  const task = await prisma.generateTaskItem.findUnique({
    where: { id: taskId },
    include: {
      job: { include: { order: { include: { headshotAsset: true, halfBodyAsset: true, fullBodyAsset: true } } } }
    }
  });
  if (!task) throw new Error("任务不存在");
  if (!task.job.userId) throw new Error("任务缺少用户信息");
  const config = getTaskRuntimeConfig();

  try {
    await prisma.taskEvent.create({ data: { jobId: task.jobId, taskId: task.id, type: "started", payloadJson: { workerId } } });

    const stylingGender = readStylingGender(task.inputJson);
    const template = await loadReportTemplate(task.taskType, stylingGender);
    await prisma.taskEvent.create({ data: { jobId: task.jobId, taskId: task.id, type: "template_loaded", payloadJson: { templateId: template.template_id } } });

    const sourceAssetIds = selectSourceAssetIdsForTask(task.taskType, task.job.order);
    const sourceAssets = await loadAssetsInOrder(sourceAssetIds, task.job.userId);
    if (sourceAssets.length === 0) throw new Error("缺少源照片资产，无法生成报告图");
    const referenceImages = await loadTaskReferenceImages(task.taskType, stylingGender);

    const renderedPrompt = buildRenderedPrompt(template, task.job.order, sourceAssets, []);

    await prisma.generateTaskItem.update({ where: { id: task.id }, data: { stage: TaskStage.model_request_failed, renderedPromptJson: renderedPrompt } });
    await prisma.taskEvent.create({ data: { jobId: task.jobId, taskId: task.id, type: "prompt_rendered", payloadJson: { imageNo: task.imageNo } } });

    const generated = await generateImageWithTimeout({
      prompt: renderedPrompt,
      template,
      sourceAssets,
      referenceImages
    }, config.taskTimeoutMs);
    const image = generated ?? {
      bytes: buildMockPng(template, task.job.order),
      mimeType: "image/png",
      extension: "png",
      providerMetadata: { mockPreview: true }
    };

    if (await isJobClosed(task.jobId)) {
      await markTaskSkippedAfterJobClosed(task.id);
      return prisma.generateTaskItem.findUnique({ where: { id: taskId } });
    }

    await prisma.taskEvent.create({ data: { jobId: task.jobId, taskId: task.id, type: "provider_succeeded", payloadJson: toPrismaJson(image.providerMetadata) } });

    await prisma.generateTaskItem.update({ where: { id: task.id }, data: { stage: TaskStage.image_save_failed } });
    const objectKey = `generated/${task.job.userId}/${task.jobId}/${String(task.imageNo).padStart(2, "0")}_${task.taskType}.${image.extension}`;
    const stored = await putObject(objectKey, image.bytes, { contentType: image.mimeType });
    const expiresAt = generatedAssetExpiresAt();

    const asset = await prisma.asset.create({
      data: {
        ownerUserId: task.job.userId,
        kind: AssetKind.generated_report_image,
        status: AssetStatus.generated,
        storageProvider: stored.storageProvider,
        objectKey: stored.objectKey,
        originalName: `${task.taskName}.${image.extension}`,
        mimeType: image.mimeType,
        sizeBytes: stored.sizeBytes,
        width: template.output_config.width,
        height: template.output_config.height,
        sha256: stored.sha256,
        expiresAt,
        metadataJson: { taskId: task.id, imageNo: task.imageNo, templateId: template.template_id, provider: toPrismaJson(image.providerMetadata) }
      }
    });

    await prisma.generationOutput.upsert({
      where: { jobId_imageNo: { jobId: task.jobId, imageNo: task.imageNo } },
      create: { jobId: task.jobId, taskId: task.id, assetId: asset.id, imageNo: task.imageNo },
      update: { assetId: asset.id, taskId: task.id }
    });

    await prisma.generateTaskItem.update({
      where: { id: task.id },
      data: {
        status: TaskStatus.success,
        stage: TaskStage.completed,
        outputAssetId: asset.id,
        completedAt: new Date(),
        lockedBy: null,
        lockedAt: null,
        lockExpiresAt: null
      }
    });
    await captureTaskCredits({ userId: task.job.userId, orderId: task.orderId, taskId: task.id, credits: task.creditCost });
    await prisma.taskEvent.create({ data: { jobId: task.jobId, taskId: task.id, type: "succeeded", payloadJson: { assetId: asset.id, mimeType: image.mimeType } } });

    await unblockReadySiblings(task.jobId);
    await refreshJobProgress(task.jobId);
  } catch (error) {
    if (await isJobClosed(task.jobId)) {
      await markTaskSkippedAfterJobClosed(task.id);
      return prisma.generateTaskItem.findUnique({ where: { id: taskId } });
    }

    const latest = await prisma.generateTaskItem.findUniqueOrThrow({
      where: { id: task.id },
      select: { attemptCount: true, maxAttempts: true }
    });
    const classified = classifyUnknownError(error);
    const retryPlan = getNextRetryPlan({ ...latest, retryRound: await getRetryRound(task.id) }, classified.code);
    await prisma.taskEvent.create({ data: { jobId: task.jobId, taskId: task.id, type: "provider_failed", payloadJson: classified } });
    const lastErrorMessage = classified.code === "TIMEOUT" ? config.timeoutStoppedMessage : classified.message;
    const retryMessage = retryPlan?.delayMinutes
      ? `${lastErrorMessage}。服务暂时繁忙，将在 ${retryPlan.delayMinutes} 分钟后自动重试。`
      : lastErrorMessage;
    await prisma.generateTaskItem.update({
      where: { id: task.id },
      data: {
        status: retryPlan ? TaskStatus.retrying : TaskStatus.failed,
        stage: classified.code === "TEMPLATE_ERROR" ? TaskStage.template_load_failed : TaskStage.model_request_failed,
        ...(retryPlan
          ? {
              nextRunAt: retryPlan.nextRunAt,
              attemptCount: retryPlan.resetAttemptCount ? 0 : undefined
            }
          : { nextRunAt: null, completedAt: new Date() }),
        lastErrorCode: classified.code,
        lastErrorMessage: retryMessage,
        lastErrorAt: new Date(),
        lockedBy: null,
        lockedAt: null,
        lockExpiresAt: null
      }
    });
    await prisma.generationRetryLog.create({
      data: {
        taskId: task.id,
        fromStatus: String(task.status),
        toStatus: retryPlan ? "retrying" : "failed",
        attemptNo: latest.attemptCount,
        reasonCode: classified.code,
        reasonMessage: retryMessage
      }
    });
    await prisma.taskEvent.create({
      data: {
        jobId: task.jobId,
        taskId: task.id,
        type: retryPlan ? "retry_scheduled" : "failed",
        payloadJson: { ...classified, message: retryMessage, retryRound: retryPlan?.retryRound ?? null, nextRunAt: retryPlan?.nextRunAt.toISOString() ?? null }
      }
    });
    await refreshJobProgress(task.jobId);
  }

  return prisma.generateTaskItem.findUnique({ where: { id: taskId } });
}

async function getRetryRound(taskId: string) {
  return prisma.generationRetryLog.count({
    where: {
      taskId,
      toStatus: "retrying",
      attemptNo: { gte: retryBatchAttempts }
    }
  });
}

async function loadAssetsInOrder(assetIds: string[], userId: string) {
  const uniqueIds = [...new Set(assetIds)];
  if (uniqueIds.length === 0) return [];
  const assets = await prisma.asset.findMany({ where: { id: { in: uniqueIds }, ownerUserId: userId } });
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  return uniqueIds.map((assetId) => byId.get(assetId)).filter((asset): asset is Asset => Boolean(asset));
}

async function claimTask(task: Pick<GenerateTaskItem, "id" | "status" | "attemptCount" | "maxAttempts">, userId?: string) {
  const now = new Date();
  const config = getTaskRuntimeConfig();
  const result = await prisma.generateTaskItem.updateMany({
    where: {
      id: task.id,
      status: { in: [TaskStatus.pending, TaskStatus.retrying] },
      OR: [{ nextRunAt: null }, { nextRunAt: { lte: now } }],
      AND: [{ OR: [{ lockExpiresAt: null }, { lockExpiresAt: { lte: now } }] }],
      ...(userId ? { job: { userId, status: { not: JobStatus.closed } } } : { job: { status: { not: JobStatus.closed } } })
    },
    data: {
      status: TaskStatus.processing,
      stage: TaskStage.template_loaded,
      lockedBy: workerId,
      lockedAt: now,
      lockExpiresAt: new Date(now.getTime() + config.taskLockMs),
      startedAt: now,
      attemptCount: { increment: 1 },
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null
    }
  });
  return result.count === 1;
}

function toPrismaJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

function getTaskRuntimeConfig() {
  const taskTimeoutMs = parsePositiveInt(process.env.IMAGE_TASK_TIMEOUT_MS, defaultTaskTimeoutMs);
  const timeoutMinutes = Math.max(1, Math.round(taskTimeoutMs / 60_000));
  return {
    taskTimeoutMs,
    taskLockMs: taskTimeoutMs + lockBufferMs,
    timeoutStoppedMessage: `单张超过 ${timeoutMinutes} 分钟未出图，已停止本次调用，系统将自动继续尝试。`
  };
}

function parsePositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

class TaskTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`timeout: 单张图片生成超过 ${Math.round(timeoutMs / 1000)} 秒未返回结果`);
    this.name = "TaskTimeoutError";
  }
}

type GenerateReportImageInput = Parameters<typeof generateReportImage>[0];

async function generateImageWithTimeout(input: Omit<GenerateReportImageInput, "signal">, timeoutMs = getTaskRuntimeConfig().taskTimeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await generateReportImage({ ...input, signal: controller.signal });
  } catch (error) {
    if (timedOut || (error instanceof Error && error.name === "AbortError")) {
      throw new TaskTimeoutError(timeoutMs);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function isJobClosed(jobId: string) {
  const job = await prisma.generateJob.findUnique({ where: { id: jobId }, select: { status: true } });
  return job?.status === JobStatus.closed;
}

async function markTaskSkippedAfterJobClosed(taskId: string) {
  await prisma.generateTaskItem.updateMany({
    where: {
      id: taskId,
      status: { notIn: [TaskStatus.success, TaskStatus.skipped] }
    },
    data: {
      status: TaskStatus.skipped,
      stage: TaskStage.completed,
      nextRunAt: null,
      lockedBy: null,
      lockedAt: null,
      lockExpiresAt: null,
      lastErrorCode: "JOB_INVALIDATED",
      lastErrorMessage: "任务已由用户主动取消",
      lastErrorAt: new Date()
    }
  });
}

async function unblockReadySiblings(jobId: string) {
  const siblings = await prisma.generateTaskItem.findMany({ where: { jobId } });
  for (const sibling of siblings) {
    if (sibling.status === TaskStatus.blocked && areDependenciesSatisfied(sibling, siblings)) {
      await prisma.generateTaskItem.update({ where: { id: sibling.id }, data: { status: TaskStatus.pending, stage: TaskStage.not_started } });
      await prisma.taskEvent.create({ data: { jobId, taskId: sibling.id, type: "dependency_ready", payloadJson: { imageNo: sibling.imageNo } } });
    }
  }
}
