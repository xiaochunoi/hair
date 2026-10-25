import { PartnerPaymentMethod, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { MINIMUM_WITHDRAWAL_FEN } from "@/lib/partner/affiliate";
import { getPartnerEffectiveStatus } from "@/lib/partner/lifecycle";

const WITHDRAWAL_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

type TransactionClient = Prisma.TransactionClient;

export class PartnerWithdrawalError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "PartnerWithdrawalError";
  }
}

function nextEligibleTime(partner: { lastWithdrawalSubmittedAt: Date | null }) {
  return partner.lastWithdrawalSubmittedAt ? new Date(partner.lastWithdrawalSubmittedAt.getTime() + WITHDRAWAL_COOLDOWN_MS) : null;
}

export async function getPartnerWithdrawalAvailability(partnerId: string, now = new Date()) {
  const [partner, nextCommission] = await Promise.all([
    prisma.partner.findUnique({
      where: { id: partnerId },
      select: {
        status: true,
        lastWithdrawalSubmittedAt: true,
        settlements: {
          where: { status: { in: ["reviewing", "awaiting_payment"] } },
          orderBy: { submittedAt: "desc" },
          take: 1,
          select: { id: true, status: true, requestedAmountFen: true, submittedAt: true }
        }
      }
    }),
    prisma.partnerCommission.findFirst({
      where: { partnerId, status: "pending", settlementId: null, eligibleAt: { gt: now } },
      orderBy: { eligibleAt: "asc" },
      select: { eligibleAt: true }
    })
  ]);
  if (!partner) throw new PartnerWithdrawalError("主播合作档案不存在", "PARTNER_NOT_FOUND");

  const [withdrawable, frozen, locked] = await Promise.all([
    prisma.partnerCommission.aggregate({ where: { partnerId, status: "pending", settlementId: null, eligibleAt: { lte: now } }, _sum: { commissionAmountFen: true }, _count: true }),
    prisma.partnerCommission.aggregate({ where: { partnerId, status: "pending", settlementId: null, eligibleAt: { gt: now } }, _sum: { commissionAmountFen: true }, _count: true }),
    prisma.partnerCommission.aggregate({ where: { partnerId, status: "pending", settlementId: { not: null } }, _sum: { commissionAmountFen: true }, _count: true })
  ]);
  const openWithdrawal = partner.settlements[0] ?? null;
  const nextSubmissionAt = nextEligibleTime(partner);
  const withdrawableFen = withdrawable._sum.commissionAmountFen ?? 0;
  let disabledReason: string | null = null;
  if (openWithdrawal) disabledReason = openWithdrawal.status === "reviewing" ? "已有提现申请正在审核中。" : "提现申请已通过审核，等待平台打款。";
  else if (nextSubmissionAt && nextSubmissionAt > now) disabledReason = `下一次可申请时间：${nextSubmissionAt.toLocaleString("zh-CN", { hour12: false })}`;
  else if (withdrawableFen < MINIMUM_WITHDRAWAL_FEN) disabledReason = `可提现佣金满 ¥${(MINIMUM_WITHDRAWAL_FEN / 100).toFixed(2)} 后可申请。`;

  return {
    partnerStatus: partner.status,
    withdrawableFen,
    withdrawableCount: withdrawable._count,
    frozenFen: frozen._sum.commissionAmountFen ?? 0,
    frozenCount: frozen._count,
    lockedFen: locked._sum.commissionAmountFen ?? 0,
    lockedCount: locked._count,
    nextCommissionEligibleAt: nextCommission?.eligibleAt ?? null,
    nextSubmissionAt,
    openWithdrawal,
    canSubmit: !disabledReason,
    disabledReason,
    minimumWithdrawalFen: MINIMUM_WITHDRAWAL_FEN
  };
}

