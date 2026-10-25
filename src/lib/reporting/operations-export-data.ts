import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getBusinessHour } from "@/lib/analytics/business-time";
import { enumerateDates, ExportRange, formatShanghaiDate, formatShanghaiDateTime } from "@/lib/reporting/export-range";

export type ExportSections = { operations: boolean; partners: boolean; finance: boolean };

type SummaryRow = {
  label: string;
  start: Date;
  endExclusive: Date;
  activeUsers: number;
  newUsers: number;
  generationUsers: number;
  generationBatches: number;
  generatedImages: number;
  failedTasks: number;
  rechargeOrders: number;
  rechargeUsers: number;
  rechargeFen: number;
  partnerGmvFen: number;
};

type DailyRow = Omit<SummaryRow, "label" | "start" | "endExclusive"> & { date: string; partnerClicks: number; partnerRegistrations: number; partnerOrders: number };
type HourlyRow = { hour: number; label: string; activeUsers: number; generationUsers: number; generationBatches: number; generatedImages: number; failedTasks: number };

type PartnerSummaryRow = {
  id: string;
  name: string;
  platform: string | null;
  contactInfo: string | null;
  userEmail: string | null;
  status: string;
  startsAt: Date;
  endsAt: Date | null;
  commissionMode: string;
  fixedCommissionFen: number;
  commissionRateBasisPts: number;
  links: number;
  clicks: number;
  registrations: number;
  customers: number;
  orders: number;
  gmvFen: number;
  pendingCommissionFen: number;
  settledCommissionFen: number;
  reversedCommissionFen: number;
};

type PartnerDailyRow = { date: string; partnerId: string; partnerName: string; platform: string | null; clicks: number; registrations: number; customers: number; orders: number; gmvFen: number; commissionFen: number; reversedCommissionFen: number };

export type OperationsExportData = Awaited<ReturnType<typeof collectOperationsExportData>>;

export async function collectOperationsExportData(range: ExportRange, sections: ExportSections, exportedBy: { id: string; email: string | null }, now = new Date()) {
  const report = {
    exportedAt: now,
    exportedBy: exportedBy.email || exportedBy.id,
    range,
    timeZone: "Asia/Shanghai"
  };

  const operations = sections.operations ? await collectOperations(range, now) : null;
  const partners = sections.partners ? await collectPartners(range) : null;
  const finance = sections.finance ? await collectFinance(range) : null;
  return { report, sections, operations, partners, finance };
}

async function collectOperations(range: ExportRange, now: Date) {
  const today = formatShanghaiDate(now);
  const todayStart = parseShanghaiDate(today);
  const monthStart = parseShanghaiDate(`${today.slice(0, 7)}-01`);
  const summaryRanges = [
    { label: "今日", start: todayStart, endExclusive: new Date(todayStart.getTime() + 86_400_000) },
    { label: "昨日", start: new Date(todayStart.getTime() - 86_400_000), endExclusive: todayStart },
    { label: "近7天", start: new Date(todayStart.getTime() - 6 * 86_400_000), endExclusive: new Date(todayStart.getTime() + 86_400_000) },
    { label: "近30天", start: new Date(todayStart.getTime() - 29 * 86_400_000), endExclusive: new Date(todayStart.getTime() + 86_400_000) },
    { label: "本月", start: monthStart, endExclusive: new Date(todayStart.getTime() + 86_400_000) },
    { label: `所选周期（${range.startLabel}至${range.endLabel}）`, start: range.start, endExclusive: range.endExclusive }
  ];

  const [snapshot, summaries, daily, hourly] = await Promise.all([
    collectSnapshot(now),
    Promise.all(summaryRanges.map((item) => collectSummary(item.label, item.start, item.endExclusive))),
    collectDaily(range),
    collectHourly(range)
  ]);
  return { snapshot, summaries, daily, hourly };
}

