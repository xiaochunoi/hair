import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { isSuperAdmin } from "@/lib/auth/privileges";
import { CREDITS_PER_GENERATION } from "@/lib/billing/packages";
import { jsonError } from "@/lib/http";
import { grantAdminGenerationCredits, isCreditTargetUserNotFoundError, toPublicCreditUser } from "@/lib/services/credit-service";

const MAX_GIFT_GENERATIONS = 1000;

export async function POST(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const admin = await requireSuperAdminUser();
    const { userId } = await params;
    const body = await request.json().catch(() => ({}));
    const generationCount = Number(body.generationCount);
    const reason = typeof body.reason === "string" ? body.reason.slice(0, 200) : "";
    const requestId = typeof body.requestId === "string" && body.requestId.trim() ? body.requestId.trim().slice(0, 120) : undefined;

    if (!Number.isInteger(generationCount) || generationCount <= 0) {
      return jsonError("赠送次数必须是正整数", 400, "INVALID_GENERATION_COUNT");
    }
    if (generationCount > MAX_GIFT_GENERATIONS) {
      return jsonError(`单次最多赠送 ${MAX_GIFT_GENERATIONS} 次`, 400, "GENERATION_COUNT_TOO_LARGE");
    }

    const result = await grantAdminGenerationCredits({
      adminUserId: admin.id,
      adminEmail: admin.email,
      targetUserId: userId,
      generationCount,
      reason,
      requestId
    });

    return Response.json({
      ok: true,
      creditsPerGeneration: CREDITS_PER_GENERATION,
      giftedGenerations: result.giftedGenerations,
      giftedCredits: result.giftedCredits,
      user: { ...toPublicCreditUser({ ...result.user, creditAccount: result.account }), isSuperAdmin: isSuperAdmin(result.user) },
      ledger: { id: result.ledger.id, type: result.ledger.type }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    if (isCreditTargetUserNotFoundError(error)) return jsonError(error.message, 404, "TARGET_USER_NOT_FOUND");
    const message = error instanceof Error ? error.message : "赠送次数失败";
    return jsonError(message, 500, "ADMIN_CREDIT_GRANT_FAILED");
  }
}
