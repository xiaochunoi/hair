-- Expire unpaid Alipay checkout sessions created with an older package price.
UPDATE "RechargeOrder"
SET "status" = 'cancelled', "updatedAt" = CURRENT_TIMESTAMP
WHERE "status" = 'created'
  AND "provider" = 'alipay_f2f'
  AND "packageId" = 'single_generation'
  AND "amountFen" <> 1990;

-- Referral milestones are identified by the actual invitation threshold reached,
-- allowing the policy to change without legacy five-person milestones blocking
-- the new fifteen-person milestone.
DROP INDEX "ReferralReward_inviterUserId_milestoneIndex_key";
CREATE UNIQUE INDEX "ReferralReward_inviterUserId_milestoneInviteCount_key"
ON "ReferralReward"("inviterUserId", "milestoneInviteCount");