async function collectSnapshot(now: Date) {
  const onlineSince = new Date(now.getTime() - 2 * 60_000);
  const oneMinuteAgo = new Date(now.getTime() - 60_000);
  const thirtyMinutesAgo = new Date(now.getTime() - 30 * 60_000);
  const oneHourAgo = new Date(now.getTime() - 60 * 60_000);
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60_000);
  const [onlineVisitors, activeGenerating, activityCounts, generationUsers24h] = await Promise.all([
    prisma.visitorHeartbeat.count({ where: { lastSeenAt: { gte: onlineSince } } }),
    prisma.generateJob.count({ where: { status: { in: ["pending", "processing"] } } }),
    prisma.$queryRaw<Array<{ oneMinute: bigint; thirtyMinutes: bigint; oneHour: bigint; oneDay: bigint }>>(Prisma.sql`
      SELECT
        COUNT(DISTINCT "visitorId") FILTER (WHERE "occurredAt" >= ${oneMinuteAgo})::bigint AS "oneMinute",
        COUNT(DISTINCT "visitorId") FILTER (WHERE "occurredAt" >= ${thirtyMinutesAgo})::bigint AS "thirtyMinutes",
        COUNT(DISTINCT "visitorId") FILTER (WHERE "occurredAt" >= ${oneHourAgo})::bigint AS "oneHour",
        COUNT(DISTINCT "visitorId") FILTER (WHERE "occurredAt" >= ${oneDayAgo})::bigint AS "oneDay"
      FROM "UsageActivity"
      WHERE "occurredAt" >= ${oneDayAgo}
    `),
    prisma.$queryRaw<Array<{ generationUsers: bigint }>>(Prisma.sql`
      SELECT COUNT(DISTINCT "userId")::bigint AS "generationUsers"
      FROM "Order"
      WHERE "paidAt" >= ${oneDayAgo} AND "userId" IS NOT NULL
    `)
  ]);
  const counts = activityCounts[0];
  return {
    generatedAt: now,
    onlineVisitors,
    activeGenerating,
    oneMinuteUsers: Number(counts?.oneMinute ?? 0),
    thirtyMinutesUsers: Number(counts?.thirtyMinutes ?? 0),
    oneHourUsers: Number(counts?.oneHour ?? 0),
    twentyFourHourUsers: Number(counts?.oneDay ?? 0),
    generationUsers24h: Number(generationUsers24h[0]?.generationUsers ?? 0)
  };
}

async function collectSummary(label: string, start: Date, endExclusive: Date): Promise<SummaryRow> {
  const rows = await prisma.$queryRaw<Array<Record<string, bigint>>>(Prisma.sql`
    SELECT
      (SELECT COUNT(DISTINCT COALESCE("userId", 'visitor:' || "visitorId")) FROM "UsageActivity" WHERE "occurredAt" >= ${start} AND "occurredAt" < ${endExclusive})::bigint AS "activeUsers",
      (SELECT COUNT(*) FROM "SessionUser" WHERE "createdAt" >= ${start} AND "createdAt" < ${endExclusive})::bigint AS "newUsers",
      (SELECT COUNT(DISTINCT "userId") FROM "Order" WHERE "paidAt" >= ${start} AND "paidAt" < ${endExclusive} AND "userId" IS NOT NULL)::bigint AS "generationUsers",
      (SELECT COUNT(*) FROM "Order" WHERE "paidAt" >= ${start} AND "paidAt" < ${endExclusive} AND "userId" IS NOT NULL)::bigint AS "generationBatches",
      (SELECT COUNT(*) FROM "GenerationOutput" WHERE "createdAt" >= ${start} AND "createdAt" < ${endExclusive})::bigint AS "generatedImages",
      (SELECT COUNT(*) FROM "GenerateTaskItem" WHERE "completedAt" >= ${start} AND "completedAt" < ${endExclusive} AND "status" = 'failed'::"TaskStatus")::bigint AS "failedTasks",
      (SELECT COUNT(*) FROM "RechargeOrder" WHERE "paidAt" >= ${start} AND "paidAt" < ${endExclusive} AND "status" = 'paid'::"RechargeOrderStatus")::bigint AS "rechargeOrders",
      (SELECT COUNT(DISTINCT "userId") FROM "RechargeOrder" WHERE "paidAt" >= ${start} AND "paidAt" < ${endExclusive} AND "status" = 'paid'::"RechargeOrderStatus")::bigint AS "rechargeUsers",
      (SELECT COALESCE(SUM("amountFen"), 0) FROM "RechargeOrder" WHERE "paidAt" >= ${start} AND "paidAt" < ${endExclusive} AND "status" = 'paid'::"RechargeOrderStatus")::bigint AS "rechargeFen",
      (SELECT COALESCE(SUM("orderAmountFen"), 0) FROM "PartnerCommission" WHERE "createdAt" >= ${start} AND "createdAt" < ${endExclusive} AND "status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "partnerGmvFen"
  `);
  const row = rows[0] ?? {};
  return {
    label,
    start,
    endExclusive,
    activeUsers: Number(row.activeUsers ?? 0),
    newUsers: Number(row.newUsers ?? 0),
    generationUsers: Number(row.generationUsers ?? 0),
    generationBatches: Number(row.generationBatches ?? 0),
    generatedImages: Number(row.generatedImages ?? 0),
    failedTasks: Number(row.failedTasks ?? 0),
    rechargeOrders: Number(row.rechargeOrders ?? 0),
    rechargeUsers: Number(row.rechargeUsers ?? 0),
    rechargeFen: Number(row.rechargeFen ?? 0),
    partnerGmvFen: Number(row.partnerGmvFen ?? 0)
  };
}

