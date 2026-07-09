-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('source_headshot', 'source_half_body', 'source_full_body', 'generated_report_image');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('uploading', 'uploaded', 'validated', 'rejected', 'generated');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('draft', 'pending_payment', 'paid', 'completed', 'refunded', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('created', 'paid', 'failed', 'closed', 'refunded');

-- CreateEnum
CREATE TYPE "RechargeOrderStatus" AS ENUM ('created', 'paid', 'cancelled', 'expired', 'refunded');

-- CreateEnum
CREATE TYPE "CreditLedgerType" AS ENUM ('recharge_grant', 'generation_reserve', 'generation_capture', 'generation_refund', 'recharge_refund', 'admin_adjustment', 'referral_reward');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('pending', 'processing', 'partial_failed', 'success', 'completed', 'closed');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('pending', 'processing', 'success', 'failed', 'retrying', 'blocked', 'skipped');

-- CreateEnum
CREATE TYPE "TaskStage" AS ENUM ('not_started', 'template_loaded', 'template_load_failed', 'template_validate_failed', 'prompt_render_failed', 'model_request_failed', 'image_generate_failed', 'image_save_failed', 'dependency_blocked', 'completed');

-- CreateEnum
CREATE TYPE "TaskEventType" AS ENUM ('created', 'dependency_blocked', 'dependency_ready', 'started', 'template_loaded', 'prompt_rendered', 'provider_succeeded', 'provider_failed', 'retry_scheduled', 'failed', 'succeeded', 'skipped');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('user', 'super_admin');

-- CreateEnum
CREATE TYPE "EmailVerificationPurpose" AS ENUM ('register', 'password_reset');

-- CreateTable
CREATE TABLE "SessionUser" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "passwordHash" TEXT,
    "emailVerifiedAt" TIMESTAMP(3),
    "displayName" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'user',
    "unlimitedGenerations" BOOLEAN NOT NULL DEFAULT false,
    "referralCode" TEXT,
    "referredByUserId" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailVerificationCode" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "purpose" "EmailVerificationPurpose" NOT NULL DEFAULT 'register',
    "codeHash" TEXT NOT NULL,
    "passwordHash" TEXT,
    "referralCode" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastSentAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailVerificationCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserCreditAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "availableCredits" INTEGER NOT NULL DEFAULT 0,
    "reservedCredits" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserCreditAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RechargeOrder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "packageName" TEXT NOT NULL,
    "amountFen" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "generationCount" INTEGER NOT NULL,
    "imageCount" INTEGER NOT NULL,
    "creditsGranted" INTEGER NOT NULL,
    "status" "RechargeOrderStatus" NOT NULL DEFAULT 'created',
    "provider" TEXT NOT NULL DEFAULT 'mock',
    "providerTradeNo" TEXT,
    "rawRequestJson" JSONB,
    "rawCallbackJson" JSONB,
    "paidAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RechargeOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferralReward" (
    "id" TEXT NOT NULL,
    "inviterUserId" TEXT NOT NULL,
    "inviteeUserId" TEXT NOT NULL,
    "rechargeOrderId" TEXT,
    "milestoneIndex" INTEGER,
    "milestoneInviteCount" INTEGER,
    "creditsGranted" INTEGER NOT NULL,
    "generationCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralReward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditLedger" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "type" "CreditLedgerType" NOT NULL,
    "availableDelta" INTEGER NOT NULL DEFAULT 0,
    "reservedDelta" INTEGER NOT NULL DEFAULT 0,
    "availableAfter" INTEGER NOT NULL,
    "reservedAfter" INTEGER NOT NULL,
    "rechargeOrderId" TEXT,
    "orderId" TEXT,
    "taskId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "kind" "AssetKind" NOT NULL,
    "status" "AssetStatus" NOT NULL DEFAULT 'uploading',
    "storageProvider" TEXT NOT NULL DEFAULT 'local',
    "objectKey" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sha256" TEXT,
    "metadataJson" JSONB,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "orderNo" TEXT NOT NULL,
    "amountFen" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "status" "OrderStatus" NOT NULL DEFAULT 'paid',
    "headshotAssetId" TEXT,
    "halfBodyAssetId" TEXT,
    "fullBodyAssetId" TEXT,
    "sourceAssetsJson" JSONB,
    "paidAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "creditReserved" INTEGER NOT NULL DEFAULT 0,
    "creditCaptured" INTEGER NOT NULL DEFAULT 0,
    "creditRefunded" INTEGER NOT NULL DEFAULT 0,
    "creditFinalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'mock',
    "providerTradeNo" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'created',
    "amountFen" INTEGER NOT NULL,
    "rawRequestJson" JSONB,
    "rawCallbackJson" JSONB,
    "signatureVerified" BOOLEAN NOT NULL DEFAULT true,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GenerateJob" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "userId" TEXT,
    "status" "JobStatus" NOT NULL DEFAULT 'pending',
    "totalTasks" INTEGER NOT NULL DEFAULT 5,
    "completedTasks" INTEGER NOT NULL DEFAULT 0,
    "failedTasks" INTEGER NOT NULL DEFAULT 0,
    "retryableFailedTasks" INTEGER NOT NULL DEFAULT 0,
    "styleProfileJson" JSONB,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GenerateJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GenerateTaskItem" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "imageNo" INTEGER NOT NULL,
    "taskType" TEXT NOT NULL,
    "taskName" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "templateVersion" TEXT NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'pending',
    "stage" "TaskStage" NOT NULL DEFAULT 'not_started',
    "dependencyJson" JSONB,
    "inputJson" JSONB,
    "renderedPromptJson" JSONB,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "nextRunAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "lockedAt" TIMESTAMP(3),
    "lockExpiresAt" TIMESTAMP(3),
    "outputAssetId" TEXT,
    "lastErrorCode" TEXT,
    "lastErrorMessage" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "creditCost" INTEGER NOT NULL DEFAULT 4,
    "creditCapturedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GenerateTaskItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GenerationOutput" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "imageNo" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GenerationOutput_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GenerationRetryLog" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "fromStatus" TEXT NOT NULL,
    "toStatus" TEXT NOT NULL,
    "attemptNo" INTEGER NOT NULL,
    "reasonCode" TEXT,
    "reasonMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GenerationRetryLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskEvent" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "taskId" TEXT,
    "type" "TaskEventType" NOT NULL,
    "payloadJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SessionUser_email_key" ON "SessionUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "SessionUser_referralCode_key" ON "SessionUser"("referralCode");

-- CreateIndex
CREATE INDEX "SessionUser_referredByUserId_idx" ON "SessionUser"("referredByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthSession_userId_idx" ON "AuthSession"("userId");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE INDEX "EmailVerificationCode_expiresAt_idx" ON "EmailVerificationCode"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailVerificationCode_email_purpose_key" ON "EmailVerificationCode"("email", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "UserCreditAccount_userId_key" ON "UserCreditAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RechargeOrder_providerTradeNo_key" ON "RechargeOrder"("providerTradeNo");

-- CreateIndex
CREATE INDEX "RechargeOrder_userId_idx" ON "RechargeOrder"("userId");

-- CreateIndex
CREATE INDEX "RechargeOrder_status_idx" ON "RechargeOrder"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralReward_rechargeOrderId_key" ON "ReferralReward"("rechargeOrderId");

-- CreateIndex
CREATE INDEX "ReferralReward_inviterUserId_idx" ON "ReferralReward"("inviterUserId");

-- CreateIndex
CREATE INDEX "ReferralReward_inviteeUserId_idx" ON "ReferralReward"("inviteeUserId");

-- CreateIndex
CREATE INDEX "ReferralReward_inviterUserId_inviteeUserId_idx" ON "ReferralReward"("inviterUserId", "inviteeUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralReward_inviterUserId_milestoneIndex_key" ON "ReferralReward"("inviterUserId", "milestoneIndex");

-- CreateIndex
CREATE UNIQUE INDEX "CreditLedger_idempotencyKey_key" ON "CreditLedger"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CreditLedger_userId_idx" ON "CreditLedger"("userId");

-- CreateIndex
CREATE INDEX "CreditLedger_orderId_idx" ON "CreditLedger"("orderId");

-- CreateIndex
CREATE INDEX "CreditLedger_taskId_idx" ON "CreditLedger"("taskId");

-- CreateIndex
CREATE INDEX "CreditLedger_rechargeOrderId_idx" ON "CreditLedger"("rechargeOrderId");

-- CreateIndex
CREATE INDEX "Asset_expiresAt_idx" ON "Asset"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNo_key" ON "Order"("orderNo");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerTradeNo_key" ON "Payment"("providerTradeNo");

-- CreateIndex
CREATE INDEX "Payment_orderId_idx" ON "Payment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "GenerateJob_orderId_key" ON "GenerateJob"("orderId");

-- CreateIndex
CREATE INDEX "GenerateTaskItem_status_nextRunAt_idx" ON "GenerateTaskItem"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "GenerateTaskItem_status_nextRunAt_lockExpiresAt_idx" ON "GenerateTaskItem"("status", "nextRunAt", "lockExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "GenerateTaskItem_jobId_imageNo_key" ON "GenerateTaskItem"("jobId", "imageNo");

-- CreateIndex
CREATE UNIQUE INDEX "GenerationOutput_jobId_imageNo_key" ON "GenerationOutput"("jobId", "imageNo");

-- CreateIndex
CREATE UNIQUE INDEX "GenerationOutput_taskId_key" ON "GenerationOutput"("taskId");

-- CreateIndex
CREATE INDEX "TaskEvent_jobId_idx" ON "TaskEvent"("jobId");

-- CreateIndex
CREATE INDEX "TaskEvent_taskId_idx" ON "TaskEvent"("taskId");

-- AddForeignKey
ALTER TABLE "SessionUser" ADD CONSTRAINT "SessionUser_referredByUserId_fkey" FOREIGN KEY ("referredByUserId") REFERENCES "SessionUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserCreditAccount" ADD CONSTRAINT "UserCreditAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RechargeOrder" ADD CONSTRAINT "RechargeOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralReward" ADD CONSTRAINT "ReferralReward_inviterUserId_fkey" FOREIGN KEY ("inviterUserId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralReward" ADD CONSTRAINT "ReferralReward_inviteeUserId_fkey" FOREIGN KEY ("inviteeUserId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralReward" ADD CONSTRAINT "ReferralReward_rechargeOrderId_fkey" FOREIGN KEY ("rechargeOrderId") REFERENCES "RechargeOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "UserCreditAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_rechargeOrderId_fkey" FOREIGN KEY ("rechargeOrderId") REFERENCES "RechargeOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "GenerateTaskItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "SessionUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_headshotAssetId_fkey" FOREIGN KEY ("headshotAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_halfBodyAssetId_fkey" FOREIGN KEY ("halfBodyAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_fullBodyAssetId_fkey" FOREIGN KEY ("fullBodyAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerateJob" ADD CONSTRAINT "GenerateJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerateJob" ADD CONSTRAINT "GenerateJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SessionUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerateTaskItem" ADD CONSTRAINT "GenerateTaskItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "GenerateJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerateTaskItem" ADD CONSTRAINT "GenerateTaskItem_outputAssetId_fkey" FOREIGN KEY ("outputAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerationOutput" ADD CONSTRAINT "GenerationOutput_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "GenerateJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerationOutput" ADD CONSTRAINT "GenerationOutput_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "GenerateTaskItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerationOutput" ADD CONSTRAINT "GenerationOutput_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerationRetryLog" ADD CONSTRAINT "GenerationRetryLog_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "GenerateTaskItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskEvent" ADD CONSTRAINT "TaskEvent_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "GenerateJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskEvent" ADD CONSTRAINT "TaskEvent_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "GenerateTaskItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

