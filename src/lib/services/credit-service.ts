import { CreditLedgerType, type Prisma } from "@prisma/client";
import { hasUnlimitedGenerations } from "@/lib/auth/privileges";
import { CREDITS_PER_GENERATION, IMAGE_CREDIT_COST, PACKAGE_IMAGE_COUNT, REFERRAL_REGISTRATIONS_PER_REWARD, REFERRAL_REWARD_GENERATION_COUNT, creditsToGenerationCount, generationCountToCredits } from "@/lib/billing/packages";
import { prisma } from "@/lib/db/prisma";

export class InsufficientGenerationEntitlementError extends Error {
  constructor(message = "生成次数不足，请先选择套餐。") {
    super(message);
    this.name = "InsufficientGenerationEntitlementError";
  }
}

export class CreditTargetUserNotFoundError extends Error {
  constructor(message = "目标用户不存在") {
    super(message);
    this.name = "CreditTargetUserNotFoundError";
  }
}

type TransactionClient = Prisma.TransactionClient;

export async function ensureCreditAccount(tx: TransactionClient, userId: string) {
  const existing = await tx.userCreditAccount.findUnique({ where: { userId } });
  if (existing) return existing;
  return tx.userCreditAccount.create({ data: { userId } });
}

export async function assertCanReserveGeneration(userId: string, requiredCredits: number) {
  const user = await prisma.sessionUser.findUnique({
    where: { id: userId },
    select: { email: true, role: true, unlimitedGenerations: true, creditAccount: true }
  });
  if (hasUnlimitedGenerations(user)) return;

  const account = user?.creditAccount;
  if (!account || account.availableCredits < requiredCredits) {
    throw new InsufficientGenerationEntitlementError();
  }
}

export async function grantRechargeCredits(tx: TransactionClient, input: {
  userId: string;
  rechargeOrderId: string;
  credits: number;
}) {
  const idempotencyKey = `recharge_grant:${input.rechargeOrderId}`;
  const existing = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;

  const account = await ensureCreditAccount(tx, input.userId);
  const updated = await tx.userCreditAccount.update({
    where: { id: account.id },
    data: { availableCredits: { increment: input.credits } }
  });

  return tx.creditLedger.create({
    data: {
      userId: input.userId,
      accountId: updated.id,
      type: CreditLedgerType.recharge_grant,
      availableDelta: input.credits,
      reservedDelta: 0,
      availableAfter: updated.availableCredits,
      reservedAfter: updated.reservedCredits,
      rechargeOrderId: input.rechargeOrderId,
      idempotencyKey,
      metadataJson: { source: "mock-pay" }
    }
  });
}

export { REFERRAL_REGISTRATIONS_PER_REWARD, REFERRAL_REWARD_GENERATION_COUNT };

