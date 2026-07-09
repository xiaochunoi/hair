import type { GenerateTaskItem } from "@prisma/client";

export type NormalizedErrorCode =
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER_5XX"
  | "INVALID_PROMPT"
  | "CONTENT_REJECTED"
  | "BAD_SOURCE_IMAGE"
  | "STORAGE_ERROR"
  | "TEMPLATE_ERROR"
  | "UNKNOWN";

export function isRetryableError(code: string | null | undefined) {
  return ["RATE_LIMIT", "PROVIDER_5XX", "STORAGE_ERROR", "UNKNOWN"].includes(code ?? "UNKNOWN");
}

export function nextRetryAt(attemptCount: number, now = new Date()) {
  const delayMinutes = attemptCount <= 1 ? 0 : attemptCount === 2 ? 2 : 10;
  return new Date(now.getTime() + delayMinutes * 60_000);
}

export function shouldRetryTask(task: Pick<GenerateTaskItem, "attemptCount" | "maxAttempts">, code?: string | null) {
  return task.attemptCount < task.maxAttempts && isRetryableError(code);
}

export function classifyUnknownError(error: unknown): { code: NormalizedErrorCode; message: string } {
  if (error instanceof Error) {
    const text = error.message.toLowerCase();
    if (text.includes("template")) return { code: "TEMPLATE_ERROR", message: error.message };
    if (text.includes("storage") || text.includes("file") || text.includes("cos") || text.includes("存储")) return { code: "STORAGE_ERROR", message: error.message };
    if (text.includes("timeout") || text.includes("timed out") || text.includes("超时")) return { code: "TIMEOUT", message: error.message };
    if (text.includes("rate_limit") || text.includes("429")) return { code: "RATE_LIMIT", message: error.message };
    if (text.includes("server_error") || text.includes(" 500") || text.includes(" 502") || text.includes(" 503") || text.includes(" 504")) return { code: "PROVIDER_5XX", message: error.message };
    if (text.includes("invalid_prompt") || text.includes("bad request") || text.includes(" 400")) return { code: "INVALID_PROMPT", message: error.message };
    if (text.includes("refused") || text.includes("rejected") || text.includes("content_policy")) return { code: "CONTENT_REJECTED", message: error.message };
    return { code: "UNKNOWN", message: error.message };
  }
  return { code: "UNKNOWN", message: "未知错误" };
}
