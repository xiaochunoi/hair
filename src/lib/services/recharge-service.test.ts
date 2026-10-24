import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  grantCredits: vi.fn(),
  createCommission: vi.fn()
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/services/credit-service", () => ({ grantRechargeCredits: mocks.grantCredits }));
vi.mock("@/lib/partner/affiliate", () => ({ createCommissionForPaidRecharge: mocks.createCommission }));
vi.mock("@/lib/billing/packages", () => ({
  RECHARGE_PACKAGES: [],
  getRechargePackage: () => ({ amountFen: 1990, generationCount: 3, imageCount: 15, creditsGranted: 60 }),
  listPublicRechargePackages: vi.fn(),
  toPublicRechargePackage: vi.fn()
}));
vi.mock("@/lib/payment/alipay", () => ({
  alipayAmountToFen: () => 1990,
  buildOutTradeNo: (id: string) => id,
  createAlipayPrecreatePayment: vi.fn(),
  getAlipayProvider: () => "alipay_f2f",
  isAlipayPaidStatus: (status: string) => status === "TRADE_SUCCESS",
  parseRechargeOrderIdFromOutTradeNo: (id: string) => id,
  queryAlipayTrade: vi.fn()
}));

import { completeAlipayRechargePayment, mockPayRechargeOrder } from "./recharge-service";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RECHARGE_PAYMENT_PROVIDER", "mock");
});
afterEach(() => vi.unstubAllEnvs());

describe("recharge commission payment transitions", () => {
  function transaction(status: string) {
    const order = { id: "order", userId: "customer", status, provider: "alipay_f2f", packageId: "single_generation", amountFen: 1990, generationCount: 3, imageCount: 15, creditsGranted: 60 };
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      rechargeOrder: {
        findUnique: vi.fn().mockResolvedValue(order),
        update: vi.fn().mockResolvedValue({ ...order, status: "paid" })
      }
    };
    mocks.transaction.mockImplementation((callback) => callback(tx));
    return tx;
  }

  it.each(["alipay", "mock"])("does not grant credits or retroactive commissions for paid %s orders", async (provider) => {
    const tx = transaction("paid");
    if (provider === "alipay") {
      await completeAlipayRechargePayment({ outTradeNo: "order", totalAmount: "19.90", tradeStatus: "TRADE_SUCCESS", rawCallback: {}, source: "notify" });
    } else {
      await mockPayRechargeOrder("customer", "order");
    }
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.rechargeOrder.findUnique.mock.invocationCallOrder[0]);
    expect(tx.rechargeOrder.update).not.toHaveBeenCalled();
    expect(mocks.grantCredits).not.toHaveBeenCalled();
    expect(mocks.createCommission).not.toHaveBeenCalled();
  });

  it.each(["alipay", "mock"])("creates a commission on the first %s payment", async (provider) => {
    transaction("created");
    if (provider === "alipay") {
      await completeAlipayRechargePayment({ outTradeNo: "order", totalAmount: "19.90", tradeStatus: "TRADE_SUCCESS", rawCallback: {}, source: "notify" });
    } else {
      await mockPayRechargeOrder("customer", "order");
    }
    expect(mocks.grantCredits).toHaveBeenCalledOnce();
    expect(mocks.createCommission).toHaveBeenCalledOnce();
  });
});