export async function grantReferralRegistrationMilestoneCredits(tx: TransactionClient, input: {
  inviterUserId: string;
  inviteeUserId: string;
}) {
  if (input.inviterUserId === input.inviteeUserId) return [];

  await tx.$queryRaw`SELECT "id" FROM "SessionUser" WHERE "id" = ${input.inviterUserId} FOR NO KEY UPDATE`;
  const invitedCount = await tx.sessionUser.count({ where: { referredByUserId: input.inviterUserId } });
  const earnedMilestones = Math.floor(invitedCount / REFERRAL_REGISTRATIONS_PER_REWARD);
  const existingRewardCount = await tx.referralReward.count({
    where: { inviterUserId: input.inviterUserId, milestoneInviteCount: { not: null } }
  });
  if (earnedMilestones <= existingRewardCount) return [];

  const grantedRewards = [];
  for (let milestoneNumber = existingRewardCount + 1; milestoneNumber <= earnedMilestones; milestoneNumber += 1) {
    const milestoneInviteCount = milestoneNumber * REFERRAL_REGISTRATIONS_PER_REWARD;
    const thresholdInvitee = await tx.sessionUser.findFirst({
      where: { referredByUserId: input.inviterUserId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: milestoneInviteCount - 1,
      select: { id: true }
    });
    const credits = generationCountToCredits(REFERRAL_REWARD_GENERATION_COUNT);
    const idempotencyKey = `referral_reward:registration:v2:${input.inviterUserId}:${milestoneNumber}:${milestoneInviteCount}`;

    const reward = await tx.referralReward.create({
      data: {
        inviterUserId: input.inviterUserId,
        inviteeUserId: thresholdInvitee?.id ?? input.inviteeUserId,
        rechargeOrderId: null,
        milestoneIndex: milestoneNumber,
        milestoneInviteCount,
        creditsGranted: credits,
        generationCount: REFERRAL_REWARD_GENERATION_COUNT
      }
    });

    const existingLedger = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
    if (existingLedger) continue;

    const account = await ensureCreditAccount(tx, input.inviterUserId);
    const updated = await tx.userCreditAccount.update({
      where: { id: account.id },
      data: { availableCredits: { increment: credits } }
    });

    await tx.creditLedger.create({
      data: {
        userId: input.inviterUserId,
        accountId: updated.id,
        type: CreditLedgerType.referral_reward,
        availableDelta: credits,
        reservedDelta: 0,
        availableAfter: updated.availableCredits,
        reservedAfter: updated.reservedCredits,
        rechargeOrderId: null,
        idempotencyKey,
        metadataJson: {
          source: "referral-registration-milestone",
          inviteeUserId: input.inviteeUserId,
          thresholdInviteeUserId: thresholdInvitee?.id ?? input.inviteeUserId,
          milestoneIndex: milestoneNumber,
          milestoneInviteCount,
          invitedCount,
          registrationsPerReward: REFERRAL_REGISTRATIONS_PER_REWARD,
          generationCount: REFERRAL_REWARD_GENERATION_COUNT,
          imageCount: PACKAGE_IMAGE_COUNT,
          creditsPerGeneration: CREDITS_PER_GENERATION
        }
      }
    });

    grantedRewards.push(reward);
  }

  return grantedRewards;
}

export async function grantPartnerRegistrationMilestoneCredits(tx: TransactionClient, input: {
  partnerId: string;
  inviteeUserId: string;
}) {
  await tx.$queryRaw`SELECT "id" FROM "Partner" WHERE "id" = ${input.partnerId} FOR NO KEY UPDATE`;
  const partner = await tx.partner.findUnique({ where: { id: input.partnerId }, select: { userId: true } });
  if (!partner) return [];

  await tx.partnerRegistration.upsert({
    where: { userId: input.inviteeUserId },
    create: { partnerId: input.partnerId, userId: input.inviteeUserId },
    update: {}
  });
  const attributedCount = await tx.partnerRegistration.count({ where: { partnerId: input.partnerId } });
  const earnedMilestones = Math.floor(attributedCount / REFERRAL_REGISTRATIONS_PER_REWARD);
  const existingRewardCount = await tx.partnerRegistrationReward.count({ where: { partnerId: input.partnerId } });
  if (earnedMilestones <= existingRewardCount) return [];

  const grantedRewards = [];
  for (let milestoneNumber = existingRewardCount + 1; milestoneNumber <= earnedMilestones; milestoneNumber += 1) {
    const milestoneInviteCount = milestoneNumber * REFERRAL_REGISTRATIONS_PER_REWARD;
    const thresholdInvitee = await tx.partnerRegistration.findFirst({
      where: { partnerId: input.partnerId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: milestoneInviteCount - 1,
      select: { userId: true }
    });
    const credits = generationCountToCredits(REFERRAL_REWARD_GENERATION_COUNT);
    const idempotencyKey = `partner_registration_reward:v2:${input.partnerId}:${milestoneNumber}:${milestoneInviteCount}`;
    const reward = await tx.partnerRegistrationReward.create({
      data: {
        partnerId: input.partnerId,
        inviteeUserId: thresholdInvitee?.userId ?? input.inviteeUserId,
        milestoneIndex: milestoneNumber,
        milestoneInviteCount,
        creditsGranted: credits,
        generationCount: REFERRAL_REWARD_GENERATION_COUNT
      }
    });

    const existingLedger = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
    if (existingLedger) continue;
    const account = await ensureCreditAccount(tx, partner.userId);
    const updated = await tx.userCreditAccount.update({ where: { id: account.id }, data: { availableCredits: { increment: credits } } });
    await tx.creditLedger.create({
      data: {
        userId: partner.userId,
        accountId: updated.id,
        type: CreditLedgerType.referral_reward,
        availableDelta: credits,
        reservedDelta: 0,
        availableAfter: updated.availableCredits,
        reservedAfter: updated.reservedCredits,
        idempotencyKey,
        metadataJson: {
          source: "partner-registration-milestone",
          partnerId: input.partnerId,
          inviteeUserId: input.inviteeUserId,
          milestoneIndex: milestoneNumber,
          milestoneInviteCount,
          attributedCount,
          registrationsPerReward: REFERRAL_REGISTRATIONS_PER_REWARD,
          generationCount: REFERRAL_REWARD_GENERATION_COUNT,
          creditsPerGeneration: CREDITS_PER_GENERATION
        }
      }
    });
    grantedRewards.push(reward);
  }
  return grantedRewards;
}

export async function grantReferralRewardCredits(tx: TransactionClient, input: {
  inviterUserId: string;
  inviteeUserId: string;
  rechargeOrderId: string;
}) {
  if (input.inviterUserId === input.inviteeUserId) return null;

  const existingReward = await tx.referralReward.findUnique({ where: { rechargeOrderId: input.rechargeOrderId } });
  if (existingReward) return existingReward;

  const credits = generationCountToCredits(1);
  const idempotencyKey = `referral_reward:${input.rechargeOrderId}`;
  const reward = await tx.referralReward.create({
    data: {
      inviterUserId: input.inviterUserId,
      inviteeUserId: input.inviteeUserId,
      rechargeOrderId: input.rechargeOrderId,
      milestoneIndex: null,
      milestoneInviteCount: null,
      creditsGranted: credits,
      generationCount: 1
    }
  }).catch(async () => tx.referralReward.findUnique({ where: { rechargeOrderId: input.rechargeOrderId } }));
  if (!reward || reward.rechargeOrderId !== input.rechargeOrderId) return reward;

  const existingLedger = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
  if (existingLedger) return reward;

  const account = await ensureCreditAccount(tx, input.inviterUserId);
  const updated = await tx.userCreditAccount.update({
    where: { id: account.id },
    data: { availableCredits: { increment: credits } }
  });

  await tx.creditLedger.create({
    data: {
      userId: input.inviterUserId,
      accountId: updated.id,
      type: CreditLedgerType.referral_reward,
      availableDelta: credits,
      reservedDelta: 0,
      availableAfter: updated.availableCredits,
      reservedAfter: updated.reservedCredits,
      rechargeOrderId: input.rechargeOrderId,
      idempotencyKey,
      metadataJson: {
        source: "referral-legacy-recharge",
        inviteeUserId: input.inviteeUserId,
        generationCount: 1,
        imageCount: PACKAGE_IMAGE_COUNT,
        creditsPerGeneration: CREDITS_PER_GENERATION
      }
    }
  });

  return reward;
}

export async function reserveGenerationCredits(tx: TransactionClient, input: {
  userId: string;
  orderId: string;
  credits: number;
}) {
  const idempotencyKey = `generation_reserve:${input.orderId}`;
  const existing = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;

  const user = await tx.sessionUser.findUnique({ where: { id: input.userId }, select: { email: true, role: true, unlimitedGenerations: true } });
  if (hasUnlimitedGenerations(user)) return null;

  const account = await ensureCreditAccount(tx, input.userId);
  if (account.availableCredits < input.credits) {
    throw new InsufficientGenerationEntitlementError();
  }

  const updated = await tx.userCreditAccount.update({
    where: { id: account.id },
    data: {
      availableCredits: { decrement: input.credits },
      reservedCredits: { increment: input.credits }
    }
  });

  await tx.order.update({
    where: { id: input.orderId },
    data: { creditReserved: { increment: input.credits } }
  });

  return tx.creditLedger.create({
    data: {
      userId: input.userId,
      accountId: updated.id,
      type: CreditLedgerType.generation_reserve,
      availableDelta: -input.credits,
      reservedDelta: input.credits,
      availableAfter: updated.availableCredits,
      reservedAfter: updated.reservedCredits,
      orderId: input.orderId,
      idempotencyKey,
      metadataJson: { imageCount: input.credits / IMAGE_CREDIT_COST, creditsPerImage: IMAGE_CREDIT_COST }
    }
  });
}

export async function captureTaskCredits(input: {
  userId: string;
  orderId: string;
  taskId: string;
  credits: number;
}) {
  return prisma.$transaction(async (tx) => {
    const task = await tx.generateTaskItem.findUnique({ where: { id: input.taskId } });
    if (!task || task.creditCapturedAt) return task;

    const idempotencyKey = `generation_capture:${input.taskId}`;
    const existing = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
    if (existing) return task;

    const user = await tx.sessionUser.findUnique({ where: { id: input.userId }, select: { email: true, role: true, unlimitedGenerations: true } });
    if (hasUnlimitedGenerations(user)) {
      const account = await ensureCreditAccount(tx, input.userId);
      const updatedTask = await tx.generateTaskItem.update({
        where: { id: input.taskId },
        data: { creditCapturedAt: new Date() }
      });
      await tx.creditLedger.create({
        data: {
          userId: input.userId,
          accountId: account.id,
          type: CreditLedgerType.generation_capture,
          availableDelta: 0,
          reservedDelta: 0,
          availableAfter: account.availableCredits,
          reservedAfter: account.reservedCredits,
          orderId: input.orderId,
          taskId: input.taskId,
          idempotencyKey,
          metadataJson: { capturedFor: "generated-image", source: "unlimited-entitlement" }
        }
      });
      return updatedTask;
    }

    const order = await tx.order.findUnique({ where: { id: input.orderId }, select: { creditReserved: true, creditCaptured: true, creditRefunded: true } });
    const account = await ensureCreditAccount(tx, input.userId);
    const outstandingReserved = order ? order.creditReserved - order.creditCaptured - order.creditRefunded : 0;
    const consumeReserved = outstandingReserved >= input.credits;

    if (consumeReserved && account.reservedCredits < input.credits) {
      throw new InsufficientGenerationEntitlementError("套餐权益预留不足，无法扣减本张成功报告。请联系客服处理。");
    }
    if (!consumeReserved && account.availableCredits < input.credits) {
      throw new InsufficientGenerationEntitlementError("套餐权益不足，无法扣减本张成功报告。请先充值后继续生成。");
    }

    const updated = await tx.userCreditAccount.update({
      where: { id: account.id },
      data: consumeReserved
        ? { reservedCredits: { decrement: input.credits } }
        : { availableCredits: { decrement: input.credits } }
    });

    await tx.order.update({
      where: { id: input.orderId },
      data: { creditCaptured: { increment: input.credits } }
    });

    const updatedTask = await tx.generateTaskItem.update({
      where: { id: input.taskId },
      data: { creditCapturedAt: new Date() }
    });

    await tx.creditLedger.create({
      data: {
        userId: input.userId,
        accountId: updated.id,
        type: CreditLedgerType.generation_capture,
        availableDelta: consumeReserved ? 0 : -input.credits,
        reservedDelta: consumeReserved ? -input.credits : 0,
        availableAfter: updated.availableCredits,
        reservedAfter: updated.reservedCredits,
        orderId: input.orderId,
        taskId: input.taskId,
        idempotencyKey,
        metadataJson: { capturedFor: "generated-image", source: consumeReserved ? "reserved" : "available-legacy" }
      }
    });

    return updatedTask;
  });
}

export async function refundOrderUnusedCredits(orderId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order || !order.userId) return order;

    const refundCredits = order.creditReserved - order.creditCaptured - order.creditRefunded;
    if (refundCredits <= 0) {
      return tx.order.update({ where: { id: order.id }, data: { creditFinalizedAt: new Date() } });
    }

    const idempotencyKey = `generation_refund:${order.id}:${order.creditRefunded + refundCredits}`;
    const existing = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
    if (existing) {
      return tx.order.update({ where: { id: order.id }, data: { creditFinalizedAt: new Date() } });
    }

    const account = await ensureCreditAccount(tx, order.userId);
    if (account.reservedCredits < refundCredits) {
      throw new InsufficientGenerationEntitlementError("套餐权益预留不足，无法退回未生成图片权益。请联系客服处理。");
    }

    const updated = await tx.userCreditAccount.update({
      where: { id: account.id },
      data: {
        availableCredits: { increment: refundCredits },
        reservedCredits: { decrement: refundCredits }
      }
    });

    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        creditRefunded: { increment: refundCredits },
        creditFinalizedAt: new Date()
      }
    });

    await tx.creditLedger.create({
      data: {
        userId: order.userId,
        accountId: updated.id,
        type: CreditLedgerType.generation_refund,
        availableDelta: refundCredits,
        reservedDelta: -refundCredits,
        availableAfter: updated.availableCredits,
        reservedAfter: updated.reservedCredits,
        orderId: order.id,
        idempotencyKey,
        metadataJson: { reason: "unfinished-generation" }
      }
    });

    return updatedOrder;
  });
}

