import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { createVisitorCookie, readVisitorCookie } from "@/lib/analytics/visitor-heartbeat";

const visitorCookieName = "visitor_id";
const visitorCookieMaxAge = 60 * 60 * 24 * 90;
const heartbeatRetentionMs = 7 * 24 * 60 * 60 * 1000;
const activityRetentionMs = 30 * 24 * 60 * 60 * 1000;
const cleanupIntervalMs = 60 * 60 * 1000;
const rateLimitWindowMs = 60 * 1000;
const rateLimitMaxRequests = 20;
const rateLimitEntries = new Map<string, { count: number; resetAt: number }>();
let lastCleanupAt = 0;

function clientKey(request: NextRequest) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "unknown";
}

function withinRateLimit(key: string, now: number) {
  const existing = rateLimitEntries.get(key);
  if (!existing || existing.resetAt <= now) {
    rateLimitEntries.set(key, { count: 1, resetAt: now + rateLimitWindowMs });
    if (rateLimitEntries.size > 10_000) {
      for (const [entryKey, entry] of rateLimitEntries) if (entry.resetAt <= now) rateLimitEntries.delete(entryKey);
    }
    return true;
  }
  if (existing.count >= rateLimitMaxRequests) return false;
  existing.count += 1;
  return true;
}

function cleanupExpiredHeartbeats(now: Date) {
  if (now.getTime() - lastCleanupAt < cleanupIntervalMs) return;
  lastCleanupAt = now.getTime();
  const expiresAt = new Date(now.getTime() - heartbeatRetentionMs);
  const activityExpiresAt = new Date(now.getTime() - activityRetentionMs);
  void prisma.$transaction([
    prisma.visitorHeartbeat.deleteMany({ where: { lastSeenAt: { lt: expiresAt } } }),
    prisma.$executeRaw(Prisma.sql`DELETE FROM "UsageActivity" WHERE "occurredAt" < ${activityExpiresAt}`)
  ]).catch(() => undefined);
}

export async function POST(request: NextRequest) {
  const now = new Date();
  if (!withinRateLimit(clientKey(request), now.getTime())) return new NextResponse(null, { status: 429 });

  const currentCookie = request.cookies.get(visitorCookieName)?.value;
  const existingVisitorId = readVisitorCookie(currentCookie);
  const createdVisitor = existingVisitorId ? null : createVisitorCookie();
  const visitorId = existingVisitorId ?? createdVisitor!.visitorId;
  const user = await getCurrentUser();

  await prisma.$transaction([
    prisma.visitorHeartbeat.upsert({
      where: { visitorId },
      create: { visitorId, lastSeenAt: now },
      update: { lastSeenAt: now }
    }),
    prisma.$executeRaw(
      Prisma.sql`INSERT INTO "UsageActivity" ("id", "visitorId", "userId", "occurredAt") VALUES (${randomUUID()}, ${visitorId}, ${user?.id ?? null}, ${now})`
    )
  ]);
  cleanupExpiredHeartbeats(now);

  const response = new NextResponse(null, { status: 204 });
  if (createdVisitor) {
    response.cookies.set(visitorCookieName, createdVisitor.value, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: visitorCookieMaxAge
    });
  }
  return response;
}
