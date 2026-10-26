export type NormalizedErrorCode =
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "PROVIDER_5XX"
  | "INVALID_PROMPT"
  | "CONTENT_REJECTED"
  | "BAD_SOURCE_IMAGE"
  | "STORAGE_ERROR"
  | "TEMPLATE_ERROR"
  | "UNKNOWN";

const retryableErrorCodes: NormalizedErrorCode[] = ["RATE_LIMIT", "TIMEOUT", "PROVIDER_ERROR", "PROVIDER_5XX", "STORAGE_ERROR", "UNKNOWN"];
const retryDelaysMinutes = [1, 2, 5, 10] as const;
export const retryBatchAttempts = 15;

export function isRetryableError(code: string | null | undefined) {
  return retryableErrorCodes.includes(code as NormalizedErrorCode);
}

export function nextRetryAt(retryRound: number, now = new Date()) {
  const delayMinutes = retryDelaysMinutes[Math.min(Math.max(0, retryRound - 1), retryDelaysMinutes.length - 1)];
  return new Date(now.getTime() + delayMinutes * 60_000);
}

export function getRetryDelayMinutes(retryRound: number) {
  return retryDelaysMinutes[Math.min(Math.max(0, retryRound - 1), retryDelaysMinutes.length - 1)];
}

export type RetryableTask = {
  attemptCount: number;
  maxAttempts: number;
  retryRound: number;
};

export function getNextRetryPlan(task: RetryableTask, code?: string | null, now = new Date()) {
  if (!isRetryableError(code)) return null;

  const batchCompleted = task.attemptCount >= retryBatchAttempts;
  const retryRound = batchCompleted ? task.retryRound + 1 : task.retryRound;
  const delayMinutes = batchCompleted ? getRetryDelayMinutes(retryRound) : 0;
  return {
    retryRound,
    nextRunAt: delayMinutes > 0 ? nextRetryAt(retryRound, now) : now,
    delayMinutes,
    resetAttemptCount: batchCompleted
  };
}

export function classifyUnknownError(error: unknown): { code: NormalizedErrorCode; message: string } {
  if (error instanceof Error) {
    const text = error.message.toLowerCase();
    if (text.includes("image_provider_http_status=")) return { code: "PROVIDER_ERROR", message: error.message };
    if (text.includes("template")) return { code: "TEMPLATE_ERROR", message: error.message };
    if (text.includes("缺少源照片") || text.includes("缺少参考照片") || text.includes("bad_source_image")) return { code: "BAD_SOURCE_IMAGE", message: error.message };
    if (text.includes("storage") || text.includes("file") || text.includes("cos") || text.includes("存储")) return { code: "STORAGE_ERROR", message: error.message };
    if (text.includes("timeout") || text.includes("timed out") || text.includes("超时")) return { code: "TIMEOUT", message: error.message };
    if (text.includes("rate_limit") || text.includes("429")) return { code: "RATE_LIMIT", message: error.message };
    if (text.includes("server_error") || text.includes(" 500") || text.includes(" 502") || text.includes(" 503") || text.includes(" 504")) return { code: "PROVIDER_5XX", message: error.message };
    if (text.includes("invalid_prompt") || text.includes("bad request")) return { code: "INVALID_PROMPT", message: error.message };
    if (text.includes("refused") || text.includes("rejected") || text.includes("content_policy")) return { code: "CONTENT_REJECTED", message: error.message };
    return { code: "UNKNOWN", message: error.message };
  }
  return { code: "UNKNOWN", message: "未知错误" };
}
