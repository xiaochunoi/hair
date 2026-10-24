import { NextRequest } from "next/server";
import { PartnerCommissionStatus, Prisma } from "@prisma/client";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { maskEmail, reversePartnerCommissionForRecharge } from "@/lib/partner/affiliate";
import { prisma } from "@/lib/db/prisma";

const MAX_PAGE_SIZE = 100;

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdminUser();
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "50", 10) || 50));
    const status = searchParams.get("status");
    const partnerId = searchParams.get("partnerId")?.trim();
    const where: Prisma.PartnerCommissionWhereInput = {
      ...(partnerId ? { partnerId } : {}),
      ...(status === "pending" || status === "settled" || status === "reversed" ? { status: status as PartnerCommissionStatus } : {})
    };
    const [commissions, total] = await Promise.all([
      prisma.partnerCommission.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          partner: { select: { name: true } },
          partnerLink: { select: { code: true, name: true } },
          customerUser: { select: { email: true } },
          rechargeOrder: { select: { packageName: true, paidAt: true } },
          settlement: { select: { id: true, status: true, paidAt: true } }
        }
      }),
      prisma.partnerCommission.count({ where })
    ]);
    return Response.json({
      commissions: commissions.map((item) => {
        const { customerUser, ...commission } = item;
        return { ...commission, customerEmail: maskEmail(customerUser.email) };
      }),
      pagination: { page, pageSize, total }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "读取佣金明细失败", 500, "PARTNER_COMMISSION_READ_FAILED");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireSuperAdminUser();
    const body = await request.json().catch(() => ({}));
    const rechargeOrderId = typeof body.rechargeOrderId === "string" ? body.rechargeOrderId.trim() : "";
    const reason = typeof body.reason === "string" ? body.reason : "后台冲销";
    if (!rechargeOrderId) return jsonError("缺少充值订单", 400, "RECHARGE_ORDER_REQUIRED");
    const commission = await reversePartnerCommissionForRecharge({ rechargeOrderId, reason });
    return Response.json({ commission });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "冲销佣金失败", 400, "PARTNER_COMMISSION_REVERSE_FAILED");
  }
}
