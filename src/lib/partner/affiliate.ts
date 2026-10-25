import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { PartnerCommissionMode, Prisma, PrismaClient } from "@prisma/client";
import { assertValidEmail, normalizeEmail } from "@/lib/auth/password";
import { activePartnerWhere, isPartnerCooperationActive } from "@/lib/partner/lifecycle";
import { cookies } from "next/headers";

export const PARTNER_ATTRIBUTION_COOKIE = "partner_attribution";
export const PARTNER_VISITOR_COOKIE = "partner_visitor";
export const PARTNER_ATTRIBUTION_DAYS = 30;
export const DEFAULT_FIXED_COMMISSION_FEN = 1000;
export const DEFAULT_COMMISSION_RATE_BASIS_POINTS = 1000;
export const MAX_COMMISSION_RATE_BASIS_POINTS = 10_000;
export const WITHDRAWAL_MATURITY_MS = 7 * 24 * 60 * 60 * 1000;
export const MINIMUM_WITHDRAWAL_FEN = 10_000;

type DbClient = PrismaClient | Prisma.TransactionClient;

type AttributionCandidate = {
  linkId: string;
  expiresAt: number;
};

export type PartnerCommissionRuleInput = {
  commissionMode: PartnerCommissionMode;
  fixedCommissionFen?: number;
  commissionRateBasisPts?: number;
};

function attributionSecret() {
  const secret = process.env.PARTNER_ATTRIBUTION_SECRET || process.env.EMAIL_VERIFICATION_SECRET;
  if (secret) {
    if (process.env.NODE_ENV === "production" && (secret.length < 32 || secret === "image-cckey-net-partner-attribution-change-me" || secret === "image-cckey-net-change-me")) {
      throw new Error("生产环境必须配置至少 32 字符的随机 PARTNER_ATTRIBUTION_SECRET 或 EMAIL_VERIFICATION_SECRET");
    }
    return secret;
  }
  if (process.env.NODE_ENV === "production") throw new Error("生产环境必须配置 PARTNER_ATTRIBUTION_SECRET 或 EMAIL_VERIFICATION_SECRET");
  return "partner-attribution-development-secret";
}

function sign(value: string) {
  return createHmac("sha256", attributionSecret()).update(value).digest("base64url");
}

function constantTimeEqual(a: string, b: string) {
  const aBytes = Buffer.from(a);
  const bBytes = Buffer.from(b);
  return aBytes.length === bBytes.length && timingSafeEqual(aBytes, bBytes);
}

export class PartnerAccountValidationError extends Error {
  constructor(message: string, readonly code: "INVALID_EMAIL" | "ACCOUNT_NOT_FOUND" | "ACCOUNT_NOT_VERIFIED" | "ACCOUNT_ALREADY_BOUND") {
    super(message);
    this.name = "PartnerAccountValidationError";
  }
}

export async function findEligiblePartnerAccount(client: DbClient, rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  try {
    assertValidEmail(email);
  } catch {
    throw new PartnerAccountValidationError("请输入有效的主播网站账号邮箱", "INVALID_EMAIL");
  }

  const user = await client.sessionUser.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerifiedAt: true, createdAt: true, partnerProfile: { select: { id: true } } }
  });
  if (!user) throw new PartnerAccountValidationError("未找到该邮箱对应的网站账号，请让主播先注册网站后再创建合作档案。", "ACCOUNT_NOT_FOUND");
  if (!user.emailVerifiedAt) throw new PartnerAccountValidationError("该网站账号尚未完成邮箱验证，请让主播先验证邮箱。", "ACCOUNT_NOT_VERIFIED");
  if (user.partnerProfile) throw new PartnerAccountValidationError("该网站账号已绑定其他主播，不能重复绑定。", "ACCOUNT_ALREADY_BOUND");
  return { id: user.id, email: user.email ?? email, createdAt: user.createdAt };
}

export function partnerAccountValidationResponse(error: unknown) {
  if (error instanceof PartnerAccountValidationError) return { message: error.message, code: error.code };
  return null;
}

export function createPartnerCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return Array.from(bytes, (value) => alphabet[value % alphabet.length]).join("");
}

export function validatePartnerLandingPath(value: string) {
  const path = value.trim() || "/recharge";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.includes("://")) {
    throw new Error("推广落地页必须是站内路径");
  }
  return path;
}

