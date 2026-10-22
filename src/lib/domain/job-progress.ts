import type { GenerateTaskItem, JobStatus, TaskStatus } from "@prisma/client";

export function aggregateJobStatus(tasks: Pick<GenerateTaskItem, "status" | "lastErrorCode">[]): {
  status: JobStatus;
  completedTasks: number;
  failedTasks: number;
  retryableFailedTasks: number;
  terminal: boolean;
} {
  const completedTasks = tasks.filter((task) => task.status === "success").length;
  const failedTasks = tasks.filter((task) => task.status === "failed").length;
  const retryableFailedTasks = tasks.filter((task) => task.status === "failed" && !["INVALID_PROMPT", "CONTENT_REJECTED", "BAD_SOURCE_IMAGE", "TEMPLATE_ERROR"].includes(task.lastErrorCode ?? "")).length;
  const activeTasks = tasks.filter((task) => ["pending", "processing", "retrying", "blocked"].includes(task.status)).length;

  if (tasks.length > 0 && completedTasks === tasks.length) {
    return { status: "completed", completedTasks, failedTasks, retryableFailedTasks: 0, terminal: true };
  }
  if (activeTasks > 0) {
    return { status: "processing", completedTasks, failedTasks, retryableFailedTasks, terminal: false };
  }
  if (failedTasks > 0) {
    return { status: "partial_failed", completedTasks, failedTasks, retryableFailedTasks, terminal: true };
  }
  return { status: "pending", completedTasks, failedTasks, retryableFailedTasks, terminal: false };
}

export function userFriendlyTaskStatus(status: TaskStatus) {
  const labels: Record<TaskStatus, string> = {
    pending: "待生成",
    processing: "生成中",
    success: "已完成",
    failed: "生成失败",
    retrying: "重试中",
    blocked: "等待前置任务",
    skipped: "已跳过"
  };
  return labels[status];
}
