-- CreateEnum
CREATE TYPE "PartnerStatus" AS ENUM ('active', 'paused', 'terminated');

-- CreateEnum
CREATE TYPE "PartnerLinkStatus" AS ENUM ('active', 'disabled');

-- CreateEnum
CREATE TYPE "PartnerCommissionMode" AS ENUM ('fixed', 'percentage');

-- CreateEnum
CREATE TYPE "PartnerAttributionStatus" AS ENUM ('pending', 'locked', 'expired');

-- CreateEnum
CREATE TYPE "PartnerCommissionStatus" AS ENUM ('pending', 'settled', 'reversed');

-- CreateEnum
CREATE TYPE "PartnerSettlementStatus" AS ENUM ('reviewing', 'awaiting_payment', 'paid', 'rejected', 'void');

-- CreateEnum
CREATE TYPE "PartnerPaymentMethod" AS ENUM ('alipay', 'wechat');

-- AlterTable
ALTER TABLE "EmailVerificationCode"
ADD COLUMN "partnerLinkId" TEXT,
ADD COLUMN "partnerCandidateExpiresAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Partner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "platform" TEXT,
    "contactInfo" TEXT,
    "userId" TEXT NOT NULL,
    "status" "PartnerStatus" NOT NULL DEFAULT 'active',
    "commissionMode" "PartnerCommissionMode" NOT NULL DEFAULT 'fixed',
    "fixedCommissionFen" INTEGER NOT NULL DEFAULT 1000,
    "commissionRateBasisPts" INTEGER NOT NULL DEFAULT 1000,
    "payoutInstructions" TEXT,
    "notes" TEXT,
    "lastWithdrawalSubmittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Partner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerRegistrationReward" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "inviteeUserId" TEXT NOT NULL,
    "milestoneIndex" INTEGER NOT NULL,
    "milestoneInviteCount" INTEGER NOT NULL,
    "creditsGranted" INTEGER NOT NULL,
    "generationCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerRegistrationReward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerLink" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "landingPath" TEXT NOT NULL DEFAULT '/recharge',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" "PartnerLinkStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerClick" (
    "id" TEXT NOT NULL,
    "partnerLinkId" TEXT NOT NULL,
    "visitorTokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerClick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerAttribution" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "partnerLinkId" TEXT NOT NULL,
    "status" "PartnerAttributionStatus" NOT NULL DEFAULT 'pending',
    "candidateExpiresAt" TIMESTAMP(3) NOT NULL,
    "attributedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "firstRechargeOrderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerAttribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerCommission" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "partnerLinkId" TEXT,
    "customerUserId" TEXT NOT NULL,
    "rechargeOrderId" TEXT NOT NULL,
    "orderAmountFen" INTEGER NOT NULL,
    "commissionMode" "PartnerCommissionMode" NOT NULL,
    "fixedCommissionFenSnapshot" INTEGER,
    "commissionRateBasisPtsSnapshot" INTEGER,
    "commissionAmountFen" INTEGER NOT NULL,
    "eligibleAt" TIMESTAMP(3) NOT NULL,
    "status" "PartnerCommissionStatus" NOT NULL DEFAULT 'pending',
    "settlementId" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerCommission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerSettlement" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "status" "PartnerSettlementStatus" NOT NULL DEFAULT 'reviewing',
    "requestedAmountFen" INTEGER NOT NULL DEFAULT 0,
    "actualAmountFen" INTEGER,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "amountFen" INTEGER NOT NULL DEFAULT 0,
    "payoutSnapshot" TEXT,
    "paymentMethod" "PartnerPaymentMethod",
    "paymentReference" TEXT,
    "paymentNote" TEXT,
    "rejectionReason" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedByUserId" TEXT,
    "forceBelowMinimum" BOOLEAN NOT NULL DEFAULT false,
    "createdByPartner" BOOLEAN NOT NULL DEFAULT false,
    "idempotencyKey" TEXT,
    "note" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "paidByUserId" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Partner_userId_key" ON "Partner"("userId");