export async function reserveRetryTaskCredits(input: {
  userId: string;
  orderId: string;
  taskId: string;
  credits: number;
}) {
  return prisma.$transaction(async (tx) => {
    const task = await tx.generateTaskItem.findUnique({ where: { id: input.taskId } });
    if (!task || task.creditCapturedAt) return task;

    const user = await tx.sessionUser.findUnique({ where: { id: input.userId }, select: { email: true, role: true, unlimitedGenerations: true } });
    if (hasUnlimitedGenerations(user)) return task;

    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) throw new Error("订单不存在");

    const outstandingReserved = order.creditReserved - order.creditCaptured - order.creditRefunded;
    if (outstandingReserved >= input.credits) {
      await tx.order.update({ where: { id: order.id }, data: { creditFinalizedAt: null } });
      return task;
    }

    const creditsToReserve = input.credits - Math.max(0, outstandingReserved);
    const idempotencyKey = `generation_retry_reserve:${input.taskId}:${task.attemptCount + 1}`;
    const existing = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
    if (existing) return task;

    const account = await ensureCreditAccount(tx, input.userId);
    if (account.availableCredits < creditsToReserve) {
      throw new InsufficientGenerationEntitlementError("该图片权益已退回；重试需要重新使用这张图片的权益，请先充值后继续。");
    }

    const updated = await tx.userCreditAccount.update({
      where: { id: account.id },
      data: {
        availableCredits: { decrement: creditsToReserve },
        reservedCredits: { increment: creditsToReserve }
      }
    });

    await tx.order.update({
      where: { id: input.orderId },
      data: {
        creditReserved: { increment: creditsToReserve },
        creditFinalizedAt: null
      }
    });

    await tx.creditLedger.create({
      data: {
        userId: input.userId,
        accountId: updated.id,
        type: CreditLedgerType.generation_reserve,
        availableDelta: -creditsToReserve,
        reservedDelta: creditsToReserve,
        availableAfter: updated.availableCredits,
        reservedAfter: updated.reservedCredits,
        orderId: input.orderId,
        taskId: input.taskId,
        idempotencyKey,
        metadataJson: { reason: "retry-failed-image", creditsPerImage: IMAGE_CREDIT_COST }
      }
    });

    return task;
  });
}

