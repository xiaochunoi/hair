import { prisma } from "@/lib/db/prisma";
import { getCurrentUser, publicUser } from "@/lib/auth/current-user";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ user: null });

  const [userWithCredits, invitedCount, milestoneRewards, partnerProfile] = await Promise.all([
    prisma.sessionUser.findUnique({
      where: { id: user.id },
      include: { creditAccount: true }
    }),
    prisma.sessionUser.count({ where: { referredByUserId: user.id } }),
    prisma.referralReward.findMany({
      where: { inviterUserId: user.id, milestoneInviteCount: { not: null } },
      select: { milestoneInviteCount: true }
    }),
    prisma.partner.findUnique({ where: { userId: user.id }, select: { id: true } })
  ]);
  const referralStats = {
    invitedCount,
    referralRewardsEarned: milestoneRewards.length,
    rewardedReferralCount: milestoneRewards.reduce((total, reward) => total + (reward.milestoneInviteCount ?? 0), 0)
  };

  return Response.json({ user: publicUser(userWithCredits ? { ...userWithCredits, referralStats, isPartner: Boolean(partnerProfile) } : { ...user, isPartner: Boolean(partnerProfile) }) });
}
