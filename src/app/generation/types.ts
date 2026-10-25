import type { StylingGender } from "@/lib/domain/styling-gender";

export type CreatedOrder = {
  order: { id: string; orderNo: string; amountFen: number; status: string };
  job: JobDetail;
};

export type JobRunState = {
  generatedCount: number;
  totalCount: number;
  remainingCount: number;
  pendingCount: number;
  retryingCount: number;
  processingCount: number;
  failedCount: number;
  blockedCount: number;
  hasInFlightTask: boolean;
  canContinue: boolean;
  nextRunAt: string | null;
  isTerminal: boolean;
};

export type JobDetail = {
  stylingGender?: StylingGender;
  id: string;
  status: string;
  completedTasks: number;
  failedTasks: number;
  retryableFailedTasks?: number;
  totalTasks: number;
  completedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  tasks: Task[];
  runState: JobRunState;
};

export type RunJobResponse = {
  processed: number;
  job: JobDetail;
  run: {
    status: "processed" | "completed" | "in_progress" | "no_runnable_task";
    generatedCount: number;
    totalCount: number;
    remainingCount: number;
    processingCount: number;
    effectiveLimit?: number;
    effectiveConcurrency?: number;
    canContinue: boolean;
    nextRunAt: string | null;
  };
};

export type GenerationState = "idle" | "submitting" | "running" | "waiting_inflight" | "interrupted" | "completed" | "partial_failed" | "error";

export type Task = {
  id: string;
  imageNo: number;
  taskName: string;
  status: string;
  stage: string;
  attemptCount?: number;
  maxAttempts?: number;
  nextRunAt?: string | null;
  outputUrl?: string | null;
  outputExpired?: boolean;
  assetExpiresAt?: string | null;
  lastErrorCode?: string | null;
  lastErrorMessage?: string | null;
  outputAsset?: { mimeType?: string; expiresAt?: string | null } | null;
};
