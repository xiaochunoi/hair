import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { getPartnerWithdrawalAvailability, PartnerWithdrawalError, submitPartnerWithdrawal } from "@/lib/services/partner-withdrawal-service";
import { prisma } from "@/lib/db/prisma";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    const partner = await prisma.partner.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!partner) return jsonError("当前账号尚未绑定主播合作档案。", 403, "PARTNER_REQUIRED");
    return Response.json({ withdrawal: await getPartnerWithdrawalAvailability(partner.id) });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    return withdrawalError(error, "读取提现信息失败");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUser();
    const partner = await prisma.partner.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!partner) return jsonError("当前账号尚未绑定主播合作档案。", 403, "PARTNER_REQUIRED");
    const body = await request.json().catch(() => ({}));
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const withdrawal = await submitPartnerWithdrawal({ partnerId: partner.id, requestId });
    return Response.json({ withdrawal }, { status: 201 });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    return withdrawalError(error, "提交提现申请失败");
  }
}

function withdrawalError(error: unknown, fallback: string) {
  if (error instanceof PartnerWithdrawalError) return jsonError(error.message, 400, error.code);
  return jsonError(error instanceof Error ? error.message : fallback, 500, "PARTNER_WITHDRAWAL_FAILED");
}
