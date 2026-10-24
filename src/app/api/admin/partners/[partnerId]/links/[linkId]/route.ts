import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { prisma } from "@/lib/db/prisma";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ partnerId: string; linkId: string }> }) {
  try {
    await requireSuperAdminUser();
    const { partnerId, linkId } = await params;
    const body = await request.json().catch(() => ({}));
    if (body.status !== "active" && body.status !== "disabled") return jsonError("推广链接状态无效。", 400, "PARTNER_LINK_STATUS_INVALID");

    const link = await prisma.partnerLink.findFirst({ where: { id: linkId, partnerId }, select: { id: true } });
    if (!link) return jsonError("推广链接不存在。", 404, "PARTNER_LINK_NOT_FOUND");
    const updated = await prisma.partnerLink.update({ where: { id: link.id }, data: { status: body.status } });
    return Response.json({ link: updated });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "更新推广链接失败", 400, "PARTNER_LINK_UPDATE_FAILED");
  }
}
