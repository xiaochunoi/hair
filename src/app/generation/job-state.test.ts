import { describe, expect, it } from "vitest";
import type { JobStatus, TaskStatus } from "@prisma/client";
import { getJobRunState } from "@/lib/services/job-serializer";
import { getGenerateButtonText, getJobDisplayPercent, getMemoryJobStatus, getProgressTitle } from "@/app/upload/uploadShared";
import { isCompletedJob, isTerminalJob } from "./job-state";
import type { JobDetail } from "./types";

function makeJob(status: JobStatus, taskStatus: TaskStatus = "success"): JobDetail {
  const tasks = Array.from({ length: 5 }, (_, index) => ({
    id: `task-${index}`, imageNo: index + 1, taskName: "报告", status: taskStatus,
    stage: "completed", nextRunAt: null
  }));
  return {
    id: "job", status, totalTasks: 5, completedTasks: 0, failedTasks: 0, tasks,
    runState: { ...getJobRunState({ status, totalTasks: 5, tasks }), nextRunAt: null }
  };
}

describe("generation completion state", () => {
  it.each(["completed", "success", "processing"] as const)("unlocks a %s job whose five tasks succeeded", (status) => {
    const job = makeJob(status);
    expect(isCompletedJob(job)).toBe(true);
    expect(isTerminalJob(job)).toBe(true);
    expect(job.runState.isTerminal).toBe(true);
    expect(getGenerateButtonText({ activeJob: job, loading: false, generationState: "completed" })).toBe("再次生成");
    expect(getProgressTitle(job, "completed")).toBe("全部生成完成");
    expect(getJobDisplayPercent(job, [])).toBe(100);
    expect(getMemoryJobStatus(job).label).toBe("已完成");
  });

  it("uses server terminal state when parent failure counts are stale", () => {
    const job = makeJob("processing", "failed");
    expect(job.failedTasks).toBe(0);
    expect(isTerminalJob(job)).toBe(true);
    expect(isCompletedJob(job)).toBe(false);
  });

  it("keeps a genuinely processing task locked", () => {
    const job = makeJob("processing", "processing");
    expect(isTerminalJob(job)).toBe(false);
    expect(isCompletedJob(job)).toBe(false);
  });

  it("recognizes the success status even without child tasks", () => {
    const job = makeJob("success");
    job.tasks = [];
    expect(isTerminalJob(job)).toBe(true);
    expect(isCompletedJob(job)).toBe(true);
  });
});
