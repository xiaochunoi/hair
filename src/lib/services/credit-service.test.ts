import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/privileges", () => ({ hasUnlimitedGenerations: () => false }));
vi.mock("@/lib/billing/packages", async () => import("../billing/packages"));
import { grantPartnerRegistrationMilestoneCredits, grantReferralRegistrationMilestoneCredits } from "./credit-service";

describe("partner registration milestone rewards", () => {
  function transaction(registrations: number, existingRewards = 0) {
    return {
      $queryRaw: vi.fn().mockResolvedValue([]),
      partner: { findUnique: vi.fn().mockResolvedValue({ userId: "partner-user" }) },
      partnerRegistration: {
        upsert: vi.fn().mockResolvedValue({}),
        count: vi.fn().mockResolvedValue(registrations),
        findFirst: vi.fn().mockResolvedValue({ userId: "invitee" })
      },
      partnerAttribution: { count: vi.fn().mockResolvedValue(100) },
      partnerRegistrationReward: {
        count: vi.fn().mockResolvedValue(existingRewards),
        create: vi.fn().mockResolvedValue({ id: "reward" })
      },
      creditLedger: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
      userCreditAccount: {
        findUnique: vi.fn().mockResolvedValue({ id: "account" }),
        update: vi.fn().mockResolvedValue({ id: "account", availableCredits: 20, reservedCredits: 0 })
      }
    };
  }

  it("locks the partner before recording the ninth registration without rewarding it", async () => {
    const tx = transaction(9);
    await grantPartnerRegistrationMilestoneCredits(tx as unknown as Prisma.TransactionClient, { partnerId: "partner", inviteeUserId: "invitee" });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.partnerRegistration.upsert.mock.invocationCallOrder[0]);
    expect(tx.partnerRegistration.upsert.mock.invocationCallOrder[0]).toBeLessThan(tx.partnerRegistration.count.mock.invocationCallOrder[0]);
    expect(tx.partnerAttribution.count).not.toHaveBeenCalled();
    expect(tx.partnerRegistrationReward.create).not.toHaveBeenCalled();
  });

  it("grants the tenth registration exactly one reward", async () => {
    const tx = transaction(10);
    const rewards = await grantPartnerRegistrationMilestoneCredits(tx as unknown as Prisma.TransactionClient, { partnerId: "partner", inviteeUserId: "invitee" });
    expect(rewards).toHaveLength(1);
    expect(tx.partnerRegistrationReward.create).toHaveBeenCalledOnce();
    expect(tx.creditLedger.create).toHaveBeenCalledOnce();
  });

  it("does not grant the same milestone twice", async () => {
    const tx = transaction(10, 1);
    expect(await grantPartnerRegistrationMilestoneCredits(tx as unknown as Prisma.TransactionClient, { partnerId: "partner", inviteeUserId: "invitee" })).toEqual([]);
    expect(tx.userCreditAccount.update).not.toHaveBeenCalled();
  });

  it("continues legacy rewards at the next ten-person milestone", async () => {
    const tx = transaction(20, 1);
    const rewards = await grantPartnerRegistrationMilestoneCredits(tx as unknown as Prisma.TransactionClient, { partnerId: "partner", inviteeUserId: "invitee" });
    expect(rewards).toHaveLength(1);
    expect(tx.partnerRegistrationReward.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ milestoneIndex: 2, milestoneInviteCount: 20 })
    }));
  });
});

describe("user referral registration milestone rewards", () => {
  function transaction(registrations: number, existingRewards = 0) {
    return {
      $queryRaw: vi.fn().mockResolvedValue([]),
      sessionUser: {
        count: vi.fn().mockResolvedValue(registrations),
        findFirst: vi.fn().mockResolvedValue({ id: "invitee" })
      },
      referralReward: {
        count: vi.fn().mockResolvedValue(existingRewards),
        create: vi.fn().mockResolvedValue({ id: "reward" })
      },
      creditLedger: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
      userCreditAccount: {
        findUnique: vi.fn().mockResolvedValue({ id: "account" }),
        update: vi.fn().mockResolvedValue({ id: "account", availableCredits: 20, reservedCredits: 0 })
      }
    };
  }

  it("grants the tenth referral registration exactly one reward", async () => {
    const tx = transaction(10);
    const rewards = await grantReferralRegistrationMilestoneCredits(tx as unknown as Prisma.TransactionClient, { inviterUserId: "inviter", inviteeUserId: "invitee" });
    expect(rewards).toHaveLength(1);
    expect(tx.referralReward.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ milestoneIndex: 1, milestoneInviteCount: 10 })
    }));
  });

  it("continues legacy rewards at the next ten-person milestone", async () => {
    const tx = transaction(20, 1);
    const rewards = await grantReferralRegistrationMilestoneCredits(tx as unknown as Prisma.TransactionClient, { inviterUserId: "inviter", inviteeUserId: "invitee" });
    expect(rewards).toHaveLength(1);
    expect(tx.referralReward.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ milestoneIndex: 2, milestoneInviteCount: 20 })
    }));
  });
});