async function collectDaily(range: ExportRange): Promise<DailyRow[]> {
  const dates = enumerateDates(range);
  const [activity, users, generations, outputs, failures, recharges, partnerClicks, partnerRegistrations, partnerOrders] = await Promise.all([
    dailyAggregate("UsageActivity", "occurredAt", range, Prisma.sql`COUNT(DISTINCT COALESCE("userId", 'visitor:' || "visitorId"))`, "value"),
    dailyAggregate("SessionUser", "createdAt", range, Prisma.sql`COUNT(*)`, "value"),
    prisma.$queryRaw<Array<{ date: string; users: bigint; batches: bigint }>>(Prisma.sql`
      SELECT TO_CHAR("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", COUNT(DISTINCT "userId")::bigint AS "users", COUNT(*)::bigint AS "batches"
      FROM "Order" WHERE "paidAt" >= ${range.start} AND "paidAt" < ${range.endExclusive} AND "userId" IS NOT NULL GROUP BY 1
    `),
    dailyAggregate("GenerationOutput", "createdAt", range, Prisma.sql`COUNT(*)`, "value"),
    prisma.$queryRaw<Array<{ date: string; value: bigint }>>(Prisma.sql`
      SELECT TO_CHAR("completedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", COUNT(*)::bigint AS "value"
      FROM "GenerateTaskItem" WHERE "completedAt" >= ${range.start} AND "completedAt" < ${range.endExclusive} AND "status" = 'failed'::"TaskStatus" GROUP BY 1
    `),
    prisma.$queryRaw<Array<{ date: string; orders: bigint; users: bigint; amountFen: bigint }>>(Prisma.sql`
      SELECT TO_CHAR("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", COUNT(*)::bigint AS "orders", COUNT(DISTINCT "userId")::bigint AS "users", COALESCE(SUM("amountFen"), 0)::bigint AS "amountFen"
      FROM "RechargeOrder" WHERE "paidAt" >= ${range.start} AND "paidAt" < ${range.endExclusive} AND "status" = 'paid'::"RechargeOrderStatus" GROUP BY 1
    `),
    dailyAggregate("PartnerClick", "createdAt", range, Prisma.sql`COUNT(*)`, "value"),
    dailyAggregate("PartnerRegistration", "createdAt", range, Prisma.sql`COUNT(*)`, "value"),
    prisma.$queryRaw<Array<{ date: string; orders: bigint; gmvFen: bigint }>>(Prisma.sql`
      SELECT TO_CHAR("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", COUNT(*) FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "orders", COALESCE(SUM("orderAmountFen") FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "gmvFen"
      FROM "PartnerCommission" WHERE "createdAt" >= ${range.start} AND "createdAt" < ${range.endExclusive} GROUP BY 1
    `)
  ]);
  const maps = [activity, users, outputs, failures, partnerClicks, partnerRegistrations].map(toValueMap);
  const generationMap = new Map(generations.map((row) => [row.date, row]));
  const rechargeMap = new Map(recharges.map((row) => [row.date, row]));
  const partnerOrderMap = new Map(partnerOrders.map((row) => [row.date, row]));
  return dates.map((date) => ({
    date,
    activeUsers: maps[0].get(date) ?? 0,
    newUsers: maps[1].get(date) ?? 0,
    generationUsers: Number(generationMap.get(date)?.users ?? 0),
    generationBatches: Number(generationMap.get(date)?.batches ?? 0),
    generatedImages: maps[2].get(date) ?? 0,
    failedTasks: maps[3].get(date) ?? 0,
    rechargeOrders: Number(rechargeMap.get(date)?.orders ?? 0),
    rechargeUsers: Number(rechargeMap.get(date)?.users ?? 0),
    rechargeFen: Number(rechargeMap.get(date)?.amountFen ?? 0),
    partnerClicks: maps[4].get(date) ?? 0,
    partnerRegistrations: maps[5].get(date) ?? 0,
    partnerOrders: Number(partnerOrderMap.get(date)?.orders ?? 0),
    partnerGmvFen: Number(partnerOrderMap.get(date)?.gmvFen ?? 0)
  }));
}

