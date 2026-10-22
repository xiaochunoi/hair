-- Retry rounds are derived from the append-only retry log, so no task state is lost when a worker restarts.
CREATE INDEX "GenerationRetryLog_taskId_toStatus_attemptNo_idx"
ON "GenerationRetryLog"("taskId", "toStatus", "attemptNo");