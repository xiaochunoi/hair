import { prisma } from "@/lib/db/prisma";
import { hashSessionToken, readSessionToken } from "@/lib/auth/session";
import { hasUnlimitedGenerations, isSuperAdmin } from "@/lib/auth/privileges";
import { CREDITS_PER_GENERATION, creditsToGenerationCount } from "@/lib/billing/packages";
import { ensureUserReferralCode } from "@/lib/auth/referral-code";
import { REFERRAL_REGISTRATIONS_PER_REWARD } from "@/lib/services/credit-service";

export async function getCurrentUser() {
  const token = await readSessionToken();
  if (!token) return null;

  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: { include: { creditAccount: true } } }
  });
  if (!session || session.expiresAt <= new Date()) {
    if (session) await prisma.authSession.delete({ where: { id: session.id } }).catch(() => null);
    return null;
  }

  await prisma.authSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => null);
  if (!session.user.referralCode) {
    const referralCode = await ensureUserReferralCode(prisma, session.user.id).catch(() => null);
    if (referralCode) session.user.referralCode = referralCode;
  }
  return session.user;
}

export async function requireCurrentUser() {
  const user = await getCurrentUser();
  if (!user) throw new AuthRequiredError();
  return user;
}

export async function requireSuperAdminUser() {
  const user = await requireCurrentUser();
  if (!isSuperAdmin(user)) throw new ForbiddenError();
  return user;
}

export class AuthRequiredError extends Error {
  constructor(message = "请先登录") {
    super(message);
    this.name = "AuthRequiredError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "没有权限执行此操作") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function isAuthRequiredError(error: unknown): error is AuthRequiredError {
  return error instanceof AuthRequiredError;
}

export function isForbiddenError(error: unknown): error is ForbiddenError {
  return error instanceof ForbiddenError;
}

export function publicUser(user: {
  id: string;
  email: string | null;
  role?: string | null;
  unlimitedGenerations?: boolean | null;
  referralCode?: string | null;
  referralStats?: {
    invitedCount: number;
    referralRewardsEarned: number;
    rewardedReferralCount: number;
  };
  isPartner?: boolean;
  creditAccount?: { availableCredits: number; reservedCredits: number } | null;
}) {
  const availableCredits = user.creditAccount?.availableCredits ?? 0;
  const reservedCredits = user.creditAccount?.reservedCredits ?? 0;
  const invitedCount = user.referralStats?.invitedCount ?? 0;
  const rewardedReferralCount = user.referralStats?.rewardedReferralCount ?? 0;
  const referralRewardsEarned = user.referralStats?.referralRewardsEarned ?? 0;
  const currentReferralRewardTarget = (referralRewardsEarned + 1) * REFERRAL_REGISTRATIONS_PER_REWARD;
  const referralsUntilNextReward = Math.max(0, currentReferralRewardTarget - invitedCount);
  return {
    id: user.id,
    email: user.email ?? "",
    role: user.role ?? "user",
    unlimitedGenerations: hasUnlimitedGenerations(user),
    isSuperAdmin: isSuperAdmin(user),
    isPartner: Boolean(user.isPartner),
    referralCode: user.referralCode ?? null,
    invitedCount,
    referralRegistrationsPerReward: REFERRAL_REGISTRATIONS_PER_REWARD,
    rewardedReferralCount,
    currentReferralRewardTarget,
    referralsUntilNextReward,
    referralRewardsEarned,
    availableCredits,
    reservedCredits,
    availableGenerations: creditsToGenerationCount(availableCredits),
    partialCredits: availableCredits % CREDITS_PER_GENERATION
  };
}
