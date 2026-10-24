import { NextRequest } from "next/server";
import { PartnerSettlementStatus, Prisma } from "@prisma/client";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { completePartnerWithdrawal, PartnerWithdrawalError, rejectPartnerWithdrawal, approvePartnerWithdrawal } from "@/lib/services/partner-withdrawal-service";
import { prisma } from "@/lib/db/prisma";

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdminUser();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const partnerId = searchParams.get("partnerId")?.trim();
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "50", 10) || 50));
    const where: Prisma.PartnerSettlementWhereInput = {
      ...(partnerId ? { partnerId } : {}),
      ...(status === "reviewing" || status === "awaiting_payment" || status === "paid" || status === "rejected" ? { status: status as PartnerSettlementStatus } : {})
    };
    const [withdrawals, total] = await Promise.all([
      prisma.partnerSettlement.findMany({
        where,
        include: { partner: { select: { name: true, platform: true } }, _count: { select: { commissions: true } } },
        orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize
      }),
      prisma.partnerSettlement.count({ where })
    ]);
    return Response.json({ withdrawals, pagination: { page, pageSize, total } });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "读取提现申请失败", 500, "PARTNER_WITHDRAWAL_READ_FAILED");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireSuperAdminUser();
    const body = await request.json().catch(() => ({}));
    const settlementId = typeof body.settlementId === "string" ? body.settlementId.trim() : "";
    const action = body.action;
    if (!settlementId) return jsonError("缺少提现申请。", 400, "WITHDRAWAL_REQUIRED");
    if (action === "approve") return Response.json({ withdrawal: await approvePartnerWithdrawal({ settlementId, adminUserId: admin.id }) });
    if (action === "reject") return Response.json({ withdrawal: await rejectPartnerWithdrawal({ settlementId, adminUserId: admin.id, reason: typeof body.reason === "string" ? body.reason : "" }) });
    if (action === "complete_payment") {
      if (body.paymentMethod !== "alipay" && body.paymentMethod !== "wechat") return jsonError("请选择支付宝或微信作为打款方式。", 400, "PAYMENT_METHOD_REQUIRED");
      return Response.json({
        withdrawal: await completePartnerWithdrawal({
          settlementId,
          adminUserId: admin.id,
          paymentMethod: body.paymentMethod,
          paymentReference: typeof body.paymentReference === "string" ? body.paymentReference : "",
          actualAmountFen: Number(body.actualAmountFen),
          paymentNote: typeof body.paymentNote === "string" ? body.paymentNote : undefined
        })
      });
    }
    return jsonError("不支持的提现操作。", 400, "WITHDRAWAL_ACTION_INVALID");
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    if (error instanceof PartnerWithdrawalError) return jsonError(error.message, 400, error.code);
    return jsonError(error instanceof Error ? error.message : "处理提现申请失败", 500, "PARTNER_WITHDRAWAL_UPDATE_FAILED");
  }
}