export async function grantAdminGenerationCredits(input: {
  adminUserId: string;
  adminEmail?: string | null;
  targetUserId: string;
  generationCount: number;
  reason?: string;
  requestId?: string;
}) {
  const credits = generationCountToCredits(input.generationCount);
  const idempotencyKey = input.requestId
    ? `admin_gift:${input.adminUserId}:${input.targetUserId}:${input.requestId}`
    : `admin_gift:${input.adminUserId}:${input.targetUserId}:${crypto.randomUUID()}`;

  return prisma.$transaction(async (tx) => {
    const targetUser = await tx.sessionUser.findUnique({
      where: { id: input.targetUserId },
      select: { id: true, email: true, displayName: true, role: true, unlimitedGenerations: true }
    });
    if (!targetUser) throw new CreditTargetUserNotFoundError();

    const account = await ensureCreditAccount(tx, input.targetUserId);
    const existing = await tx.creditLedger.findUnique({ where: { idempotencyKey } });
    if (existing) {
      const current = await tx.userCreditAccount.findUniqueOrThrow({ where: { id: account.id } });
      return { user: targetUser, account: current, ledger: existing, giftedCredits: credits, giftedGenerations: input.generationCount };
    }

    const updated = await tx.userCreditAccount.update({
      where: { id: account.id },
      data: { availableCredits: { increment: credits } }
    });

    const ledger = await tx.creditLedger.create({
      data: {
        userId: input.targetUserId,
        accountId: updated.id,
        type: CreditLedgerType.admin_adjustment,
        availableDelta: credits,
        reservedDelta: 0,
        availableAfter: updated.availableCredits,
        reservedAfter: updated.reservedCredits,
        idempotencyKey,
        metadataJson: {
          action: "gift_generations",
          adminUserId: input.adminUserId,
          adminEmail: input.adminEmail ?? null,
          targetUserId: input.targetUserId,
          generationCount: input.generationCount,
          creditsPerGeneration: CREDITS_PER_GENERATION,
          reason: input.reason?.trim() || null
        }
      }
    });

    return { user: targetUser, account: updated, ledger, giftedCredits: credits, giftedGenerations: input.generationCount };
  });
}

