import type { GenerateTaskItem, TaskStatus } from "@prisma/client";

const allowedTransitions: Record<TaskStatus, TaskStatus[]> = {
  pending: ["processing", "blocked", "skipped", "failed"],
  processing: ["success", "failed", "retrying"],
  success: [],
  failed: ["retrying"],
  retrying: ["processing", "blocked", "failed"],
  blocked: ["pending", "retrying", "failed", "skipped"],
  skipped: []
};

export function canTransition(from: TaskStatus, to: TaskStatus) {
  return allowedTransitions[from]?.includes(to) ?? false;
}

export function assertCanTransition(from: TaskStatus, to: TaskStatus) {
  if (!canTransition(from, to) && from !== to) {
    throw new Error(`Invalid task transition: ${from} -> ${to}`);
  }
}

export function canRetryTask(task: Pick<GenerateTaskItem, "status" | "lastErrorCode">) {
  return task.status === "failed" && !["INVALID_PROMPT", "CONTENT_REJECTED", "BAD_SOURCE_IMAGE", "TEMPLATE_ERROR"].includes(task.lastErrorCode ?? "");
}

export function canRunTask(task: Pick<GenerateTaskItem, "status" | "nextRunAt" | "lockExpiresAt">, now = new Date()) {
  if (!["pending", "retrying"].includes(task.status)) return false;
  if (task.nextRunAt && task.nextRunAt > now) return false;
  if (task.lockExpiresAt && task.lockExpiresAt > now) return false;
  return true;
}
