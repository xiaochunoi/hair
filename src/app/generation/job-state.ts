import type { JobDetail } from "./types";

export function isCompletedJob(job: JobDetail) {
  return job.status === "completed" || job.status === "success"
    || (job.totalTasks > 0 && job.tasks.filter((task) => task.status === "success").length === job.totalTasks);
}

export function isTerminalJob(job: JobDetail) {
  return job.runState.isTerminal || isCompletedJob(job) || job.status === "closed";
}
