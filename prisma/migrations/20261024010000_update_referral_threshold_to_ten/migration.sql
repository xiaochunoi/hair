-- Referral and partner rewards now use row locking plus earned reward counts
-- for idempotency so legacy fifteen-person milestones can coexist with the
-- new ten-person thresholds.
DROP INDEX IF EXISTS "ReferralReward_inviterUserId_milestoneInviteCount_key";
CREATE INDEX IF NOT EXISTS "ReferralReward_inviterUserId_milestoneInviteCount_idx"
ON "ReferralReward"("inviterUserId", "milestoneInviteCount");

DROP INDEX IF EXISTS "PartnerRegistrationReward_partnerId_milestoneInviteCount_key";
CREATE INDEX IF NOT EXISTS "PartnerRegistrationReward_partnerId_milestoneInviteCount_idx"
ON "PartnerRegistrationReward"("partnerId", "milestoneInviteCount");