async function collectHourly(range: ExportRange): Promise<HourlyRow[]> {
  const [activities, orders, outputs, failures] = await Promise.all([
    prisma.$queryRaw<Array<{ occurredAt: Date; visitorId: string; userId: string | null }>>(Prisma.sql`SELECT "occurredAt", "visitorId", "userId" FROM "UsageActivity" WHERE "occurredAt" >= ${range.start} AND "occurredAt" < ${range.endExclusive}`),
    prisma.order.findMany({ where: { paidAt: { gte: range.start, lt: range.endExclusive }, userId: { not: null } }, select: { paidAt: true, userId: true } }),
    prisma.generationOutput.findMany({ where: { createdAt: { gte: range.start, lt: range.endExclusive } }, select: { createdAt: true } }),
    prisma.generateTaskItem.findMany({ where: { completedAt: { gte: range.start, lt: range.endExclusive }, status: "failed" }, select: { completedAt: true } })
  ]);
  const rows = Array.from({ length: 24 }, (_, hour) => ({ hour, label: `${String(hour).padStart(2, "0")}:00–${String((hour + 1) % 24).padStart(2, "0")}:00`, users: new Set<string>(), generationUsers: new Set<string>(), generationBatches: 0, generatedImages: 0, failedTasks: 0 }));
  for (const item of activities) rows[getBusinessHour(item.occurredAt)].users.add(item.userId ?? item.visitorId);
  for (const item of orders) if (item.paidAt && item.userId) { const row = rows[getBusinessHour(item.paidAt)]; row.generationBatches += 1; row.generationUsers.add(item.userId); }
  for (const item of outputs) rows[getBusinessHour(item.createdAt)].generatedImages += 1;
  for (const item of failures) if (item.completedAt) rows[getBusinessHour(item.completedAt)].failedTasks += 1;
  return rows.map((row) => ({ hour: row.hour, label: row.label, activeUsers: row.users.size, generationUsers: row.generationUsers.size, generationBatches: row.generationBatches, generatedImages: row.generatedImages, failedTasks: row.failedTasks }));
}

