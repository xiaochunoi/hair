import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { findEligiblePartnerAccount, partnerAccountValidationResponse } from "@/lib/partner/affiliate";
import { prisma } from "@/lib/db/prisma";

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdminUser();
    const email = new URL(request.url).searchParams.get("email") ?? "";
    if (!email.trim()) return jsonError("请输入主播已注册的网站账号邮箱。", 400, "PARTNER_ACCOUNT_REQUIRED");
    const user = await findEligiblePartnerAccount(prisma, email);
    return Response.json({
      eligible: true,
      account: {
        email: user.email,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    const accountError = partnerAccountValidationResponse(error);
    if (accountError) return jsonError(accountError.message, accountError.code === "ACCOUNT_NOT_FOUND" ? 404 : 400, accountError.code, { eligible: false });
    return jsonError(error instanceof Error ? error.message : "账号校验失败", 500, "PARTNER_ACCOUNT_VALIDATE_FAILED");
  }
}