export async function submitPartnerWithdrawal(input: { partnerId: string; requestId: string; now?: Date }) {
  const now = input.now ?? new Date();
  const requestId = input.requestId.trim().slice(0, 120);
  if (!requestId) throw new PartnerWithdrawalError("缺少提现请求标识，请刷新后重试。", "REQUEST_ID_REQUIRED");

  return prisma.$transaction(async (tx) => {
    const existing = await tx.partnerSettlement.findUnique({ where: { idempotencyKey: requestId } });
    if (existing) {
      if (existing.partnerId !== input.partnerId) throw new PartnerWithdrawalError("提现请求标识无效", "REQUEST_ID_CONFLICT");
      return existing;
    }

    const partner = await tx.partner.findUnique({ where: { id: input.partnerId } });
    if (!partner) throw new PartnerWithdrawalError("主播合作档案不存在", "PARTNER_NOT_FOUND");
    const open = await tx.partnerSettlement.findFirst({ where: { partnerId: input.partnerId, status: { in: ["reviewing", "awaiting_payment"] } }, select: { id: true } });
    if (open) throw new PartnerWithdrawalError("已有提现申请正在处理中。", "OPEN_WITHDRAWAL_EXISTS");
    const earliest = nextEligibleTime(partner);
    if (earliest && earliest > now) throw new PartnerWithdrawalError(`每 7 天可申请一次，请于 ${earliest.toLocaleString("zh-CN", { hour12: false })} 后再试。`, "WITHDRAWAL_COOLDOWN");

    const commissions = await tx.partnerCommission.findMany({
      where: { partnerId: input.partnerId, status: "pending", settlementId: null, eligibleAt: { lte: now } },
      select: { id: true, commissionAmountFen: true, createdAt: true }
    });
    const requestedAmountFen = commissions.reduce((sum, commission) => sum + commission.commissionAmountFen, 0);
    if (!commissions.length) throw new PartnerWithdrawalError("暂时没有已满 7 天的可提现佣金。", "NO_ELIGIBLE_COMMISSIONS");
    if (requestedAmountFen < MINIMUM_WITHDRAWAL_FEN) throw new PartnerWithdrawalError(`可提现佣金不足 ¥${(MINIMUM_WITHDRAWAL_FEN / 100).toFixed(2)}。`, "MINIMUM_NOT_MET");

    const settlement = await tx.partnerSettlement.create({
      data: {
        partnerId: input.partnerId,
        status: "reviewing",
        requestedAmountFen,
        amountFen: requestedAmountFen,
        periodStart: commissions.reduce((earliestCreated, commission) => commission.createdAt < earliestCreated ? commission.createdAt : earliestCreated, commissions[0].createdAt),
        periodEnd: now,
        submittedAt: now,
        createdByPartner: true,
        payoutSnapshot: partner.payoutInstructions,
        idempotencyKey: requestId,
        createdByUserId: partner.userId
      }
    });
    const locked = await tx.partnerCommission.updateMany({
      where: { id: { in: commissions.map((commission) => commission.id) }, status: "pending", settlementId: null },
      data: { settlementId: settlement.id }
    });
    if (locked.count !== commissions.length) throw new PartnerWithdrawalError("佣金状态已变化，请刷新后重试。", "COMMISSION_LOCK_CONFLICT");
    await tx.partner.update({ where: { id: partner.id }, data: { lastWithdrawalSubmittedAt: now } });
    return settlement;
  });
}

export async function approvePartnerWithdrawal(input: { settlementId: string; adminUserId: string }) {
  return prisma.$transaction(async (tx) => {
    const settlement = await tx.partnerSettlement.findUnique({ where: { id: input.settlementId } });
    if (!settlement) throw new PartnerWithdrawalError("提现申请不存在", "WITHDRAWAL_NOT_FOUND");
    if (settlement.status === "awaiting_payment" || settlement.status === "paid") return settlement;
    if (settlement.status !== "reviewing") throw new PartnerWithdrawalError("当前提现申请无法审核通过。", "WITHDRAWAL_STATE_INVALID");
    return tx.partnerSettlement.update({ where: { id: settlement.id }, data: { status: "awaiting_payment", reviewedAt: new Date(), reviewedByUserId: input.adminUserId } });
  });
}

export async function rejectPartnerWithdrawal(input: { settlementId: string; adminUserId: string; reason: string }) {
  const reason = input.reason.trim().slice(0, 500);
  if (!reason) throw new PartnerWithdrawalError("请填写驳回原因。", "REJECTION_REASON_REQUIRED");
  return prisma.$transaction(async (tx) => {
    const settlement = await tx.partnerSettlement.findUnique({ where: { id: input.settlementId } });
    if (!settlement) throw new PartnerWithdrawalError("提现申请不存在", "WITHDRAWAL_NOT_FOUND");
    if (settlement.status === "rejected") return settlement;
    if (settlement.status !== "reviewing") throw new PartnerWithdrawalError("当前提现申请无法驳回。", "WITHDRAWAL_STATE_INVALID");
    await tx.partnerCommission.updateMany({ where: { settlementId: settlement.id, status: "pending" }, data: { settlementId: null } });
    return tx.partnerSettlement.update({ where: { id: settlement.id }, data: { status: "rejected", reviewedAt: new Date(), reviewedByUserId: input.adminUserId, rejectionReason: reason } });
  });
}

