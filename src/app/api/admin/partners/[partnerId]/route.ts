import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { DEFAULT_COMMISSION_RATE_BASIS_POINTS, DEFAULT_FIXED_COMMISSION_FEN, maskEmail, validateCommissionRule } from "@/lib/partner/affiliate";
import { getPartnerEffectiveStatus, parseOptionalPartnerDate, parsePartnerDate, validatePartnerSchedule } from "@/lib/partner/lifecycle";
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
        lifecycleEvents: {
          orderBy: { createdAt: "desc" },
          take: 50,
          include: { actorUser: { select: { email: true } } }
        },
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
        effectiveStatus: getPartnerEffectiveStatus(partner),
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
    const admin = await requireSuperAdminUser();
    const { partnerId } = await params;
    const body = await request.json().catch(() => ({}));
    if ("accountEmail" in body || "userId" in body) {
      return jsonError("主播网站账号在创建后永久固定，不支持更换或解绑。", 400, "PARTNER_ACCOUNT_IMMUTABLE");
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Partner" WHERE "id" = ${partnerId} FOR UPDATE`;
      const current = await tx.partner.findUnique({ where: { id: partnerId } });
      if (!current) return jsonError("主播不存在", 404, "PARTNER_NOT_FOUND");
      const restarting = body.action === "restart_cooperation";
      if (restarting && (current.status !== "terminated" || body.status !== "active")) {
        return jsonError("仅已终止的合作可以开启新的正常合作周期。", 400, "PARTNER_RESTART_STATE_INVALID");
      }

      const rule = validateCommissionRule({
        commissionMode: body.commissionMode === "percentage" ? "percentage" : body.commissionMode === "fixed" ? "fixed" : current.commissionMode,
        fixedCommissionFen: Number.isInteger(body.fixedCommissionFen) ? body.fixedCommissionFen : current.fixedCommissionFen ?? DEFAULT_FIXED_COMMISSION_FEN,
        commissionRateBasisPts: Number.isInteger(body.commissionRateBasisPts) ? body.commissionRateBasisPts : current.commissionRateBasisPts ?? DEFAULT_COMMISSION_RATE_BASIS_POINTS
      });
      const nextStatus = body.status === "active" || body.status === "paused" || body.status === "terminated" ? body.status : current.status;
      if (current.status === "terminated" && nextStatus !== "terminated" && !restarting) {
        return jsonError("已终止的合作不能直接恢复，请使用开启新合作周期操作。", 400, "PARTNER_TERMINATION_FINAL");
      }
      const now = new Date();
      const currentEffectiveStatus = getPartnerEffectiveStatus(current, now);
      if (currentEffectiveStatus === "expired" && nextStatus === "active" && !("endsAt" in body) && body.isLongTerm !== true) {
        return jsonError("已到期合作恢复时必须设置新的到期时间。", 400, "PARTNER_RENEWAL_END_REQUIRED");
      }
      if (restarting && (!("startsAt" in body) || (!("endsAt" in body) && body.isLongTerm !== true))) {
        return jsonError("开启新合作周期时必须设置新的开始时间和到期时间，或选择长期合作。", 400, "PARTNER_RESTART_SCHEDULE_REQUIRED");
      }
      const startsAt = "startsAt" in body ? parsePartnerDate(body.startsAt, "合作开始时间") : current.startsAt;
      const endsAt = body.isLongTerm === true ? null : "endsAt" in body ? parseOptionalPartnerDate(body.endsAt, "合作到期时间") : current.endsAt;
      validatePartnerSchedule(startsAt, endsAt);
      if (restarting && startsAt < (current.terminatedAt ?? current.updatedAt)) {
        return jsonError("新合作周期的开始时间不能早于上次终止时间。", 400, "PARTNER_RESTART_START_INVALID");
      }
      if ((restarting || currentEffectiveStatus === "expired") && nextStatus === "active" && endsAt && endsAt <= now) {
        return jsonError("新合作周期的到期时间必须晚于当前时间。", 400, "PARTNER_RENEWAL_END_INVALID");
      }
      const reason = typeof body.lifecycleReason === "string" ? body.lifecycleReason.trim().slice(0, 500) : "";
      if (restarting && !reason) {
        return jsonError("开启新合作周期时必须填写原因。", 400, "PARTNER_RESTART_REASON_REQUIRED");
      }
      if (nextStatus === "terminated" && current.status !== "terminated" && !reason) {
        return jsonError("提前终止合作时必须填写原因。", 400, "TERMINATION_REASON_REQUIRED");
      }
      if (current.endsAt && endsAt && endsAt < current.endsAt && !reason) {
        return jsonError("缩短合作时间时必须填写调整原因。", 400, "SCHEDULE_REASON_REQUIRED");
      }

      const statusChanged = nextStatus !== current.status;
      const scheduleChanged = startsAt.getTime() !== current.startsAt.getTime() || endsAt?.getTime() !== current.endsAt?.getTime();
      const action = restarting
        ? "restarted"
        : nextStatus === "terminated" && current.status !== "terminated"
          ? "terminated"
          : nextStatus === "paused" && current.status !== "paused"
            ? "paused"
            : currentEffectiveStatus === "expired" && nextStatus === "active"
              ? "renewed"
              : nextStatus === "active" && current.status === "paused"
                ? "resumed"
                : current.endsAt && endsAt && endsAt > current.endsAt
                  ? "extended"
                  : scheduleChanged
                    ? "schedule_updated"
                    : statusChanged
                      ? "status_updated"
                      : null;

      const updated = await tx.partner.update({
        where: { id: partnerId },
        data: {
          name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 100) : current.name,
          platform: patchString(body, "platform", 80, current.platform),
          contactInfo: patchString(body, "contactInfo", 200, current.contactInfo),
          status: nextStatus,
          startsAt,
          endsAt,
          terminatedAt: nextStatus === "terminated" ? current.terminatedAt ?? new Date() : null,
          terminationReason: nextStatus === "terminated"
            ? current.status === "terminated" ? current.terminationReason : reason
            : null,
          commissionMode: rule.commissionMode,
          fixedCommissionFen: rule.fixedCommissionFen,
          commissionRateBasisPts: rule.commissionRateBasisPts,
          payoutInstructions: patchString(body, "payoutInstructions", 500, current.payoutInstructions),
          notes: patchString(body, "notes", 1000, current.notes)
        },
        include: { user: { select: { email: true } }, links: true }
      });
      if (action) {
        await tx.partnerLifecycleEvent.create({
          data: {
            partnerId,
            action,
            fromStatus: current.status,
            toStatus: nextStatus,
            previousStartsAt: current.startsAt,
            newStartsAt: startsAt,
            previousEndsAt: current.endsAt,
            newEndsAt: endsAt,
            reason: reason || null,
            actorUserId: admin.id
          }
        });
      }
      return updated;
    });
    if (result instanceof Response) return result;
    return Response.json({ partner: { ...result, effectiveStatus: getPartnerEffectiveStatus(result) } });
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
