import { Prisma, RechargeOrderStatus, type RechargeOrder } from "@prisma/client";
import { RECHARGE_PACKAGES, getRechargePackage, listPublicRechargePackages, toPublicRechargePackage } from "@/lib/billing/packages";
import { prisma } from "@/lib/db/prisma";
import {
  alipayAmountToFen,
  buildOutTradeNo,
  createAlipayPrecreatePayment,
  getAlipayProvider,
  isAlipayPaidStatus,
  parseRechargeOrderIdFromOutTradeNo,
  queryAlipayTrade,
  type AlipayPrecreatePayment
} from "@/lib/payment/alipay";
import { grantRechargeCredits } from "@/lib/services/credit-service";
import { createCommissionForPaidRecharge } from "@/lib/partner/affiliate";

export { listPublicRechargePackages };

type PublicRechargePackage = {
  id: string;
  name: string;
  displayPrice: string;
  displayTitle: string;
  displaySubtitle: string;
  amountFen: number;
  generationCount: number;
  imageCount: number;
  featured: boolean;
};

type RechargePayment = AlipayPrecreatePayment | { provider: "mock"; label: "模拟支付" };

export async function createRechargeOrder(userId: string, packageId: string) {
  const pkg = getRechargePackage(packageId);
  if (!pkg) throw new Error("套餐不存在");

  if (process.env.RECHARGE_PAYMENT_PROVIDER === "mock" || process.env.PAYMENT_ALIPAY_ENABLED !== "true") return createMockRechargeOrder(userId, pkg);

  const expiresAt = new Date(Date.now() + 30 * 60_000);
  const order = await prisma.rechargeOrder.create({
    data: {
      userId,
      packageId: pkg.id,
      packageName: pkg.name,
      amountFen: pkg.amountFen,
      generationCount: pkg.generationCount,
      imageCount: pkg.imageCount,
      creditsGranted: pkg.creditsGranted,
      status: RechargeOrderStatus.created,
      provider: getAlipayProvider(),
      rawRequestJson: { packageId: pkg.id, displayPrice: pkg.displayPrice, provider: getAlipayProvider() },
      expiresAt
    }
  });

  const payment = await createAlipayPrecreatePayment({
    orderId: order.id,
    packageName: order.packageName,
    amountFen: order.amountFen,
    expiresAt
  });

  await prisma.rechargeOrder.update({
    where: { id: order.id },
    data: {
      rawRequestJson: {
        packageId: pkg.id,
        displayPrice: pkg.displayPrice,
        provider: getAlipayProvider(),
        outTradeNo: payment.outTradeNo,
        qrCodeUrl: payment.qrCodeUrl,
        expiresAt: payment.expiresAt
      }
    }
  });

  return buildRechargeOrderResponse(order, pkg, payment);
}

export async function getRechargeOrderStatus(userId: string, rechargeOrderId: string) {
  const order = await prisma.rechargeOrder.findUnique({ where: { id: rechargeOrderId } });
  if (!order || order.userId !== userId) throw new Error("充值订单不存在");

  let latest = order;
  if (order.provider === getAlipayProvider() && order.status === RechargeOrderStatus.created) {
    const query = await queryAlipayTrade(buildOutTradeNo(order.id)).catch(() => null);
    if (query && isAlipayPaidStatus(query.tradeStatus)) {
      latest = await completeAlipayRechargePayment({
        outTradeNo: query.outTradeNo ?? buildOutTradeNo(order.id),
        tradeNo: query.tradeNo,
        tradeStatus: query.tradeStatus,
        totalAmount: query.totalAmount,
        buyerLogonId: query.buyerLogonId,
        rawCallback: query.raw as Prisma.InputJsonObject,
        source: "query"
      });
    }
  }

  const expired = latest.status === RechargeOrderStatus.created && Boolean(latest.expiresAt && latest.expiresAt <= new Date());
  return {
    order: toPublicRechargeOrder(latest),
    paid: latest.status === RechargeOrderStatus.paid,
    expired
  };
}

export async function completeAlipayRechargePayment(input: {
  outTradeNo: string;
  tradeNo?: string;
  tradeStatus?: string;
  totalAmount?: string | number;
  buyerLogonId?: string;
  rawCallback: Prisma.InputJsonValue;
  source: "notify" | "query";
}) {
  if (!isAlipayPaidStatus(input.tradeStatus)) throw new Error("支付宝交易未成功");
  const rechargeOrderId = parseRechargeOrderIdFromOutTradeNo(input.outTradeNo);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RechargeOrder" WHERE "id" = ${rechargeOrderId} FOR UPDATE`;
    const order = await tx.rechargeOrder.findUnique({ where: { id: rechargeOrderId } });
    if (!order) throw new Error("充值订单不存在");
    if (order.provider !== getAlipayProvider()) throw new Error("充值订单支付渠道不匹配");
    if (order.status !== RechargeOrderStatus.created && order.status !== RechargeOrderStatus.paid) {
      throw new Error("充值订单状态不可支付");
    }
    if (order.status === RechargeOrderStatus.created) {
      assertOrderMatchesCurrentPackage(order);
    }
    if (input.totalAmount === undefined || input.totalAmount === null) throw new Error("支付宝回调金额缺失");
    if (alipayAmountToFen(input.totalAmount) !== order.amountFen) throw new Error("支付宝支付金额不匹配");

    if (order.status === RechargeOrderStatus.paid) return order;

    const paid = await tx.rechargeOrder.update({
        where: { id: order.id },
        data: {
          status: RechargeOrderStatus.paid,
          providerTradeNo: input.tradeNo ?? order.providerTradeNo,
          rawCallbackJson: {
            source: input.source,
            buyerLogonId: input.buyerLogonId ?? null,
            tradeStatus: input.tradeStatus,
            payload: input.rawCallback
          },
          paidAt: new Date()
        }
      });

    await grantRechargeCredits(tx, {
      userId: paid.userId,
      rechargeOrderId: paid.id,
      credits: paid.creditsGranted
    });
    await createCommissionForPaidRecharge(tx, {
      rechargeOrderId: paid.id,
      customerUserId: paid.userId,
      orderAmountFen: paid.amountFen
    });

    return paid;
  });
}

