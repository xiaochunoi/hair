-- Stores short-lived anonymous visitor heartbeats used by the operations dashboard.
CREATE TABLE "VisitorHeartbeat" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VisitorHeartbeat_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VisitorHeartbeat_visitorId_key" ON "VisitorHeartbeat"("visitorId");
CREATE INDEX "VisitorHeartbeat_lastSeenAt_idx" ON "VisitorHeartbeat"("lastSeenAt");

-- Keeps the recent user activity needed for accurate usage windows and hourly cohorts.
CREATE TABLE "UsageActivity" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "userId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageActivity_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UsageActivity_occurredAt_idx" ON "UsageActivity"("occurredAt");
CREATE INDEX "UsageActivity_visitorId_occurredAt_idx" ON "UsageActivity"("visitorId", "occurredAt");
CREATE INDEX "UsageActivity_userId_occurredAt_idx" ON "UsageActivity"("userId", "occurredAt");

CREATE INDEX "AuthSession_lastSeenAt_idx" ON "AuthSession"("lastSeenAt");
CREATE INDEX "GenerateJob_startedAt_idx" ON "GenerateJob"("startedAt");
CREATE INDEX "GenerateTaskItem_startedAt_idx" ON "GenerateTaskItem"("startedAt");