async function collectPartners(range: ExportRange) {
  const [partners, metrics, daily] = await Promise.all([
    prisma.partner.findMany({ include: { user: { select: { email: true } }, _count: { select: { links: true } } }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    prisma.$queryRaw<Array<{ partnerId: string; clicks: bigint; registrations: bigint; customers: bigint; orders: bigint; gmvFen: bigint; pendingCommissionFen: bigint; settledCommissionFen: bigint; reversedCommissionFen: bigint }>>(Prisma.sql`
      SELECT p."id" AS "partnerId",
        COALESCE(c."clicks", 0)::bigint AS "clicks", COALESCE(r."registrations", 0)::bigint AS "registrations",
        COALESCE(m."customers", 0)::bigint AS "customers", COALESCE(m."orders", 0)::bigint AS "orders",
        COALESCE(m."gmvFen", 0)::bigint AS "gmvFen", COALESCE(m."pendingCommissionFen", 0)::bigint AS "pendingCommissionFen",
        COALESCE(m."settledCommissionFen", 0)::bigint AS "settledCommissionFen", COALESCE(m."reversedCommissionFen", 0)::bigint AS "reversedCommissionFen"
      FROM "Partner" p
      LEFT JOIN (SELECT pl."partnerId", COUNT(*)::bigint AS "clicks" FROM "PartnerLink" pl JOIN "PartnerClick" pc ON pc."partnerLinkId" = pl."id" WHERE pc."createdAt" >= ${range.start} AND pc."createdAt" < ${range.endExclusive} GROUP BY pl."partnerId") c ON c."partnerId" = p."id"
      LEFT JOIN (SELECT "partnerId", COUNT(*)::bigint AS "registrations" FROM "PartnerRegistration" WHERE "createdAt" >= ${range.start} AND "createdAt" < ${range.endExclusive} GROUP BY "partnerId") r ON r."partnerId" = p."id"
      LEFT JOIN (SELECT "partnerId", COUNT(DISTINCT "customerUserId") FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "customers", COUNT(*) FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "orders", COALESCE(SUM("orderAmountFen") FILTER (WHERE "status" <> 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "gmvFen", COALESCE(SUM("commissionAmountFen") FILTER (WHERE "status" = 'pending'::"PartnerCommissionStatus"), 0)::bigint AS "pendingCommissionFen", COALESCE(SUM("commissionAmountFen") FILTER (WHERE "status" = 'settled'::"PartnerCommissionStatus"), 0)::bigint AS "settledCommissionFen", COALESCE(SUM("commissionAmountFen") FILTER (WHERE "status" = 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "reversedCommissionFen" FROM "PartnerCommission" WHERE "createdAt" >= ${range.start} AND "createdAt" < ${range.endExclusive} GROUP BY "partnerId") m ON m."partnerId" = p."id"
    `),
    collectPartnerDaily(range)
  ]);
  const metricMap = new Map(metrics.map((row) => [row.partnerId, row]));
  const summary: PartnerSummaryRow[] = partners.map((partner) => {
    const metric = metricMap.get(partner.id);
    return {
      id: partner.id, name: partner.name, platform: partner.platform, contactInfo: partner.contactInfo, userEmail: partner.user.email,
      status: effectivePartnerStatus(partner.status, partner.startsAt, partner.endsAt), startsAt: partner.startsAt, endsAt: partner.endsAt,
      commissionMode: partner.commissionMode, fixedCommissionFen: partner.fixedCommissionFen, commissionRateBasisPts: partner.commissionRateBasisPts,
      links: partner._count.links, clicks: Number(metric?.clicks ?? 0), registrations: Number(metric?.registrations ?? 0), customers: Number(metric?.customers ?? 0), orders: Number(metric?.orders ?? 0),
      gmvFen: Number(metric?.gmvFen ?? 0), pendingCommissionFen: Number(metric?.pendingCommissionFen ?? 0), settledCommissionFen: Number(metric?.settledCommissionFen ?? 0), reversedCommissionFen: Number(metric?.reversedCommissionFen ?? 0)
    };
  });
  return { summary, daily };
}

async function collectPartnerDaily(range: ExportRange): Promise<PartnerDailyRow[]> {
  const [clicks, registrations, commissions] = await Promise.all([
    prisma.$queryRaw<Array<{ date: string; partnerId: string; partnerName: string; platform: string | null; clicks: bigint }>>(Prisma.sql`
      SELECT TO_CHAR(pc."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", p."id" AS "partnerId", p."name" AS "partnerName", p."platform", COUNT(*)::bigint AS "clicks"
      FROM "PartnerClick" pc JOIN "PartnerLink" pl ON pl."id" = pc."partnerLinkId" JOIN "Partner" p ON p."id" = pl."partnerId" WHERE pc."createdAt" >= ${range.start} AND pc."createdAt" < ${range.endExclusive} GROUP BY 1, p."id", p."name", p."platform"
    `),
    prisma.$queryRaw<Array<{ date: string; partnerId: string; partnerName: string; platform: string | null; registrations: bigint }>>(Prisma.sql`
      SELECT TO_CHAR(pr."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", p."id" AS "partnerId", p."name" AS "partnerName", p."platform", COUNT(*)::bigint AS "registrations"
      FROM "PartnerRegistration" pr JOIN "Partner" p ON p."id" = pr."partnerId" WHERE pr."createdAt" >= ${range.start} AND pr."createdAt" < ${range.endExclusive} GROUP BY 1, p."id", p."name", p."platform"
    `),
    prisma.$queryRaw<Array<{ date: string; partnerId: string; partnerName: string; platform: string | null; customers: bigint; orders: bigint; gmvFen: bigint; commissionFen: bigint; reversedCommissionFen: bigint }>>(Prisma.sql`
      SELECT TO_CHAR(pc."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", p."id" AS "partnerId", p."name" AS "partnerName", p."platform", COUNT(DISTINCT pc."customerUserId") FILTER (WHERE pc."status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "customers", COUNT(*) FILTER (WHERE pc."status" <> 'reversed'::"PartnerCommissionStatus")::bigint AS "orders", COALESCE(SUM(pc."orderAmountFen") FILTER (WHERE pc."status" <> 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "gmvFen", COALESCE(SUM(pc."commissionAmountFen") FILTER (WHERE pc."status" <> 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "commissionFen", COALESCE(SUM(pc."commissionAmountFen") FILTER (WHERE pc."status" = 'reversed'::"PartnerCommissionStatus"), 0)::bigint AS "reversedCommissionFen"
      FROM "PartnerCommission" pc JOIN "Partner" p ON p."id" = pc."partnerId" WHERE pc."createdAt" >= ${range.start} AND pc."createdAt" < ${range.endExclusive} GROUP BY 1, p."id", p."name", p."platform"
    `)
  ]);
  const map = new Map<string, PartnerDailyRow>();
  const ensure = (date: string, partnerId: string, partnerName: string, platform: string | null) => {
    const key = `${date}:${partnerId}`;
    if (!map.has(key)) map.set(key, { date, partnerId, partnerName, platform, clicks: 0, registrations: 0, customers: 0, orders: 0, gmvFen: 0, commissionFen: 0, reversedCommissionFen: 0 });
    return map.get(key)!;
  };
  for (const row of clicks) ensure(row.date, row.partnerId, row.partnerName, row.platform).clicks = Number(row.clicks);
  for (const row of registrations) ensure(row.date, row.partnerId, row.partnerName, row.platform).registrations = Number(row.registrations);
  for (const row of commissions) Object.assign(ensure(row.date, row.partnerId, row.partnerName, row.platform), { customers: Number(row.customers), orders: Number(row.orders), gmvFen: Number(row.gmvFen), commissionFen: Number(row.commissionFen), reversedCommissionFen: Number(row.reversedCommissionFen) });
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || a.partnerName.localeCompare(b.partnerName, "zh-CN"));
}

async function collectFinance(range: ExportRange) {
  const [commissions, settlements] = await Promise.all([
    prisma.partnerCommission.findMany({
      where: { OR: [{ createdAt: { gte: range.start, lt: range.endExclusive } }, { reversedAt: { gte: range.start, lt: range.endExclusive } }] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { partner: { select: { name: true, platform: true } }, partnerLink: { select: { name: true, code: true } }, customerUser: { select: { email: true } }, rechargeOrder: { select: { packageName: true, paidAt: true } }, settlement: { select: { id: true, status: true, paidAt: true } } }
    }),
    prisma.partnerSettlement.findMany({
      where: { OR: [{ submittedAt: { gte: range.start, lt: range.endExclusive } }, { reviewedAt: { gte: range.start, lt: range.endExclusive } }, { paidAt: { gte: range.start, lt: range.endExclusive } }] }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
      include: { partner: { select: { name: true, platform: true } }, _count: { select: { commissions: true } } }
    })
  ]);
  return { commissions, settlements };
}

async function dailyAggregate(table: string, column: string, range: ExportRange, expression: Prisma.Sql, alias: string) {
  const allowedTables = new Set(["UsageActivity", "SessionUser", "GenerationOutput", "PartnerClick", "PartnerRegistration"]);
  const allowedColumns = new Set(["occurredAt", "createdAt"]);
  if (!allowedTables.has(table) || !allowedColumns.has(column) || alias !== "value") throw new Error("不支持的日报聚合字段");
  return prisma.$queryRaw<Array<{ date: string; value: bigint }>>(Prisma.sql`
    SELECT TO_CHAR(${Prisma.raw(`"${column}"`)} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS "date", ${expression}::bigint AS "value"
    FROM ${Prisma.raw(`"${table}"`)} WHERE ${Prisma.raw(`"${column}"`)} >= ${range.start} AND ${Prisma.raw(`"${column}"`)} < ${range.endExclusive} GROUP BY 1
  `);
}

function toValueMap(rows: Array<{ date: string; value: bigint }>) {
  return new Map(rows.map((row) => [row.date, Number(row.value)]));
}

function parseShanghaiDate(value: string) {
  return new Date(`${value}T00:00:00.000+08:00`);
}

function effectivePartnerStatus(status: string, startsAt: Date, endsAt: Date | null) {
  const now = new Date();
  if (status === "terminated") return "已终止";
  if (startsAt > now) return "待开始";
  if (endsAt && endsAt <= now) return "已到期";
  if (status === "paused") return "已暂停";
  return "合作中";
}

export function reportingDateTime(value: Date | null) {
  return formatShanghaiDateTime(value);
}
