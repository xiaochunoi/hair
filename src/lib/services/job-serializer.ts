import type { Asset, GenerateJob, GenerateTaskItem, GenerationOutput, Order } from "@prisma/client";
import { publicAssetUrl } from "@/lib/http";
import { readStylingGender } from "@/lib/domain/styling-gender";
import { isGeneratedAssetExpired, publicGeneratedAssetExpiresAt } from "@/lib/services/generated-asset-retention";

type JobWithRelations = GenerateJob & {
  order?: Order;
  tasks: Array<GenerateTaskItem & { outputAsset: Asset | null }>;
  outputs: Array<GenerationOutput & { asset: Asset }>;
};

export function serializeJob(job: JobWithRelations) {
  return {
    ...job,
    stylingGender: readStylingGender(job.tasks[0]?.inputJson),
    tasks: job.tasks.map((task) => serializeTask(task)),
    outputs: job.outputs.map((output) => serializeOutput(output)),
    runState: getJobRunState(job)
  };
}

export function serializeTask(task: GenerateTaskItem & { outputAsset: Asset | null }) {
  const asset = task.outputAsset;
  const expired = isExpired(asset);
  return {
    ...task,
    outputUrl: asset && !expired ? publicAssetUrl(asset.id) : null,
    outputExpired: Boolean(asset && expired),
    assetExpiresAt: asset ? publicGeneratedAssetExpiresAt(asset) : null
  };
}

export function serializeOutput(output: GenerationOutput & { asset: Asset }) {
  const expired = isExpired(output.asset);
  return {
    ...output,
    url: expired ? null : publicAssetUrl(output.assetId),
    outputExpired: expired,
    assetExpiresAt: publicGeneratedAssetExpiresAt(output.asset)
  };
}

export function getJobRunState(job: Pick<GenerateJob, "status" | "totalTasks"> & { tasks: Array<Pick<GenerateTaskItem, "status" | "nextRunAt">> }) {
  const totalCount = job.totalTasks || job.tasks.length;
  const generatedCount = job.tasks.filter((task) => task.status === "success").length;
  const pendingTasks = job.tasks.filter((task) => task.status === "pending");
  const retryingTasks = job.tasks.filter((task) => task.status === "retrying");
  const processingCount = job.tasks.filter((task) => task.status === "processing").length;
  const blockedCount = job.tasks.filter((task) => task.status === "blocked").length;
  const failedCount = job.tasks.filter((task) => task.status === "failed").length;
  const activeCount = pendingTasks.length + retryingTasks.length + processingCount + blockedCount;
  const isCompleted = job.status === "completed" || job.status === "success" || (totalCount > 0 && generatedCount === totalCount);
  const isTerminal = isCompleted || job.status === "closed" || (failedCount > 0 && activeCount === 0);
  const runnableTasks = [...pendingTasks, ...retryingTasks];
  const datedNextRuns = runnableTasks
    .map((task) => task.nextRunAt)
    .filter((value): value is Date => value instanceof Date)
    .sort((a, b) => a.getTime() - b.getTime());

  return {
    generatedCount,
    totalCount,
    remainingCount: Math.max(0, totalCount - generatedCount),
    pendingCount: pendingTasks.length,
    retryingCount: retryingTasks.length,
    processingCount,
    failedCount,
    blockedCount,
    hasInFlightTask: processingCount > 0,
    canContinue: !isTerminal && processingCount === 0 && runnableTasks.length > 0,
    nextRunAt: datedNextRuns[0] ?? null,
    isTerminal
  };
}

export function isExpired(asset?: Pick<Asset, "createdAt" | "expiresAt"> | null) {
  return Boolean(asset && isGeneratedAssetExpired(asset));
}
