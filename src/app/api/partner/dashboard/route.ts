import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { maskEmail } from "@/lib/partner/affiliate";
import { getPartnerEffectiveStatus } from "@/lib/partner/lifecycle";
import { prisma } from "@/lib/db/prisma";
import { getPartnerWithdrawalAvailability } from "@/lib/services/partner-withdrawal-service";
import { REFERRAL_REGISTRATIONS_PER_REWARD } from "@/lib/billing/packages";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    const partner = await prisma.partner.findUnique({
      where: { userId: user.id },
      include: {
        links: { orderBy: { createdAt: "desc" }, include: { _count: { select: { clicks: true } } } },
        commissions: {
          orderBy: { createdAt: "desc" },
          take: 100,
          include: { customerUser: { select: { email: true } }, rechargeOrder: { select: { packageName: true, paidAt: true } }, partnerLink: { select: { name: true, code: true } } }
        },
        settlements: { orderBy: { submittedAt: "desc" }, take: 50 }
      }
    });
    if (!partner) return Response.json({ partner: null });

    const [registrations, commissionGroups, withdrawal, registrationRewards] = await Promise.all([
      prisma.partnerRegistration.count({ where: { partnerId: partner.id } }),
      prisma.partnerCommission.groupBy({ by: ["status"], where: { partnerId: partner.id }, _sum: { orderAmountFen: true, commissionAmountFen: true }, _count: { _all: true } }),
      getPartnerWithdrawalAvailability(partner.id),
      prisma.partnerRegistrationReward.count({ where: { partnerId: partner.id } })
    ]);
    const summary = { registrations, paidOrders: 0, gmvFen: 0, pendingCommissionFen: 0, settledCommissionFen: 0 };
    for (const group of commissionGroups) {
      if (group.status !== "reversed") summary.paidOrders += group._count._all;
      if (group.status !== "reversed") summary.gmvFen += group._sum.orderAmountFen ?? 0;
      if (group.status === "pending") summary.pendingCommissionFen += group._sum.commissionAmountFen ?? 0;
      if (group.status === "settled") summary.settledCommissionFen += group._sum.commissionAmountFen ?? 0;
    }
    return Response.json({
      partner: {
        id: partner.id,
        name: partner.name,
        platform: partner.platform,
        status: partner.status,
        effectiveStatus: getPartnerEffectiveStatus(partner),
        startsAt: partner.startsAt,
        endsAt: partner.endsAt,
        terminatedAt: partner.terminatedAt,
        commissionMode: partner.commissionMode,
        fixedCommissionFen: partner.fixedCommissionFen,
        commissionRateBasisPts: partner.commissionRateBasisPts,
        links: partner.links,
        commissions: partner.commissions.map((item) => ({ ...item, customerEmail: maskEmail(item.customerUser.email), customerUser: undefined })),
        settlements: partner.settlements,
        withdrawal,
        registrationReward: {
          registrationsPerReward: REFERRAL_REGISTRATIONS_PER_REWARD,
          currentRewardTarget: (registrationRewards + 1) * REFERRAL_REGISTRATIONS_PER_REWARD,
          currentProgress: Math.max(0, registrations - registrationRewards * REFERRAL_REGISTRATIONS_PER_REWARD),
          registrationsUntilNextReward: Math.max(0, (registrationRewards + 1) * REFERRAL_REGISTRATIONS_PER_REWARD - registrations),
          rewardsEarned: registrationRewards
        },
        summary
      }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    return jsonError(error instanceof Error ? error.message : "读取合作中心失败", 500, "PARTNER_DASHBOARD_READ_FAILED");
  }
}
