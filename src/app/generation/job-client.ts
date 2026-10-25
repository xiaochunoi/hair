import type { CreatedOrder, JobDetail, RunJobResponse } from "./types";
import type { StylingGender } from "@/lib/domain/styling-gender";

export async function createGenerationOrder(files: File[], stylingGender: StylingGender = "male") {
  if (files.length !== 2) throw new Error("必须上传两张照片：大头照和全身照各一张。");
  const form = new FormData();
  form.append("headshot", files[0]);
  form.append("fullBody", files[1]);
  form.append("stylingGender", stylingGender);

  const response = await fetch("/api/orders", { method: "POST", body: form });
  const data: CreatedOrder & { message?: string; code?: string } = await response.json();
  if (!response.ok) {
    const error = new GenerationClientError(data.message ?? "创建生成任务失败", response.status, data.code);
    throw error;
  }
  return data;
}

export async function fetchJob(jobId: string) {
  const response = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
  const data: JobDetail & { message?: string } = await response.json();
  if (!response.ok) throw new Error(data.message ?? "刷新任务失败");
  return data;
}

export async function fetchCurrentJob() {
  const response = await fetch("/api/jobs/current", { cache: "no-store" });
  const data: { job: JobDetail | null; message?: string } = await response.json();
  if (!response.ok) throw new Error(data.message ?? "读取当前生成任务失败");
  return data.job;
}

export async function runJobOnce(jobId: string, signal?: AbortSignal) {
  const response = await fetch("/api/jobs/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId }),
    signal
  });
  const data: RunJobResponse & { message?: string } = await response.json();
  if (!response.ok) throw new Error(data.message ?? "生成任务执行失败");
  return data;
}

export async function retryTask(taskId: string) {
  const response = await fetch(`/api/tasks/${taskId}/retry`, { method: "POST" });
  const data: JobDetail & { message?: string; code?: string } = await response.json();
  if (!response.ok) throw new GenerationClientError(data.message ?? "重试失败", response.status, data.code);
  return data;
}

export async function invalidateJob(jobId: string) {
  await fetch(`/api/jobs/${jobId}/invalidate`, { method: "POST" }).catch(() => undefined);
}

export function invalidateJobOnPageExit(jobId: string) {
  const url = `/api/jobs/${jobId}/invalidate`;
  if (navigator.sendBeacon) {
    const sent = navigator.sendBeacon(url, new Blob([], { type: "application/json" }));
    if (sent) return true;
  }
  void fetch(url, { method: "POST", keepalive: true }).catch(() => undefined);
  return false;
}

export class GenerationClientError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "GenerationClientError";
    this.status = status;
    this.code = code;
  }
}
