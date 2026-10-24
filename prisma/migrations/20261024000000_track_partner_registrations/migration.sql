CREATE TABLE "PartnerRegistration" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PartnerRegistration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PartnerRegistration_userId_key" ON "PartnerRegistration"("userId");
CREATE INDEX "PartnerRegistration_partnerId_createdAt_idx" ON "PartnerRegistration"("partnerId", "createdAt");

ALTER TABLE "PartnerRegistration" ADD CONSTRAINT "PartnerRegistration_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerRegistration" ADD CONSTRAINT "PartnerRegistration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "PartnerRegistration" ("id", "partnerId", "userId", "createdAt")
SELECT 'registration_' || pa."id", pa."partnerId", pa."userId", u."createdAt"
FROM "PartnerAttribution" pa
JOIN "SessionUser" u ON u."id" = pa."userId"
JOIN "EmailVerificationCode" ev ON ev."email" = u."email"
    AND ev."purpose" = 'register'::"EmailVerificationPurpose"
    AND ev."consumedAt" IS NOT NULL
    AND ev."partnerLinkId" = pa."partnerLinkId"
    AND ev."partnerCandidateExpiresAt" > u."createdAt"
ON CONFLICT ("userId") DO NOTHING;
