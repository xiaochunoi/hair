import { NextRequest } from "next/server";
import { PartnerStatus, Prisma } from "@prisma/client";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import {
  createPartnerCode,
  DEFAULT_COMMISSION_RATE_BASIS_POINTS,
  DEFAULT_FIXED_COMMISSION_FEN,
  findEligiblePartnerAccount,
  partnerAccountValidationResponse,
  validateCommissionRule
} from "@/lib/partner/affiliate";
import { getPartnerEffectiveStatus, parsePartnerDate, validatePartnerSchedule } from "@/lib/partner/lifecycle";
import { prisma } from "@/lib/db/prisma";

const MAX_PAGE_SIZE = 100;

type PartnerMetricRow = {
  id: string;
  attributionCount: bigint;
  commissionCount: bigint;
  gmvFen: bigint;
  pendingCommissionFen: bigint;
  settledCommissionFen: bigint;
};

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdminUser();
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "20", 10) || 20));
    const query = searchParams.get("query")?.trim() ?? "";
    const sortByInput = searchParams.get("sortBy") ?? "createdAt";
    const sortBy = ["createdAt", "registrations", "orders", "gmv", "pendingCommission", "settledCommission"].includes(sortByInput) ? sortByInput : "createdAt";
    const sortDirection = searchParams.get("sortDirection") === "asc" ? "asc" : "desc";
    const status = searchParams.get("status");
    const where: Prisma.PartnerWhereInput = {
      ...(query ? {
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          { platform: { contains: query, mode: "insensitive" } },
          { user: { email: { contains: query, mode: "insensitive" } } }
        ]
      } : {}),
      ...(status === "active" || status === "paused" || status === "terminated" ? { status: status as PartnerStatus } : {})
    };
    const searchFilter = query
      ? Prisma.sql`AND (p."name" ILIKE ${`%${query}%`} OR p."platform" ILIKE ${`%${query}%`} OR u."email" ILIKE ${`%${query}%`})`
      : Prisma.empty;
    const statusFilter = status === "active" || status === "paused" || status === "terminated"
      ? Prisma.sql`AND p."status" = ${status as PartnerStatus}`
      : Prisma.empty;
    const sortExpressions: Record<string, Prisma.Sql> = {
      createdAt: Prisma.sql`fp."createdAt"`,
      registrations: Prisma.sql`COALESCE(attribution_stats."attributionCount", 0)`,
      orders: Prisma.sql`COALESCE(commission_stats."commissionCount", 0)`,
      gmv: Prisma.sql`COALESCE(commission_stats."gmvFen", 0)`,
      pendingCommission: Prisma.sql`COALESCE(commission_stats."pendingCommissionFen", 0)`,
      settledCommission: Prisma.sql`COALESCE(commission_stats."settledCommissionFen", 0)`
    };
    const direction = sortDirection === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const [metricRows, total] = await Promise.all([
      prisma.$queryRaw<PartnerMetricRow[]>(Prisma.sql`
        WITH filtered_partners AS (
          SELECT p."id", p."name", p."createdAt"
          FROM "Partner" AS p
          LEFT JOIN "SessionUser" AS u ON u."id" = p."userId"
          WHERE TRUE ${searchFilter} ${statusFilter}
        ),
        attribution_stats AS (
          SELECT pa."partnerId", COUNT(*)::bigint AS "attributionCount"
          FROM "PartnerRegistration" AS pa
          INNER JOIN filtered_partners AS fp ON fp."id" = pa."partnerId"
          GROUP BY pa."partnerId"
        ),
        commission_stats AS (
          SELECT
            pc."partnerId",
            COUNT(*) FILTER (WHERE pc."status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "commissionCount",
            COALESCE(SUM(pc."orderAmountFen") FILTER (WHERE pc."status" <> 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "gmvFen",
            COALESCE(SUM(pc."commissionAmountFen") FILTER (WHERE pc."status" = 'pending'::"PartnerCommissionStatus"), 0)::bigint AS "pendingCommissionFen",
            COALESCE(SUM(pc."commissionAmountFen") FILTER (WHERE pc."status" = 'settled'::"PartnerCommissionStatus"), 0)::bigint AS "settledCommissionFen"
          FROM "PartnerCommission" AS pc
          INNER JOIN filtered_partners AS fp ON fp."id" = pc."partnerId"
          GROUP BY pc."partnerId"
        )
        SELECT
          fp."id",
          COALESCE(attribution_stats."attributionCount", 0)::bigint AS "attributionCount",
          COALESCE(commission_stats."commissionCount", 0)::bigint AS "commissionCount",
          COALESCE(commission_stats."gmvFen", 0)::bigint AS "gmvFen",
          COALESCE(commission_stats."pendingCommissionFen", 0)::bigint AS "pendingCommissionFen",
          COALESCE(commission_stats."settledCommissionFen", 0)::bigint AS "settledCommissionFen"
        FROM filtered_partners AS fp
        LEFT JOIN attribution_stats ON attribution_stats."partnerId" = fp."id"
        LEFT JOIN commission_stats ON commission_stats."partnerId" = fp."id"
        ORDER BY ${sortExpressions[sortBy]} ${direction}, fp."name" ASC, fp."id" ASC
        OFFSET ${(page - 1) * pageSize}
        LIMIT ${pageSize}
      `),
      prisma.partner.count({ where })
    ]);

    const partnerIds = metricRows.map((row) => row.id);
    const partners = partnerIds.length
      ? await prisma.partner.findMany({
        where: { id: { in: partnerIds } },
        include: {
          user: { select: { email: true } },
          links: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], select: { id: true, code: true, name: true, status: true, createdAt: true, isDefault: true } }
        }
      })
      : [];
    const partnersById = new Map(partners.map((partner) => [partner.id, partner]));
    const rows = metricRows.flatMap((metrics) => {
      const partner = partnersById.get(metrics.id);
      if (!partner) return [];
      return [{
        id: partner.id,
        name: partner.name,
        platform: partner.platform,
        contactInfo: partner.contactInfo,
        userEmail: partner.user?.email ?? null,
        status: partner.status,
        effectiveStatus: getPartnerEffectiveStatus(partner),
        startsAt: partner.startsAt,
        endsAt: partner.endsAt,
        commissionMode: partner.commissionMode,
        fixedCommissionFen: partner.fixedCommissionFen,
        commissionRateBasisPts: partner.commissionRateBasisPts,
        links: partner.links,
        attributionCount: Number(metrics.attributionCount),
        commissionCount: Number(metrics.commissionCount),
        gmvFen: Number(metrics.gmvFen),
        pendingCommissionFen: Number(metrics.pendingCommissionFen),
        settledCommissionFen: Number(metrics.settledCommissionFen),
        createdAt: partner.createdAt
      }];
    });

    return Response.json({
      partners: rows,
      sort: { sortBy, sortDirection },
      pagination: { page, pageSize, total }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "读取主播失败", 500, "PARTNERS_READ_FAILED");
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireSuperAdminUser();
    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
    if (!name) return jsonError("请输入主播名称", 400, "PARTNER_NAME_REQUIRED");
    const accountEmail = typeof body.accountEmail === "string" ? body.accountEmail : "";
    if (!accountEmail.trim()) return jsonError("请填写主播已注册的网站账号邮箱。", 400, "PARTNER_ACCOUNT_REQUIRED");
    const user = await findEligiblePartnerAccount(prisma, accountEmail);
    const startsAt = "startsAt" in body ? parsePartnerDate(body.startsAt, "合作开始时间") : new Date();
    const endsAt = body.isLongTerm === true ? null : parsePartnerDate(body.endsAt, "合作到期时间");
    validatePartnerSchedule(startsAt, endsAt);
    const rule = validateCommissionRule({
      commissionMode: body.commissionMode === "percentage" ? "percentage" : "fixed",
      fixedCommissionFen: Number.isInteger(body.fixedCommissionFen) ? body.fixedCommissionFen : DEFAULT_FIXED_COMMISSION_FEN,
      commissionRateBasisPts: Number.isInteger(body.commissionRateBasisPts) ? body.commissionRateBasisPts : DEFAULT_COMMISSION_RATE_BASIS_POINTS
    });
    const code = await uniquePartnerCode();
    const partner = await prisma.partner.create({
      data: {
        name,
        platform: stringOrNull(body.platform, 80),
        contactInfo: stringOrNull(body.contactInfo, 200),
        userId: user.id,
        startsAt,
        endsAt,
        commissionMode: rule.commissionMode,
        fixedCommissionFen: rule.fixedCommissionFen,
        commissionRateBasisPts: rule.commissionRateBasisPts,
        payoutInstructions: stringOrNull(body.payoutInstructions, 500),
        notes: stringOrNull(body.notes, 1000),
        links: { create: { code, name: "默认推广链接", landingPath: "/recharge", isDefault: true } },
        lifecycleEvents: {
          create: {
            action: "created",
            toStatus: "active",
            newStartsAt: startsAt,
            newEndsAt: endsAt,
            reason: stringOrNull(body.lifecycleReason, 500) ?? "创建合作",
            actorUserId: admin.id
          }
        }
      },
      include: { links: true, user: { select: { email: true } } }
    });
    return Response.json({ partner }, { status: 201 });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    const accountError = partnerAccountValidationResponse(error);
    if (accountError) return jsonError(accountError.message, accountError.code === "ACCOUNT_NOT_FOUND" ? 404 : 400, accountError.code);
    return jsonError(error instanceof Error ? error.message : "创建主播失败", 400, "PARTNER_CREATE_FAILED");
  }
}

async function uniquePartnerCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createPartnerCode();
    const exists = await prisma.partnerLink.findUnique({ where: { code }, select: { id: true } });
    if (!exists) return code;
  }
  throw new Error("推广码生成失败，请重试");
}

function stringOrNull(value: unknown, maxLength: number) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, maxLength) : null;
}