export function toPublicCreditUser(input: {
  id: string;
  email: string | null;
  displayName?: string | null;
  role?: string | null;
  unlimitedGenerations?: boolean | null;
  createdAt?: Date;
  lastLoginAt?: Date | null;
  creditAccount?: { availableCredits: number; reservedCredits: number } | null;
}) {
  const availableCredits = input.creditAccount?.availableCredits ?? 0;
  const reservedCredits = input.creditAccount?.reservedCredits ?? 0;
  return {
    id: input.id,
    email: input.email ?? "",
    displayName: input.displayName ?? null,
    role: input.role ?? "user",
    unlimitedGenerations: hasUnlimitedGenerations(input),
    availableCredits,
    reservedCredits,
    availableGenerations: creditsToGenerationCount(availableCredits),
    partialCredits: availableCredits % CREDITS_PER_GENERATION,
    createdAt: input.createdAt ?? null,
    lastLoginAt: input.lastLoginAt ?? null
  };
}

export function isInsufficientGenerationEntitlementError(error: unknown): error is InsufficientGenerationEntitlementError {
  return error instanceof InsufficientGenerationEntitlementError;
}

export function isCreditTargetUserNotFoundError(error: unknown): error is CreditTargetUserNotFoundError {
  return error instanceof CreditTargetUserNotFoundError;
}
