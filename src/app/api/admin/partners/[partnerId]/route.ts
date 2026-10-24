import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { DEFAULT_COMMISSION_RATE_BASIS_POINTS, DEFAULT_FIXED_COMMISSION_FEN, maskEmail, validateCommissionRule } from "@/lib/partner/affiliate";
import { prisma } from "@/lib/db/prisma";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ partnerId: string }> }) {
  try {
    await requireSuperAdminUser();
    const { partnerId } = await params;
    const partner = await prisma.partner.findUnique({
      where: { id: partnerId },
      include: {
        user: { select: { email: true } },
        links: { orderBy: { createdAt: "desc" }, include: { _count: { select: { clicks: true } } } },
        settlements: { orderBy: { createdAt: "desc" }, take: 20 },
        commissions: {
          orderBy: { createdAt: "desc" },
          take: 100,
          include: { customerUser: { select: { email: true } }, rechargeOrder: { select: { packageName: true, paidAt: true } }, partnerLink: { select: { name: true, code: true } } }
        }
      }
    });
    if (!partner) return jsonError("主播不存在", 404, "PARTNER_NOT_FOUND");

    return Response.json({
      partner: {
        ...partner,
        commissions: partner.commissions.map((item) => ({
          ...item,
          customerEmail: maskEmail(item.customerUser.email),
          customerUser: undefined
        }))
      }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "读取主播详情失败", 500, "PARTNER_DETAIL_READ_FAILED");
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ partnerId: string }> }) {
  try {
    await requireSuperAdminUser();
    const { partnerId } = await params;
    const body = await request.json().catch(() => ({}));
    const current = await prisma.partner.findUnique({ where: { id: partnerId } });
    if (!current) return jsonError("主播不存在", 404, "PARTNER_NOT_FOUND");
    if ("accountEmail" in body || "userId" in body) {
      return jsonError("主播网站账号在创建后永久固定，不支持更换或解绑。", 400, "PARTNER_ACCOUNT_IMMUTABLE");
    }

    const rule = validateCommissionRule({
      commissionMode: body.commissionMode === "percentage" ? "percentage" : body.commissionMode === "fixed" ? "fixed" : current.commissionMode,
      fixedCommissionFen: Number.isInteger(body.fixedCommissionFen) ? body.fixedCommissionFen : current.fixedCommissionFen ?? DEFAULT_FIXED_COMMISSION_FEN,
      commissionRateBasisPts: Number.isInteger(body.commissionRateBasisPts) ? body.commissionRateBasisPts : current.commissionRateBasisPts ?? DEFAULT_COMMISSION_RATE_BASIS_POINTS
    });
    const partner = await prisma.partner.update({
      where: { id: partnerId },
      data: {
        name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 100) : current.name,
        platform: patchString(body, "platform", 80, current.platform),
        contactInfo: patchString(body, "contactInfo", 200, current.contactInfo),
        status: body.status === "active" || body.status === "paused" || body.status === "terminated" ? body.status : current.status,
        commissionMode: rule.commissionMode,
        fixedCommissionFen: rule.fixedCommissionFen,
        commissionRateBasisPts: rule.commissionRateBasisPts,
        payoutInstructions: patchString(body, "payoutInstructions", 500, current.payoutInstructions),
        notes: patchString(body, "notes", 1000, current.notes)
      },
      include: { user: { select: { email: true } }, links: true }
    });
    return Response.json({ partner });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "更新主播失败", 400, "PARTNER_UPDATE_FAILED");
  }
}

function patchString(body: Record<string, unknown>, key: string, maxLength: number, current: string | null) {
  if (!(key in body)) return current;
  return typeof body[key] === "string" && body[key].trim() ? body[key].trim().slice(0, maxLength) : null;
}