export function validateCommissionRule(input: PartnerCommissionRuleInput) {
  if (input.commissionMode === "fixed") {
    const fixedCommissionFen = input.fixedCommissionFen ?? DEFAULT_FIXED_COMMISSION_FEN;
    if (!Number.isInteger(fixedCommissionFen) || fixedCommissionFen < 0 || fixedCommissionFen > 1_000_000) {
      throw new Error("固定佣金必须是 0 至 10000 元之间的整数分");
    }
    return {
      commissionMode: "fixed" as const,
      fixedCommissionFen,
      commissionRateBasisPts: DEFAULT_COMMISSION_RATE_BASIS_POINTS
    };
  }

  if (input.commissionMode === "percentage") {
    const commissionRateBasisPts = input.commissionRateBasisPts ?? DEFAULT_COMMISSION_RATE_BASIS_POINTS;
    if (!Number.isInteger(commissionRateBasisPts) || commissionRateBasisPts < 0 || commissionRateBasisPts > MAX_COMMISSION_RATE_BASIS_POINTS) {
      throw new Error("分佣比例必须介于 0% 至 100% 之间");
    }
    return {
      commissionMode: "percentage" as const,
      fixedCommissionFen: DEFAULT_FIXED_COMMISSION_FEN,
      commissionRateBasisPts
    };
  }

  throw new Error("不支持的佣金方式");
}

export function calculateCommissionAmountFen(orderAmountFen: number, mode: PartnerCommissionMode, fixedCommissionFen: number, commissionRateBasisPts: number) {
  if (!Number.isInteger(orderAmountFen) || orderAmountFen < 0) throw new Error("订单金额无效");
  return mode === "fixed"
    ? fixedCommissionFen
    : Math.round(orderAmountFen * commissionRateBasisPts / 10_000);
}

export function maskEmail(email: string | null | undefined) {
  if (!email) return "匿名用户";
  const [local, domain] = email.split("@");
  if (!domain) return `${email.slice(0, 1)}***`;
  return `${local.slice(0, 1)}***@${domain}`;
}

function decodeCandidate(value: string | undefined | null): AttributionCandidate | null {
  if (!value) return null;
  const [encoded, signature] = value.split(".");
  if (!encoded || !signature || !constantTimeEqual(sign(encoded), signature)) return null;
  try {
    const candidate = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as AttributionCandidate;
    if (!candidate.linkId || !Number.isFinite(candidate.expiresAt) || candidate.expiresAt <= Date.now()) return null;
    return candidate;
  } catch {
    return null;
  }
}

export async function readAttributionCandidate() {
  const cookieStore = await cookies();
  return decodeCandidate(cookieStore.get(PARTNER_ATTRIBUTION_COOKIE)?.value);
}

export function serializeAttributionCandidate(linkId: string) {
  const candidate: AttributionCandidate = {
    linkId,
    expiresAt: Date.now() + PARTNER_ATTRIBUTION_DAYS * 24 * 60 * 60 * 1000
  };
  const encoded = Buffer.from(JSON.stringify(candidate)).toString("base64url");
  return { value: `${encoded}.${sign(encoded)}`, expiresAt: new Date(candidate.expiresAt) };
}

export function newVisitorToken() {
  return randomBytes(24).toString("base64url");
}

export function hashVisitorToken(token: string) {
  return createHmac("sha256", attributionSecret()).update(token).digest("hex");
}

export async function findActivePartnerLink(client: DbClient, code: string) {
  const now = new Date();
  return client.partnerLink.findFirst({
    where: { code: code.trim().toUpperCase(), status: "active", partner: activePartnerWhere(now) },
    include: { partner: { select: { id: true, status: true, startsAt: true, endsAt: true } } }
  });
}

export async function createPartnerAttribution(client: Prisma.TransactionClient, input: { userId: string; partnerLinkId: string; candidateExpiresAt?: Date }) {
  await client.$queryRaw`SELECT "id" FROM "SessionUser" WHERE "id" = ${input.userId} FOR UPDATE`;
  const now = new Date();
  const existing = await client.partnerAttribution.findUnique({ where: { userId: input.userId } });
  if (existing && (existing.status === "locked" || (existing.status === "pending" && existing.candidateExpiresAt > now))) return existing;
  if (input.candidateExpiresAt && input.candidateExpiresAt <= now) return null;

  const link = await client.partnerLink.findFirst({
    where: { id: input.partnerLinkId, status: "active", partner: activePartnerWhere(now) },
    select: { id: true, partnerId: true }
  });
  if (!link) return null;

  const data = {
    partnerId: link.partnerId,
    partnerLinkId: link.id,
    status: "pending" as const,
    candidateExpiresAt: input.candidateExpiresAt ?? new Date(now.getTime() + PARTNER_ATTRIBUTION_DAYS * 24 * 60 * 60 * 1000),
    attributedAt: now,
    lockedAt: null,
    firstRechargeOrderId: null
  };
  if (existing) {
    const updated = await client.partnerAttribution.updateMany({
      where: { id: existing.id, status: { in: ["pending", "expired"] }, candidateExpiresAt: { lte: now } },
      data
    });
    if (updated.count !== 1) return client.partnerAttribution.findUnique({ where: { userId: input.userId } });
    return client.partnerAttribution.findUniqueOrThrow({ where: { id: existing.id } });
  }
  return client.partnerAttribution.create({ data: { userId: input.userId, ...data } });
}