export async function completePartnerWithdrawal(input: { settlementId: string; adminUserId: string; paymentMethod: PartnerPaymentMethod; paymentReference: string; actualAmountFen: number; paymentNote?: string }) {
  const paymentReference = input.paymentReference.trim().slice(0, 200);
  const paymentNote = input.paymentNote?.trim().slice(0, 500) || null;
  if (!paymentReference) throw new PartnerWithdrawalError("请填写线下打款流水号或凭证。", "PAYMENT_REFERENCE_REQUIRED");
  if (!Number.isInteger(input.actualAmountFen) || input.actualAmountFen <= 0) throw new PartnerWithdrawalError("实际打款金额无效。", "ACTUAL_AMOUNT_INVALID");
  return prisma.$transaction(async (tx) => {
    const settlement = await tx.partnerSettlement.findUnique({ where: { id: input.settlementId } });
    if (!settlement) throw new PartnerWithdrawalError("提现申请不存在", "WITHDRAWAL_NOT_FOUND");
    if (settlement.status === "paid") return settlement;
    if (settlement.status !== "awaiting_payment") throw new PartnerWithdrawalError("提现申请尚未审核通过，不能登记打款。", "WITHDRAWAL_STATE_INVALID");
    if (input.actualAmountFen !== settlement.requestedAmountFen) throw new PartnerWithdrawalError("实际打款金额必须与申请金额完全一致。", "ACTUAL_AMOUNT_MISMATCH");
    const paidAt = new Date();
    await tx.partnerCommission.updateMany({ where: { settlementId: settlement.id, status: "pending" }, data: { status: "settled" } });
    return tx.partnerSettlement.update({
      where: { id: settlement.id },
      data: { status: "paid", paymentMethod: input.paymentMethod, paymentReference, paymentNote, actualAmountFen: input.actualAmountFen, paidAt, paidByUserId: input.adminUserId }
    });
  });
}

export async function forceFinalPartnerWithdrawal(input: { partnerId: string; adminUserId: string; requestId: string; now?: Date }) {
  const now = input.now ?? new Date();
  const requestId = input.requestId.trim().slice(0, 120);
  if (!requestId) throw new PartnerWithdrawalError("缺少最终结清请求标识，请刷新后重试。", "REQUEST_ID_REQUIRED");

  return prisma.$transaction(async (tx) => {
    const existing = await tx.partnerSettlement.findUnique({ where: { idempotencyKey: requestId } });
    if (existing) {
      if (existing.partnerId !== input.partnerId) throw new PartnerWithdrawalError("最终结清请求标识无效", "REQUEST_ID_CONFLICT");
      return existing;
    }
    const partner = await tx.partner.findUnique({ where: { id: input.partnerId } });
    if (!partner) throw new PartnerWithdrawalError("主播合作档案不存在", "PARTNER_NOT_FOUND");
    const effectiveStatus = getPartnerEffectiveStatus(partner, now);
    if (effectiveStatus !== "terminated" && effectiveStatus !== "expired") throw new PartnerWithdrawalError("仅已终止或已到期的主播可以最终强制结清。", "PARTNER_NOT_FINALIZABLE");
    if (effectiveStatus === "expired") {
      await tx.partnerLifecycleEvent.create({
        data: {
          partnerId: partner.id,
          action: "expired_finalized",
          fromStatus: partner.status,
          toStatus: partner.status,
          previousStartsAt: partner.startsAt,
          newStartsAt: partner.startsAt,
          previousEndsAt: partner.endsAt,
          newEndsAt: partner.endsAt,
          reason: "合作到期后创建最终结清",
          actorUserId: input.adminUserId
        }
      });
    }
    const open = await tx.partnerSettlement.findFirst({ where: { partnerId: input.partnerId, status: { in: ["reviewing", "awaiting_payment"] } }, select: { id: true } });
    if (open) throw new PartnerWithdrawalError("该主播已有提现申请正在处理中。", "OPEN_WITHDRAWAL_EXISTS");
    const commissions = await tx.partnerCommission.findMany({ where: { partnerId: input.partnerId, status: "pending", settlementId: null, eligibleAt: { lte: now } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, commissionAmountFen: true, createdAt: true } });
    const requestedAmountFen = commissions.reduce((sum, commission) => sum + commission.commissionAmountFen, 0);
    if (!requestedAmountFen) throw new PartnerWithdrawalError("没有可强制结清的成熟佣金。", "NO_ELIGIBLE_COMMISSIONS");
    const settlement = await tx.partnerSettlement.create({
      data: {
        partnerId: input.partnerId,
        status: "awaiting_payment",
        requestedAmountFen,
        amountFen: requestedAmountFen,
        periodStart: commissions[0].createdAt,
        periodEnd: now,
        submittedAt: now,
        reviewedAt: now,
        reviewedByUserId: input.adminUserId,
        forceBelowMinimum: requestedAmountFen < MINIMUM_WITHDRAWAL_FEN,
        createdByPartner: false,
        payoutSnapshot: partner.payoutInstructions,
        idempotencyKey: requestId,
        createdByUserId: input.adminUserId
      }
    });
    const locked = await tx.partnerCommission.updateMany({ where: { id: { in: commissions.map((commission) => commission.id) }, status: "pending", settlementId: null }, data: { settlementId: settlement.id } });
    if (locked.count !== commissions.length) throw new PartnerWithdrawalError("佣金状态已变化，请刷新后重试。", "COMMISSION_LOCK_CONFLICT");
    return settlement;
  });
}