export async function mockPayRechargeOrder(userId: string, rechargeOrderId: string) {
  if (process.env.RECHARGE_PAYMENT_PROVIDER !== "mock" && process.env.PAYMENT_ALIPAY_ENABLED === "true") throw new Error("模拟支付已关闭");

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RechargeOrder" WHERE "id" = ${rechargeOrderId} FOR UPDATE`;
    const order = await tx.rechargeOrder.findUnique({ where: { id: rechargeOrderId } });
    if (!order || order.userId !== userId) throw new Error("充值订单不存在");

    if (order.status !== RechargeOrderStatus.paid && order.status !== RechargeOrderStatus.created) {
      throw new Error("充值订单状态不可支付");
    }

    if (order.status === RechargeOrderStatus.created) {
      assertOrderMatchesCurrentPackage(order);
    }

    if (order.status === RechargeOrderStatus.paid) return order;

    const paid = await tx.rechargeOrder.update({
        where: { id: order.id },
        data: {
          status: RechargeOrderStatus.paid,
          provider: "mock",
          providerTradeNo: order.providerTradeNo ?? createMockTradeNo(order.id),
          rawCallbackJson: { paidBy: "mock-pay" },
          paidAt: new Date()
        }
      });

    await grantRechargeCredits(tx, {
      userId,
      rechargeOrderId: paid.id,
      credits: paid.creditsGranted
    });
    await createCommissionForPaidRecharge(tx, {
      rechargeOrderId: paid.id,
      customerUserId: paid.userId,
      orderAmountFen: paid.amountFen
    });

    return paid;
  });

  const pkg = RECHARGE_PACKAGES.find((item) => item.id === result.packageId);
  return {
    ok: true,
    order: toPublicRechargeOrder(result),
    package: pkg ? toPublicRechargePackage(pkg) : fallbackPackage(result)
  };
}

function createMockRechargeOrder(userId: string, pkg: NonNullable<ReturnType<typeof getRechargePackage>>) {
  return prisma.rechargeOrder.create({
    data: {
      userId,
      packageId: pkg.id,
      packageName: pkg.name,
      amountFen: pkg.amountFen,
      generationCount: pkg.generationCount,
      imageCount: pkg.imageCount,
      creditsGranted: pkg.creditsGranted,
      status: RechargeOrderStatus.created,
      provider: "mock",
      rawRequestJson: { packageId: pkg.id, displayPrice: pkg.displayPrice },
      expiresAt: new Date(Date.now() + 30 * 60_000)
    }
  }).then((order) => buildRechargeOrderResponse(order, pkg, { provider: "mock", label: "模拟支付" }));
}

function buildRechargeOrderResponse(order: RechargeOrder, pkg: NonNullable<ReturnType<typeof getRechargePackage>>, payment: RechargePayment) {
  return {
    order: toPublicRechargeOrder(order),
    package: toPublicRechargePackage(pkg),
    payment
  };
}

function assertOrderMatchesCurrentPackage(order: {
  packageId: string;
  amountFen: number;
  generationCount: number;
  imageCount: number;
  creditsGranted: number;
}) {
  const pkg = getRechargePackage(order.packageId);
  if (!pkg
    || pkg.amountFen !== order.amountFen
    || pkg.generationCount !== order.generationCount
    || pkg.imageCount !== order.imageCount
    || pkg.creditsGranted !== order.creditsGranted) {
    throw new Error("套餐已更新，请重新创建充值订单。");
  }
}

function toPublicRechargeOrder(order: {
  id: string;
  packageId: string;
  packageName: string;
  amountFen: number;
  generationCount: number;
  imageCount: number;
  status: string;
  paidAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: order.id,
    packageId: order.packageId,
    packageName: order.packageName,
    amountFen: order.amountFen,
    generationCount: order.generationCount,
    imageCount: order.imageCount,
    status: order.status,
    paidAt: order.paidAt,
    createdAt: order.createdAt
  };
}

function fallbackPackage(result: RechargeOrder): PublicRechargePackage {
  return {
    id: result.packageId,
    name: result.packageName,
    displayPrice: formatFen(result.amountFen),
    displayTitle: `${result.generationCount}次生成`,
    displaySubtitle: `可生成 ${result.imageCount} 张图片`,
    amountFen: result.amountFen,
    generationCount: result.generationCount,
    imageCount: result.imageCount,
    featured: false
  };
}

function createMockTradeNo(orderId: string) {
  return `MOCK-RCH-${orderId}-${Date.now()}`;
}

function formatFen(amountFen: number) {
  return `￥${(amountFen / 100).toString().replace(/\.0$/, "")}`;
}
