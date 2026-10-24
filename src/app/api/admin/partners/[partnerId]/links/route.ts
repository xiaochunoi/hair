import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { createPartnerCode, validatePartnerLandingPath } from "@/lib/partner/affiliate";
import { prisma } from "@/lib/db/prisma";

export async function POST(request: NextRequest, { params }: { params: Promise<{ partnerId: string }> }) {
  try {
    await requireSuperAdminUser();
    const { partnerId } = await params;
    const body = await request.json().catch(() => ({}));
    const partner = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true } });
    if (!partner) return jsonError("主播不存在", 404, "PARTNER_NOT_FOUND");
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 100) : "推广链接";
    const landingPath = validatePartnerLandingPath(typeof body.landingPath === "string" ? body.landingPath : "/recharge");
    const code = await uniquePartnerCode();
    const link = await prisma.partnerLink.create({ data: { partnerId, name, landingPath, code } });
    return Response.json({ link }, { status: 201 });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "创建推广链接失败", 400, "PARTNER_LINK_CREATE_FAILED");
  }
}

async function uniquePartnerCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createPartnerCode();
    if (!await prisma.partnerLink.findUnique({ where: { code }, select: { id: true } })) return code;
  }
  throw new Error("推广码生成失败，请重试");
}
