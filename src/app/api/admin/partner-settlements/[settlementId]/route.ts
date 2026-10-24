import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { completePartnerWithdrawal, PartnerWithdrawalError } from "@/lib/services/partner-withdrawal-service";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ settlementId: string }> }) {
  try {
    const admin = await requireSuperAdminUser();
    const { settlementId } = await params;
    const body = await request.json().catch(() => ({}));
    if (body.action !== "complete_payment") return jsonError("请使用提现申请管理页处理审核、驳回或打款。", 400, "WITHDRAWAL_ACTION_INVALID");
    if (body.paymentMethod !== "alipay" && body.paymentMethod !== "wechat") return jsonError("请选择支付宝或微信作为打款方式。", 400, "PAYMENT_METHOD_REQUIRED");
    const withdrawal = await completePartnerWithdrawal({
      settlementId,
      adminUserId: admin.id,
      paymentMethod: body.paymentMethod,
      paymentReference: typeof body.paymentReference === "string" ? body.paymentReference : "",
      actualAmountFen: Number(body.actualAmountFen),
      paymentNote: typeof body.paymentNote === "string" ? body.paymentNote : undefined
    });
    return Response.json({ withdrawal });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    if (error instanceof PartnerWithdrawalError) return jsonError(error.message, 400, error.code);
    return jsonError(error instanceof Error ? error.message : "登记打款失败", 500, "PARTNER_WITHDRAWAL_PAYMENT_FAILED");
  }
}
