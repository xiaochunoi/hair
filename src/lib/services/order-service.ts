import { AssetKind, AssetStatus, JobStatus, OrderStatus, PaymentStatus, TaskStage, TaskStatus, type Asset } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PACKAGE_CREDIT_COST, IMAGE_CREDIT_COST } from "@/lib/billing/packages";
import { REPORT_TASKS, SOURCE_PHOTO_KINDS, type SourcePhotoKind } from "@/lib/domain/status";
import { aggregateJobStatus } from "@/lib/domain/job-progress";
import { refundOrderUnusedCredits, reserveGenerationCredits } from "@/lib/services/credit-service";
import { classifySourceAssets, selectPrimaryAssets, type ClassifiedSourceAsset } from "@/lib/vision/photo-classifier";
import { extensionFromMime } from "@/lib/storage/local-storage";
import { putObject } from "@/lib/storage";
import type { StylingGender } from "@/lib/domain/styling-gender";

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

type SourceAssetInput = {
  assetId: string;
  originalIndex: number;
  inferredRole: string;
  confidence: number;
  reason: string;
};

export class ActiveGenerationError extends Error {
  constructor() {
    super("已有报告正在生成，请等待当前任务完成后再创建新的报告。");
    this.name = "ActiveGenerationError";
  }
}

export async function saveSourceAsset(input: {
  kind: SourcePhotoKind;
  file: File;
  userId: string;
  originalIndex?: number;
}) {
  if (!SOURCE_PHOTO_KINDS.includes(input.kind)) {
    throw new Error(`Unsupported source photo kind: ${input.kind}`);
  }
  if (!allowedImageTypes.has(input.file.type)) {
    throw new Error("仅支持 JPG、PNG、WEBP 图片");
  }
  if (input.file.size > 10 * 1024 * 1024) {
    throw new Error("单张图片不能超过 10MB");
  }

  const bytes = Buffer.from(await input.file.arrayBuffer());
  const ext = extensionFromMime(input.file.type);
  const assetId = crypto.randomUUID();
  const objectKey = `source/${input.userId}/${assetId}.${ext}`;
  const stored = await putObject(objectKey, bytes, { contentType: input.file.type });

  return prisma.asset.create({
    data: {
      id: assetId,
      ownerUserId: input.userId,
      kind: input.kind as AssetKind,
      status: AssetStatus.validated,
      storageProvider: stored.storageProvider,
      objectKey: stored.objectKey,
      originalName: input.file.name,
      mimeType: input.file.type,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      metadataJson: { uploadedVia: "mvp-local", originalIndex: input.originalIndex ?? 0 }
    }
  });
}

export async function createGenerationOrderWithPhotos(input: {
  sourceAssetIds: string[];
  userId: string;
  stylingGender?: StylingGender;
}) {
  if (input.sourceAssetIds.length !== 2) {
    throw new Error("必须上传两张照片：大头照和全身照各一张。");
  }

  const assets = await prisma.asset.findMany({
    where: { id: { in: input.sourceAssetIds }, status: AssetStatus.validated, ownerUserId: input.userId }
  });
  if (assets.length !== input.sourceAssetIds.length) {
    throw new Error("照片上传不完整，请重新上传");
  }

  const sortedAssets = sortAssetsByInputOrder(assets, input.sourceAssetIds);
  if (sortedAssets[0].kind !== SOURCE_PHOTO_KINDS[0] || sortedAssets[1].kind !== SOURCE_PHOTO_KINDS[2]) {
    throw new Error("必须上传两张照片：大头照和全身照各一张。");
  }
  const classified = normalizeUploadedPhotoRoles(await classifySourceAssets(sortedAssets));
  const primary = selectPrimaryAssets(classified);

  return createOrderWithTasks({
    sourceAssets: classified,
    headshotAssetId: primary.headshotAssetId,
    halfBodyAssetId: primary.halfBodyAssetId,
    fullBodyAssetId: primary.fullBodyAssetId,
    userId: input.userId,
    stylingGender: input.stylingGender
  });
}