CREATE INDEX "Partner_status_idx" ON "Partner"("status");
CREATE UNIQUE INDEX "PartnerRegistrationReward_partnerId_milestoneInviteCount_key" ON "PartnerRegistrationReward"("partnerId", "milestoneInviteCount");
CREATE INDEX "PartnerRegistrationReward_partnerId_idx" ON "PartnerRegistrationReward"("partnerId");
CREATE INDEX "PartnerRegistrationReward_inviteeUserId_idx" ON "PartnerRegistrationReward"("inviteeUserId");
CREATE UNIQUE INDEX "PartnerLink_code_key" ON "PartnerLink"("code");
CREATE INDEX "PartnerLink_partnerId_status_idx" ON "PartnerLink"("partnerId", "status");
CREATE UNIQUE INDEX "PartnerLink_one_default_per_partner_key" ON "PartnerLink"("partnerId") WHERE "isDefault";
CREATE INDEX "PartnerClick_partnerLinkId_createdAt_idx" ON "PartnerClick"("partnerLinkId", "createdAt");
CREATE INDEX "PartnerClick_visitorTokenHash_idx" ON "PartnerClick"("visitorTokenHash");
CREATE UNIQUE INDEX "PartnerAttribution_userId_key" ON "PartnerAttribution"("userId");
CREATE UNIQUE INDEX "PartnerAttribution_firstRechargeOrderId_key" ON "PartnerAttribution"("firstRechargeOrderId");
CREATE INDEX "PartnerAttribution_partnerId_status_idx" ON "PartnerAttribution"("partnerId", "status");
CREATE INDEX "PartnerAttribution_partnerLinkId_idx" ON "PartnerAttribution"("partnerLinkId");
CREATE UNIQUE INDEX "PartnerCommission_rechargeOrderId_key" ON "PartnerCommission"("rechargeOrderId");
CREATE INDEX "PartnerCommission_partnerId_status_idx" ON "PartnerCommission"("partnerId", "status");
CREATE INDEX "PartnerCommission_partnerId_status_settlementId_eligibleAt_idx" ON "PartnerCommission"("partnerId", "status", "settlementId", "eligibleAt");
CREATE INDEX "PartnerCommission_customerUserId_idx" ON "PartnerCommission"("customerUserId");
CREATE INDEX "PartnerCommission_settlementId_idx" ON "PartnerCommission"("settlementId");
CREATE INDEX "PartnerSettlement_partnerId_status_idx" ON "PartnerSettlement"("partnerId", "status");
CREATE INDEX "PartnerSettlement_partnerId_submittedAt_idx" ON "PartnerSettlement"("partnerId", "submittedAt");
CREATE INDEX "PartnerSettlement_status_submittedAt_idx" ON "PartnerSettlement"("status", "submittedAt");
CREATE UNIQUE INDEX "PartnerSettlement_one_open_per_partner_key" ON "PartnerSettlement"("partnerId") WHERE "status" IN ('reviewing', 'awaiting_payment');
CREATE UNIQUE INDEX "PartnerSettlement_idempotencyKey_key" ON "PartnerSettlement"("idempotencyKey");
CREATE INDEX "EmailVerificationCode_partnerLinkId_idx" ON "EmailVerificationCode"("partnerLinkId");

-- AddForeignKey
ALTER TABLE "EmailVerificationCode" ADD CONSTRAINT "EmailVerificationCode_partnerLinkId_fkey" FOREIGN KEY ("partnerLinkId") REFERENCES "PartnerLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Partner" ADD CONSTRAINT "Partner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerRegistrationReward" ADD CONSTRAINT "PartnerRegistrationReward_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerRegistrationReward" ADD CONSTRAINT "PartnerRegistrationReward_inviteeUserId_fkey" FOREIGN KEY ("inviteeUserId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerLink" ADD CONSTRAINT "PartnerLink_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerClick" ADD CONSTRAINT "PartnerClick_partnerLinkId_fkey" FOREIGN KEY ("partnerLinkId") REFERENCES "PartnerLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerAttribution" ADD CONSTRAINT "PartnerAttribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerAttribution" ADD CONSTRAINT "PartnerAttribution_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerAttribution" ADD CONSTRAINT "PartnerAttribution_partnerLinkId_fkey" FOREIGN KEY ("partnerLinkId") REFERENCES "PartnerLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerAttribution" ADD CONSTRAINT "PartnerAttribution_firstRechargeOrderId_fkey" FOREIGN KEY ("firstRechargeOrderId") REFERENCES "RechargeOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_partnerLinkId_fkey" FOREIGN KEY ("partnerLinkId") REFERENCES "PartnerLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_customerUserId_fkey" FOREIGN KEY ("customerUserId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_rechargeOrderId_fkey" FOREIGN KEY ("rechargeOrderId") REFERENCES "RechargeOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "PartnerSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PartnerSettlement" ADD CONSTRAINT "PartnerSettlement_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerSettlement" ADD CONSTRAINT "PartnerSettlement_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "SessionUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PartnerSettlement" ADD CONSTRAINT "PartnerSettlement_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnerSettlement" ADD CONSTRAINT "PartnerSettlement_paidByUserId_fkey" FOREIGN KEY ("paidByUserId") REFERENCES "SessionUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
