import { CreditLedgerType, OrderStatus, Prisma } from "@prisma/client";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { IMAGE_CREDIT_COST } from "@/lib/billing/packages";
import { REPORT_TASKS } from "@/lib/domain/status";
import { getBusinessDayStart, getBusinessHour } from "@/lib/analytics/business-time";

const ONLINE_WINDOW_MS = 2 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * HOUR_MS;
const timeZones = ["00:00–05:59", "06:00–11:59", "12:00–17:59", "18:00–23:59"];

export async function GET() {
  try {
    await requireSuperAdminUser();

    const now = new Date();
    const onlineSince = new Date(now.getTime() - ONLINE_WINDOW_MS);
    const oneMinuteAgo = new Date(now.getTime() - 60 * 1000);
    const thirtyMinutesAgo = new Date(now.getTime() - 30 * 60 * 1000);
    const oneHourAgo = new Date(now.getTime() - HOUR_MS);
    const oneDayAgo = new Date(now.getTime() - ONE_DAY_MS);
    const todayStart = getBusinessDayStart(now);
    const analyticsSince = todayStart < oneDayAgo ? todayStart : oneDayAgo;

    const [onlineVisitors, activeGenerating, generationOrders, generatedImageEvents, activities] = await Promise.all([
      prisma.visitorHeartbeat.count({ where: { lastSeenAt: { gte: onlineSince } } }),
      prisma.generateJob.count({ where: { status: { in: ["pending", "processing"] } } }),
      prisma.order.findMany({
        where: {
          userId: { not: null },
          OR: [
            { paidAt: { gte: analyticsSince } },
            { completedAt: { gte: todayStart } }
          ]
        },
        select: { id: true, paidAt: true, completedAt: true, status: true, creditCaptured: true, userId: true }
      }),
      prisma.creditLedger.findMany({
        where: { type: CreditLedgerType.generation_capture, createdAt: { gte: analyticsSince } },
        select: { createdAt: true, orderId: true }
      }),
      prisma.$queryRaw<Array<{ visitorId: string; userId: string | null; occurredAt: Date }>>(
        Prisma.sql`SELECT "visitorId", "userId", "occurredAt" FROM "UsageActivity" WHERE "occurredAt" >= ${analyticsSince}`
      )
    ]);

    const usersByWindow = {
      oneMinute: countUniqueVisitorsSince(activities, oneMinuteAgo),
      thirtyMinutes: countUniqueVisitorsSince(activities, thirtyMinutesAgo),
      oneHour: countUniqueVisitorsSince(activities, oneHourAgo),
      twentyFourHours: countUniqueVisitorsSince(activities, oneDayAgo)
    };

    const generationUserIds = new Set(generationOrders.flatMap((order) => order.userId && order.paidAt && order.paidAt >= oneDayAgo ? [order.userId] : []));
    const hourlyCounts = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, "0")}:00`,
      users: 0,
      generationBatches: 0,
      generatedImages: 0
    }));
    const usersByHour = Array.from({ length: 24 }, () => new Set<string>());

    for (const activity of activities) {
      if (activity.occurredAt < todayStart) continue;
      usersByHour[getBusinessHour(activity.occurredAt)].add(activity.userId ?? activity.visitorId);
    }
    for (const order of generationOrders) {
      if (!order.userId || !order.paidAt || order.paidAt < todayStart) continue;
      hourlyCounts[getBusinessHour(order.paidAt)].generationBatches += 1;
    }
    const imageEventCountsByOrder = new Map<string, number>();
    for (const event of generatedImageEvents) {
      if (event.createdAt >= todayStart) hourlyCounts[getBusinessHour(event.createdAt)].generatedImages += 1;
      if (event.orderId) imageEventCountsByOrder.set(event.orderId, (imageEventCountsByOrder.get(event.orderId) ?? 0) + 1);
    }
    for (const order of generationOrders) {
      if (order.status !== OrderStatus.completed || !order.completedAt || order.completedAt < todayStart) continue;
      const expectedImages = order.creditCaptured > 0
        ? Math.max(1, Math.round(order.creditCaptured / IMAGE_CREDIT_COST))
        : REPORT_TASKS.length;
      const missingImageEvents = Math.max(0, expectedImages - (imageEventCountsByOrder.get(order.id) ?? 0));
      hourlyCounts[getBusinessHour(order.completedAt)].generatedImages += missingImageEvents;
    }
    for (const [hour, userIds] of usersByHour.entries()) hourlyCounts[hour].users = userIds.size;

    return Response.json({
      generatedAt: now.toISOString(),
      onlineWindowSeconds: ONLINE_WINDOW_MS / 1000,
      onlineVisitors,
      activeGenerating,
      usersByWindow,
      generationUsers24h: generationUserIds.size,
      hourly: hourlyCounts,
      timeZones: timeZones.map((label, index) => ({
        label,
        users: hourlyCounts.slice(index * 6, index * 6 + 6).reduce((total, row) => total + row.users, 0),
        generationBatches: hourlyCounts.slice(index * 6, index * 6 + 6).reduce((total, row) => total + row.generationBatches, 0),
        generatedImages: hourlyCounts.slice(index * 6, index * 6 + 6).reduce((total, row) => total + row.generatedImages, 0)
      }))
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    const message = error instanceof Error ? error.message : "读取运营数据失败";
    return jsonError(message, 500, "ADMIN_OPERATIONS_READ_FAILED");
  }
}

function countUniqueVisitorsSince(activities: Array<{ visitorId: string; occurredAt: Date }>, since: Date) {
  return new Set(activities.flatMap((activity) => activity.occurredAt >= since ? [activity.visitorId] : [])).size;
}