function normalizeUploadedPhotoRoles(classified: ClassifiedSourceAsset[]): ClassifiedSourceAsset[] {
  return classified.map((asset, index) => ({
    ...asset,
    inferredRole: index === 0 ? "headshot" : index === 1 ? "full_body" : "reference",
    reason: index === 0 ? "按大头照上传位固定归类" : index === 1 ? "按全身照上传位固定归类" : asset.reason
  }));
}

export async function createOrderWithTasks(input: {
  sourceAssets?: SourceAssetInput[];
  headshotAssetId?: string | null;
  halfBodyAssetId?: string | null;
  fullBodyAssetId?: string | null;
  userId: string;
  stylingGender?: StylingGender;
}) {
  const orderNo = createOrderNo();
  const sourceAssetIds = input.sourceAssets?.map((asset) => asset.assetId) ?? [input.headshotAssetId, input.halfBodyAssetId, input.fullBodyAssetId].filter(Boolean) as string[];
  if (sourceAssetIds.length < 1) {
    throw new Error("请先上传至少一张照片");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "SessionUser" WHERE "id" = ${input.userId} FOR NO KEY UPDATE`;
    const activeJob = await tx.generateJob.findFirst({
      where: {
        userId: input.userId,
        status: { not: JobStatus.closed },
        tasks: { some: { status: { in: [TaskStatus.pending, TaskStatus.processing, TaskStatus.retrying, TaskStatus.blocked] } } }
      },
      select: { id: true }
    });
    if (activeJob) throw new ActiveGenerationError();

    const assets = await tx.asset.findMany({
      where: {
        id: { in: sourceAssetIds },
        status: AssetStatus.validated,
        ownerUserId: input.userId
      }
    });
    if (assets.length !== new Set(sourceAssetIds).size) {
      throw new Error("请先上传并校验照片");
    }

    const paidAt = new Date();
    const order = await tx.order.create({
      data: {
        userId: input.userId,
        orderNo,
        amountFen: 0,
        currency: "CNY",
        status: OrderStatus.paid,
        headshotAssetId: input.headshotAssetId ?? null,
        halfBodyAssetId: input.halfBodyAssetId ?? null,
        fullBodyAssetId: input.fullBodyAssetId ?? null,
        sourceAssetsJson: input.sourceAssets ?? sourceAssetIds.map((assetId, originalIndex) => ({ assetId, originalIndex, inferredRole: originalIndex === 0 ? "headshot" : "reference", confidence: 0.5, reason: "兼容旧流程" })),
        paidAt
      }
    });

    await tx.payment.create({
      data: {
        orderId: order.id,
        provider: "package",
        providerTradeNo: `PKG-${orderNo}`,
        status: PaymentStatus.paid,
        amountFen: 0,
        rawCallbackJson: { paidBy: "package-entitlement" },
        paidAt
      }
    });

    const job = await tx.generateJob.create({
      data: {
        orderId: order.id,
        userId: input.userId,
        status: "processing",
        totalTasks: REPORT_TASKS.length,
        startedAt: paidAt,
        tasks: {
          create: REPORT_TASKS.map((task) => ({
            orderId: order.id,
            imageNo: task.imageNo,
            taskType: task.taskType,
            taskName: task.taskName,
            templateId: task.templateId,
            templateVersion: task.templateVersion,
            maxAttempts: 15,
            dependencyJson: task.dependencies,
            creditCost: IMAGE_CREDIT_COST,
            inputJson: {
              stylingGender: input.stylingGender ?? "male",
              requiredAssets: task.dependencies,
              sourceAssets: input.sourceAssets ?? [],
              primaryAssets: {
                headshotAssetId: input.headshotAssetId ?? null,
                halfBodyAssetId: input.halfBodyAssetId ?? null,
                fullBodyAssetId: input.fullBodyAssetId ?? null
              }
            }
          }))
        },
        events: {
          create: { type: "created", payloadJson: { orderNo, taskCount: REPORT_TASKS.length, sourceAssets: input.sourceAssets ?? [] } }
        }
      },
      include: { tasks: true }
    });

    await reserveGenerationCredits(tx, {
      userId: input.userId,
      orderId: order.id,
      credits: PACKAGE_CREDIT_COST
    });

    const updatedOrder = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
    return { order: updatedOrder, job };
  });
}

export async function markOrderPaidAndStartJob(orderId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ include: { payments: true, jobs: { include: { tasks: true } } }, where: { id: orderId } });
    if (!order) throw new Error("订单不存在");
    if (order.status === OrderStatus.completed) throw new Error("套餐已完成，不能重复支付");

    const payment = await tx.payment.create({
      data: {
        orderId: order.id,
        provider: "mock",
        providerTradeNo: `MOCK-${order.orderNo}-${Date.now()}`,
        status: PaymentStatus.paid,
        amountFen: order.amountFen,
        rawCallbackJson: { paidBy: "mock-pay" },
        paidAt: new Date()
      }
    });

    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.paid, paidAt: new Date() }
    });

    const job = order.jobs[0]
      ? await tx.generateJob.update({ where: { id: order.jobs[0].id }, data: { status: "processing", startedAt: new Date() }, include: { tasks: true } })
      : null;

    return { order: updatedOrder, payment, job };
  });
}

export async function refreshJobProgress(jobId: string) {
  const [jobBeforeUpdate, tasks] = await Promise.all([
    prisma.generateJob.findUnique({ where: { id: jobId }, select: { status: true } }),
    prisma.generateTaskItem.findMany({ where: { jobId } })
  ]);
  const aggregate = aggregateJobStatus(tasks);
  const completed = aggregate.status === "completed";
  const terminal = aggregate.terminal;
  const closed = jobBeforeUpdate?.status === JobStatus.closed;

  const job = await prisma.generateJob.update({
    where: { id: jobId },
    data: {
      status: closed ? JobStatus.closed : aggregate.status,
      completedTasks: aggregate.completedTasks,
      failedTasks: aggregate.failedTasks,
      retryableFailedTasks: closed ? 0 : aggregate.retryableFailedTasks,
      completedAt: !closed && completed ? new Date() : null
    }
  });

  if (closed) {
    return job;
  }

  if (terminal) {
    await refundOrderUnusedCredits(job.orderId);
  }

  if (completed) {
    await prisma.order.update({ where: { id: job.orderId }, data: { status: OrderStatus.completed, completedAt: new Date() } });
  }

  return job;
}

export async function invalidateGenerationJob(input: { jobId: string; userId: string; reason?: string }) {
  const reason = input.reason ?? "用户主动取消本次生成";
  const now = new Date();

  const job = await prisma.generateJob.findFirst({
    where: { id: input.jobId, userId: input.userId },
    include: { tasks: true }
  });
  if (!job) throw new Error("生成任务不存在");

  if (job.status === JobStatus.completed || job.status === JobStatus.closed) {
    return refreshJobProgress(job.id);
  }

  await prisma.$transaction(async (tx) => {
    await tx.generateTaskItem.updateMany({
      where: {
        jobId: job.id,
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
        lastErrorMessage: reason,
        lastErrorAt: now
      }
    });

    await tx.generateJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.closed,
        retryableFailedTasks: 0,
        completedAt: null
      }
    });

    await tx.taskEvent.create({
      data: {
        jobId: job.id,
        type: "skipped",
        payloadJson: { reason, source: "user-cancelled" }
      }
    });
  });

  await refreshJobProgress(job.id);
  return refundOrderUnusedCredits(job.orderId);
}

export async function invalidateActiveGenerationJobsForUser(input: { userId: string; reason?: string }) {
  const activeJobs = await prisma.generateJob.findMany({
    where: {
      userId: input.userId,
      status: { in: [JobStatus.pending, JobStatus.processing] }
    },
    select: { id: true }
  });

  for (const job of activeJobs) {
    await invalidateGenerationJob({
      jobId: job.id,
      userId: input.userId,
      reason: input.reason ?? "用户主动取消本次生成"
    });
  }

  return { invalidatedCount: activeJobs.length };
}

function sortAssetsByInputOrder(assets: Asset[], ids: string[]) {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  return ids.map((id) => byId.get(id)).filter((asset): asset is Asset => Boolean(asset));
}

function createOrderNo() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `IMG${stamp}${suffix}`;
}
