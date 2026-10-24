import type { GenerationState, JobDetail, Task } from "@/app/generation/types";

export type User = {
  id: string;
  email: string;
  role?: string;
  unlimitedGenerations?: boolean;
  isSuperAdmin?: boolean;
  isPartner?: boolean;
  availableGenerations?: number;
  availableCredits?: number;
  reservedCredits?: number;
};

export type JobHistoryResponse = {
  jobs: JobDetail[];
};

export type UploadSlotKey = "head" | "full";

export type UploadSlot = {
  key: UploadSlotKey;
  title: string;
  description: string;
  file: File | null;
};

export type UploadSlotPreview = UploadSlot & { url: string | null };

export type DisplayTaskProgress = { percent: number; label: string; showProgress: boolean };

export const maxPhotos = 2;

export const uploadSlotMeta = [
  { key: "head", title: "大头照", description: "用于五官、发型、眼镜、妆容分析。" },
  { key: "full", title: "全身照", description: "用于身材比例、穿搭风格分析。" }
] as const;

export const reportTemplates = [
  {
    title: "五官分析",
    taskTitle: "五官美学分析图",
    description: "脸型五官 / 三庭五眼 / 骨相特点 / 气质分析",
    detail: "根据五官提示词，生成个人五官、脸型、骨相与气质美学分析。"
  },
  {
    title: "发型设计推荐",
    taskTitle: "发型设计推荐图",
    description: "脸型适配 / 发际线 / 发量层次 / 发型方案",
    detail: "根据发型提示词，生成适合用户脸型、头型、发际线、发量和气质的发型设计方案。"
  },
  {
    title: "眼镜适配分析",
    taskTitle: "眼镜适配分析图",
    description: "镜框形状 / 材质颜色 / 眉眼鼻梁 / 避雷款式",
    detail: "根据眼镜提示词，生成镜框形状、材质颜色、眉眼鼻梁适配和避雷款式分析。"
  },
  {
    title: "妆容设计推荐",
    taskTitle: "妆容设计推荐图",
    description: "肤色气质 / 五官修饰 / 妆容风格 / 气色提升",
    detail: "根据妆容提示词，生成适配肤色、五官比例、眉眼唇特点和日常场景的妆容设计方案。"
  },
  {
    title: "穿搭风格探索",
    taskTitle: "穿搭风格探索图",
    description: "身材比例 / 风格路线 / 服装配饰 / 场景搭配",
    detail: "根据穿搭提示词，生成身材比例、风格路线、服装配饰和场景搭配分析。"
  }
];

export const initialPhotoSlots = (): UploadSlot[] => uploadSlotMeta.map((slot) => ({ ...slot, file: null }));

export function getMemoryJobStatus(job: JobDetail) {
  if (job.status === "completed") return { className: "done", label: "已完成" };
  if (job.status === "partial_failed") return { className: "fail", label: "部分完成" };
  if (job.status === "processing" || job.status === "pending") return { className: "running", label: "生成中" };
  if (job.status === "closed") return { className: "pending", label: "已取消" };
  return { className: "pending", label: job.status };
}

export function isRetryableTask(task: Task | undefined) {
  return Boolean(
    task?.status === "failed" &&
    !["INVALID_PROMPT", "CONTENT_REJECTED", "BAD_SOURCE_IMAGE", "TEMPLATE_ERROR"].includes(task.lastErrorCode ?? "")
  );
}

export function getUserFacingTaskError(task: Task) {
  const retryable = isRetryableTask(task);
  if (task.status === "retrying" && task.nextRunAt) return `服务暂时繁忙，系统将在 ${formatDateTime(task.nextRunAt)} 自动重试。您可关闭页面，稍后回来查看。`;
  if (task.lastErrorCode === "TIMEOUT") return retryable ? "本张生成超时，系统将自动重试。" : "本张生成超时，请联系客服处理。";
  if (task.status === "retrying") return "已安排自动重试，正在等待生成。";
  if (task.status === "failed") return retryable ? "本张生成暂时失败，可点击重试立即再试。" : "本张图片暂时无法生成，请联系客服处理。";
  if (task.stage === "model_request_failed") return "正在生成中，请稍后查看结果。";
  return task.lastErrorMessage ?? "生成暂时中断，系统将自动继续处理。";
}

