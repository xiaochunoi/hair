import { Prisma } from "@prisma/client";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { getBusinessHour } from "@/lib/analytics/business-time";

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

    const [onlineVisitors, activeGenerating, startedTasks, activities] = await Promise.all([
      prisma.visitorHeartbeat.count({ where: { lastSeenAt: { gte: onlineSince } } }),
      prisma.generateJob.count({ where: { status: { in: ["pending", "processing"] } } }),
      prisma.generateTaskItem.findMany({
        where: { startedAt: { gte: oneDayAgo } },
        select: { startedAt: true, job: { select: { userId: true } } }
      }),
      prisma.$queryRaw<Array<{ visitorId: string; userId: string | null; occurredAt: Date }>>(
        Prisma.sql`SELECT "visitorId", "userId", "occurredAt" FROM "UsageActivity" WHERE "occurredAt" >= ${oneDayAgo}`
      )
    ]);

    const usersByWindow = {
      oneMinute: countUniqueVisitorsSince(activities, oneMinuteAgo),
      thirtyMinutes: countUniqueVisitorsSince(activities, thirtyMinutesAgo),
      oneHour: countUniqueVisitorsSince(activities, oneHourAgo),
      twentyFourHours: countUniqueVisitorsSince(activities, oneDayAgo)
    };

    const generationUserIds = new Set(startedTasks.flatMap((task) => task.job.userId ? [task.job.userId] : []));
    const hourlyCounts = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, "0")}:00`,
      users: 0,
      generations: 0
    }));
    const usersByHour = Array.from({ length: 24 }, () => new Set<string>());

    for (const activity of activities) {
      usersByHour[getBusinessHour(activity.occurredAt)].add(activity.userId ?? activity.visitorId);
    }
    for (const task of startedTasks) {
      if (!task.job.userId || !task.startedAt) continue;
      hourlyCounts[getBusinessHour(task.startedAt)].generations += 1;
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
        generations: hourlyCounts.slice(index * 6, index * 6 + 6).reduce((total, row) => total + row.generations, 0)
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
