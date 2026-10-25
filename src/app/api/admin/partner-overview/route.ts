import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { prisma } from "@/lib/db/prisma";

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdminUser();
    const { searchParams } = new URL(request.url);
    const start = parseDate(searchParams.get("start"));
    const end = parseDate(searchParams.get("end"), true);
    const partnerId = searchParams.get("partnerId")?.trim();
    const createdAt = { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) };
    const partnerFilter = partnerId ? { partnerId } : {};

    const now = new Date();
    const [activePartners, links, clicks, attributions, commissionGroups] = await Promise.all([
      prisma.partner.count({ where: { status: "active", startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } }),
      prisma.partnerLink.count({ where: partnerId ? { partnerId } : {} }),
      prisma.partnerClick.count({ where: { ...(partnerId ? { partnerLink: { partnerId } } : {}), ...(Object.keys(createdAt).length ? { createdAt } : {}) } }),
      prisma.partnerRegistration.count({ where: { ...partnerFilter, ...(Object.keys(createdAt).length ? { createdAt } : {}) } }),
      prisma.partnerCommission.groupBy({
        by: ["status"],
        where: { ...partnerFilter, ...(Object.keys(createdAt).length ? { createdAt } : {}) },
        _sum: { orderAmountFen: true, commissionAmountFen: true },
        _count: { _all: true }
      })
    ]);

    const summary = { activePartners, links, clicks, registrations: attributions, paidOrders: 0, gmvFen: 0, pendingCommissionFen: 0, settledCommissionFen: 0, reversedCommissionFen: 0 };
    for (const group of commissionGroups) {
      if (group.status !== "reversed") summary.paidOrders += group._count._all;
      if (group.status !== "reversed") summary.gmvFen += group._sum.orderAmountFen ?? 0;
      if (group.status === "pending") summary.pendingCommissionFen += group._sum.commissionAmountFen ?? 0;
      if (group.status === "settled") summary.settledCommissionFen += group._sum.commissionAmountFen ?? 0;
      if (group.status === "reversed") summary.reversedCommissionFen += group._sum.commissionAmountFen ?? 0;
    }

    const trendRows = await prisma.$queryRaw<Array<{ date: string; gmvFen: bigint; commissionFen: bigint; orders: bigint }>>(Prisma.sql`
      SELECT
        TO_CHAR("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date",
        COALESCE(SUM("orderAmountFen") FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "gmvFen",
        COALESCE(SUM("commissionAmountFen") FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "commissionFen",
        COUNT(*) FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "orders"
      FROM "PartnerCommission"
      WHERE TRUE
        ${partnerId ? Prisma.sql`AND "partnerId" = ${partnerId}` : Prisma.empty}
        ${start ? Prisma.sql`AND "createdAt" >= ${start}` : Prisma.empty}
        ${end ? Prisma.sql`AND "createdAt" <= ${end}` : Prisma.empty}
      GROUP BY 1
      ORDER BY 1 ASC
    `);
    const trend = trendRows.map((row) => ({
      date: row.date,
      gmvFen: Number(row.gmvFen),
      commissionFen: Number(row.commissionFen),
      orders: Number(row.orders)
    }));

    return Response.json({ summary, trend });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    return jsonError(error instanceof Error ? error.message : "读取推广总览失败", 500, "PARTNER_OVERVIEW_READ_FAILED");
  }
}

function parseDate(value: string | null, endOfDay = false) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+08:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}
