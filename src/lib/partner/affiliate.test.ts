import type { Prisma } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calculateCommissionAmountFen,
  canReversePartnerCommission,
  createPartnerAttribution,
  validateCommissionRule,
  validatePartnerLandingPath,
  WITHDRAWAL_MATURITY_MS
} from "./affiliate";

import {
  getPartnerEffectiveStatus,
  isPartnerCooperationActive,
  validatePartnerSchedule
} from "./lifecycle";

afterEach(() => vi.useRealTimers());

describe("partner lifecycle", () => {
  const base = { status: "active" as const, startsAt: new Date("2026-10-01T00:00:00Z"), endsAt: new Date("2026-11-01T00:00:00Z") };

  it("distinguishes future, active, paused, expired, and terminated cooperation", () => {
    expect(getPartnerEffectiveStatus(base, new Date("2026-09-30T23:59:59Z"))).toBe("pending");
    expect(getPartnerEffectiveStatus(base, new Date("2026-10-01T00:00:00Z"))).toBe("active");
    expect(getPartnerEffectiveStatus({ ...base, status: "paused" }, new Date("2026-10-15T00:00:00Z"))).toBe("paused");
    expect(getPartnerEffectiveStatus(base, new Date("2026-11-01T00:00:00Z"))).toBe("expired");
    expect(getPartnerEffectiveStatus({ ...base, status: "terminated" }, new Date("2026-10-15T00:00:00Z"))).toBe("terminated");
  });

  it("allows open-ended cooperation only after its start time", () => {
    const openEnded = { ...base, endsAt: null };
    expect(isPartnerCooperationActive(openEnded, new Date("2026-09-30T23:59:59Z"))).toBe(false);
    expect(isPartnerCooperationActive(openEnded, new Date("2027-10-01T00:00:00Z"))).toBe(true);
  });

  it("rejects a cooperation end time that is not after the start time", () => {
    expect(() => validatePartnerSchedule(base.startsAt, base.startsAt)).toThrow("必须晚于开始时间");
    expect(() => validatePartnerSchedule(base.startsAt, new Date("2026-09-30T00:00:00Z"))).toThrow("必须晚于开始时间");
  });
});

describe("partner attribution renewal", () => {
  function clientFor(existing: Record<string, unknown> | null) {
    return {
      $queryRaw: vi.fn().mockResolvedValue([]),
      partnerAttribution: {
        findUnique: vi.fn().mockResolvedValue(existing),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ ...existing, partnerId: "partner-b" }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({ partnerId: "partner-b" })
      },
      partnerLink: { findFirst: vi.fn().mockResolvedValue({ id: "link-b", partnerId: "partner-b" }) }
    };
  }

  it.each(["pending", "expired"])("replaces an expired %s attribution", async (status) => {
    const client = clientFor({ id: "attribution", status, candidateExpiresAt: new Date("2026-09-01"), partnerId: "partner-a" });
    vi.useFakeTimers().setSystemTime(new Date("2026-10-24"));
    await createPartnerAttribution(client as unknown as Prisma.TransactionClient, { userId: "user", partnerLinkId: "link-b" });
    expect(client.partnerAttribution.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ partnerId: "partner-b", status: "pending", firstRechargeOrderId: null })
    }));
  });

  it.each(["pending", "locked"])("preserves a valid %s attribution", async (status) => {
    const existing = { id: "attribution", status, candidateExpiresAt: new Date("2026-11-24"), partnerId: "partner-a" };
    const client = clientFor(existing);
    vi.useFakeTimers().setSystemTime(new Date("2026-10-24"));
    expect(await createPartnerAttribution(client as unknown as Prisma.TransactionClient, { userId: "user", partnerLinkId: "link-b" })).toEqual(existing);
    expect(client.partnerAttribution.updateMany).not.toHaveBeenCalled();
  });

  it("never replaces a paid attribution even after its candidate expires", async () => {
    const existing = { id: "attribution", status: "locked", candidateExpiresAt: new Date("2026-09-01") };
    const client = clientFor(existing);
    expect(await createPartnerAttribution(client as unknown as Prisma.TransactionClient, { userId: "user", partnerLinkId: "link-b" })).toEqual(existing);
    expect(client.partnerLink.findFirst).not.toHaveBeenCalled();
  });

  it("rejects an already expired candidate without creating attribution", async () => {
    const client = clientFor(null);
    expect(await createPartnerAttribution(client as unknown as Prisma.TransactionClient, { userId: "user", partnerLinkId: "link-b", candidateExpiresAt: new Date(0) })).toBeNull();
    expect(client.partnerAttribution.create).not.toHaveBeenCalled();
  });
});

describe("partner affiliate rules", () => {
  it("defaults and validates a fixed ¥10 commission rule", () => {
    const rule = validateCommissionRule({ commissionMode: "fixed" });
    expect(rule.fixedCommissionFen).toBe(1000);
    expect(calculateCommissionAmountFen(1990, rule.commissionMode, rule.fixedCommissionFen, rule.commissionRateBasisPts)).toBe(1000);
  });

  it("calculates percentage commissions in integer fen", () => {
    const rule = validateCommissionRule({ commissionMode: "percentage", commissionRateBasisPts: 1250 });
    expect(calculateCommissionAmountFen(1990, rule.commissionMode, rule.fixedCommissionFen, rule.commissionRateBasisPts)).toBe(249);
  });

  it("rejects external or unsafe landing paths", () => {
    expect(validatePartnerLandingPath("/recharge")).toBe("/recharge");
    expect(() => validatePartnerLandingPath("https://outside.example")).toThrow();
    expect(() => validatePartnerLandingPath("//outside.example")).toThrow();
  });

  it("only allows reversing commissions that are neither settled nor locked in a withdrawal", () => {
    expect(canReversePartnerCommission({ status: "pending", settlementId: null })).toBe(true);
    expect(canReversePartnerCommission({ status: "pending", settlementId: "settlement-1" })).toBe(false);
    expect(canReversePartnerCommission({ status: "settled", settlementId: null })).toBe(false);
    expect(canReversePartnerCommission({ status: "reversed", settlementId: null })).toBe(false);
  });

  it("uses an exact seven-day maturity period", () => {
    expect(WITHDRAWAL_MATURITY_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
