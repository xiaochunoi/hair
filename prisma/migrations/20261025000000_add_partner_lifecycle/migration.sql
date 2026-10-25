ALTER TABLE "Partner"
ADD COLUMN "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "endsAt" TIMESTAMP(3),
ADD COLUMN "terminatedAt" TIMESTAMP(3),
ADD COLUMN "terminationReason" TEXT;

UPDATE "Partner" SET "startsAt" = "createdAt";

CREATE INDEX "Partner_status_startsAt_endsAt_idx" ON "Partner"("status", "startsAt", "endsAt");

CREATE TABLE "PartnerLifecycleEvent" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" "PartnerStatus",
    "toStatus" "PartnerStatus",
    "previousStartsAt" TIMESTAMP(3),
    "newStartsAt" TIMESTAMP(3),
    "previousEndsAt" TIMESTAMP(3),
    "newEndsAt" TIMESTAMP(3),
    "reason" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PartnerLifecycleEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PartnerLifecycleEvent_partnerId_createdAt_idx" ON "PartnerLifecycleEvent"("partnerId", "createdAt");
CREATE INDEX "PartnerLifecycleEvent_actorUserId_idx" ON "PartnerLifecycleEvent"("actorUserId");

ALTER TABLE "PartnerLifecycleEvent" ADD CONSTRAINT "PartnerLifecycleEvent_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerLifecycleEvent" ADD CONSTRAINT "PartnerLifecycleEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
