import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { forceFinalPartnerWithdrawal, PartnerWithdrawalError } from "@/lib/services/partner-withdrawal-service";

export async function POST(request: Request, { params }: { params: Promise<{ partnerId: string }> }) {
  try {
    const admin = await requireSuperAdminUser();
    const { partnerId } = await params;
    const body = await request.json().catch(() => ({}));
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const withdrawal = await forceFinalPartnerWithdrawal({ partnerId, adminUserId: admin.id, requestId });
    return Response.json({ withdrawal }, { status: 201 });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    if (error instanceof PartnerWithdrawalError) return jsonError(error.message, 400, error.code);
    return jsonError(error instanceof Error ? error.message : "创建最终结清失败", 500, "PARTNER_FORCE_WITHDRAWAL_FAILED");
  }
}