export async function attachCurrentUserAttribution(userId: string) {
  const candidate = await readAttributionCandidate();
  if (!candidate) return null;
  return prismaAttributionFromCandidate(userId, candidate);
}

async function prismaAttributionFromCandidate(userId: string, candidate: AttributionCandidate) {
  const { prisma } = await import("@/lib/db/prisma");
  return prisma.$transaction((tx) => createPartnerAttribution(tx, { userId, partnerLinkId: candidate.linkId, candidateExpiresAt: new Date(candidate.expiresAt) }));
}

export async function createCommissionForPaidRecharge(tx: Prisma.TransactionClient, input: {
  rechargeOrderId: string;
  customerUserId: string;
  orderAmountFen: number;
}) {
  await tx.$queryRaw`SELECT "id" FROM "SessionUser" WHERE "id" = ${input.customerUserId} FOR UPDATE`;
  const existing = await tx.partnerCommission.findUnique({ where: { rechargeOrderId: input.rechargeOrderId } });
  if (existing) return existing;

  const attribution = await tx.partnerAttribution.findUnique({
    where: { userId: input.customerUserId },
    include: { partner: true, partnerLink: true }
  });
  if (!attribution || attribution.status === "expired") return null;

  const now = new Date();
  if (!isPartnerCooperationActive(attribution.partner, now)) return null;
  if (attribution.status === "pending" && attribution.candidateExpiresAt <= now) {
    await tx.partnerAttribution.update({ where: { id: attribution.id }, data: { status: "expired" } });
    return null;
  }

  if (attribution.status === "pending") {
    const locked = await tx.partnerAttribution.updateMany({
      where: { id: attribution.id, status: "pending", firstRechargeOrderId: null },
      data: { status: "locked", lockedAt: now, firstRechargeOrderId: input.rechargeOrderId }
    });
    if (locked.count !== 1) {
      const current = await tx.partnerAttribution.findUnique({ where: { id: attribution.id } });
      if (!current || current.status === "expired") return null;
    }
  }

  const calculatedCommissionAmountFen = calculateCommissionAmountFen(
    input.orderAmountFen,
    attribution.partner.commissionMode,
    attribution.partner.fixedCommissionFen,
    attribution.partner.commissionRateBasisPts
  );
  const commissionAmountFen = Math.min(calculatedCommissionAmountFen, input.orderAmountFen);

  return tx.partnerCommission.create({
    data: {
      partnerId: attribution.partnerId,
      partnerLinkId: attribution.partnerLinkId,
      customerUserId: input.customerUserId,
      rechargeOrderId: input.rechargeOrderId,
      orderAmountFen: input.orderAmountFen,
      commissionMode: attribution.partner.commissionMode,
      fixedCommissionFenSnapshot: attribution.partner.commissionMode === "fixed" ? attribution.partner.fixedCommissionFen : null,
      commissionRateBasisPtsSnapshot: attribution.partner.commissionMode === "percentage" ? attribution.partner.commissionRateBasisPts : null,
      commissionAmountFen,
      eligibleAt: new Date(now.getTime() + WITHDRAWAL_MATURITY_MS)
    }
  });
}

export function canReversePartnerCommission(commission: { status: "pending" | "settled" | "reversed"; settlementId: string | null }) {
  return commission.status === "pending" && !commission.settlementId;
}

export async function reversePartnerCommissionForRecharge(input: { rechargeOrderId: string; reason: string }) {
  const { prisma } = await import("@/lib/db/prisma");
  const reversalReason = input.reason.trim().slice(0, 500) || "后台冲销";
  return prisma.$transaction(async (tx) => {
    const commission = await tx.partnerCommission.findUnique({ where: { rechargeOrderId: input.rechargeOrderId } });
    if (!commission) throw new Error("该充值订单没有推广佣金记录");
    if (commission.status === "settled") throw new Error("已结算佣金不能直接冲销，请先作结算更正");
    if (commission.status === "reversed") return commission;
    if (!canReversePartnerCommission(commission)) throw new Error("佣金已锁定到提现申请，不能直接冲销；请先驳回该提现申请后再处理。");

    const reversed = await tx.partnerCommission.updateMany({
      where: { id: commission.id, status: "pending", settlementId: null },
      data: { status: "reversed", reversedAt: new Date(), reversalReason }
    });
    if (reversed.count !== 1) throw new Error("佣金已锁定到提现申请，不能直接冲销；请刷新后重试。");
    return tx.partnerCommission.findUniqueOrThrow({ where: { id: commission.id } });
  });
}

export function formatFen(amountFen: number) {
  return `￥${(amountFen / 100).toFixed(2)}`;
}