export function getDisplayTaskName(task: Pick<Task, "imageNo" | "taskName">) {
  return task.imageNo === 1 ? "五官美学分析图" : task.taskName;
}

export function getReportFileName(task: Task) {
  const extension = task.outputAsset?.mimeType?.split("/")[1]?.replace("jpeg", "jpg") || "png";
  const safeName = getDisplayTaskName(task).replace(/[\\/:*?"<>|]/g, "_");
  return `${String(task.imageNo).padStart(2, "0")}_${safeName}.${extension}`;
}

export function getVisualTaskStatus(task: Task | undefined, isGeneratingJob: boolean) {
  if (task?.status === "success") return { className: "done", label: "已完成" };
  if (task?.status === "failed") return { className: "fail", label: task.lastErrorCode === "TIMEOUT" ? "已停止" : "失败" };
  if (!task) return { className: "pending", label: "等待中" };
  if (task.status === "blocked") return { className: "pending", label: "等待前置" };
  if (task.status === "pending") return { className: "pending", label: "队列中" };
  if (task?.status === "retrying") return { className: "pending", label: task.nextRunAt ? "等待自动重试" : "自动重试中" };
  if (task.status === "processing") return { className: "running", label: "生成中" };
  if (isGeneratingJob) return { className: "running", label: "生成中" };
  return { className: "pending", label: "等待中" };
}

export function getDisplayTaskProgress({
  task,
  index,
  jobId,
  isGeneratingJob,
  visualTaskProgress
}: {
  task?: Task;
  index: number;
  jobId?: string;
  isGeneratingJob: boolean;
  visualTaskProgress: Record<string, number>;
}): DisplayTaskProgress {
  if (task?.status === "success") return { percent: 100, label: "生成完成", showProgress: true };
  if (task?.status === "failed") return { percent: 0, label: task.lastErrorCode === "TIMEOUT" ? "已停止" : "生成失败", showProgress: false };
  const backend = getBackendTaskProgress(task);
  if (!isGeneratingJob) return { percent: 0, label: backend.label, showProgress: false };
  if (!isVisuallyAdvancingTask(task)) return { percent: backend.percent, label: backend.label, showProgress: true };

  const key = getVisualProgressKey(jobId, index, task);
  const fallback = Math.max(1, getBackendTaskProgress(task).percent);
  const percent = Math.min(99, Math.max(1, Math.round(visualTaskProgress[key] ?? fallback)));
  return { percent, label: getGeneratingProgressLabel(percent, task), showProgress: true };
}

export function getJobDisplayPercent(job: JobDetail, taskProgressList: DisplayTaskProgress[]) {
  if (job.status === "completed") return 100;
  if (job.failedTasks > 0 && isTerminalJob(job)) {
    return Math.round((job.completedTasks / Math.max(1, job.totalTasks || reportTemplates.length)) * 100);
  }
  if (!isTerminalJob(job) && taskProgressList.length > 0) {
    const average = taskProgressList.reduce((sum, task) => sum + task.percent, 0) / taskProgressList.length;
    return Math.min(99, Math.max(1, Math.round(average)));
  }
  return Math.round((job.completedTasks / Math.max(1, job.totalTasks || reportTemplates.length)) * 100);
}

export function buildInitialVisualProgress(job: JobDetail, current: Record<string, number>) {
  const tasks = [...job.tasks].sort((a, b) => a.imageNo - b.imageNo);
  const next: Record<string, number> = {};

  reportTemplates.forEach((_, index) => {
    const task = tasks[index];
    const key = getVisualProgressKey(job.id, index, task);
    if (task?.status === "success") {
      next[key] = 100;
      return;
    }
    if (task?.status === "failed") {
      next[key] = 100;
      return;
    }
    next[key] = Math.min(99, Math.max(current[key] ?? 1, getBackendTaskProgress(task).percent, 1));
  });

  return next;
}

export function getVisualProgressKey(jobId: string | undefined, index: number, task?: Task) {
  return `${jobId ?? "new-job"}:${task?.id ?? `task-${index}`}`;
}

export function isVisuallyAdvancingTask(task?: Task) {
  return task?.status === "processing";
}

export function getGeneratingProgressLabel(percent: number, task?: Task) {
  if (task?.status === "retrying") return "系统已安排自动重试，请稍后查看结果。";
  if (percent < 18) return "排队准备中";
  if (percent < 42) return "分析照片中";
  if (percent < 68) return "AI 生成中";
  if (percent < 88) return "生成报告图";
  if (percent < 99) return "保存高清图";
  return "等待生成结果";
}

export function shallowEqualProgress(a: Record<string, number>, b: Record<string, number>) {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  return aKeys.length === bKeys.length && aKeys.every((key) => a[key] === b[key]);
}

export function getBackendTaskProgress(task?: Task) {
  if (!task) return { percent: 0, label: "排队等待" };
  if (task.status === "success") return { percent: 100, label: "生成完成" };
  if (task.status === "failed") return { percent: 100, label: task.lastErrorCode === "TIMEOUT" ? "已停止" : "生成失败" };
  if (task.status === "blocked") return { percent: 12, label: "等待前置报告" };
  if (task.status === "retrying") return { percent: 8, label: task.nextRunAt ? "等待系统自动重试" : "自动重试中" };
  if (task.status === "pending") return { percent: 8, label: "队列中" };

  const stageProgress: Record<string, { percent: number; label: string }> = {
    not_started: { percent: 8, label: "队列中" },
    template_loaded: { percent: 28, label: "读取提示词" },
    prompt_render_failed: { percent: 42, label: "整理提示词" },
    model_request_failed: { percent: 58, label: "AI 生成中" },
    image_generate_failed: { percent: 76, label: "生成图片" },
    image_save_failed: { percent: 90, label: "保存报告" },
    dependency_blocked: { percent: 12, label: "等待前置报告" },
    completed: { percent: 100, label: "生成完成" }
  };

  return stageProgress[task.stage] ?? { percent: 36, label: "生成中" };
}

export function getProgressTitle(job: JobDetail | null, generationState: GenerationState) {
  if (!job) return "等待开始生成";
  if (job.status === "completed") return "全部生成完成";
  if (job.status === "closed") return "本次生成已取消";
  if (job.failedTasks > 0 && isTerminalJob(job)) return "部分图片未成功";
  if (generationState === "running" || generationState === "waiting_inflight" || generationState === "submitting") return "持续生成报告";
  if (generationState === "interrupted") return "生成中";
  if (generationState === "error") return "生成遇到错误";
  return "等待开始生成";
}

export function getGenerateButtonText({ activeJob, loading, generationState }: { activeJob: JobDetail | null; loading: boolean; generationState: GenerationState }) {
  if (loading || generationState === "submitting") return "提交中...";
  if (generationState === "running" || generationState === "waiting_inflight") return "生成中";
  if (activeJob && isTerminalJob(activeJob)) return "再次生成";
  return "开始生成报告";
}

export function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function getRemainingMs(assetExpiresAt?: string | null, now = Date.now()) {
  if (!assetExpiresAt) return null;
  const expiresAt = new Date(assetExpiresAt).getTime();
  if (Number.isNaN(expiresAt)) return null;
  return Math.max(0, expiresAt - now);
}

export function formatRemainingTime(ms: number) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}小时${String(minutes).padStart(2, "0")}分${String(seconds).padStart(2, "0")}秒`;
  return `${minutes}分${String(seconds).padStart(2, "0")}秒`;
}

export function getTaskExpiryLabel(task: Task | undefined, now: number) {
  if (!task?.assetExpiresAt) return "";
  const remainingMs = getRemainingMs(task.assetExpiresAt, now);
  if (remainingMs === null) return "";
  if (task.outputExpired || remainingMs <= 0) return "图片已过期，无法预览或下载";
  return `剩余 ${formatRemainingTime(remainingMs)}，到期后将自动删除，请及时下载`;
}

export function isTerminalJob(job: JobDetail) {
  return isCompletedJob(job) || job.status === "closed" || (job.failedTasks > 0 && !job.tasks.some((task) => task.status === "pending" || task.status === "processing" || task.status === "retrying" || task.status === "blocked"));
}

export function isCompletedJob(job: JobDetail) {
  return job.status === "completed";
}
