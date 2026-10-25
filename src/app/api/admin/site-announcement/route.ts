import { z } from "zod";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { defaultSiteAnnouncement, toSiteAnnouncementConfig } from "@/lib/site-announcement";

const announcementSchema = z.object({
  enabled: z.boolean(),
  showFeature: z.boolean(),
  featureTitle: z.string().trim().min(1).max(80),
  featureBody: z.string().trim().min(1).max(300),
  showMaintenance: z.boolean(),
  maintenanceTitle: z.string().trim().min(1).max(80),
  maintenanceBody: z.string().trim().min(1).max(300),
  showThanks: z.boolean(),
  thanksTitle: z.string().trim().min(1).max(80),
  thanksBody: z.string().trim().min(1).max(300),
  generationMaintenanceEnabled: z.boolean(),
  generationMaintenanceTitle: z.string().trim().min(1).max(80),
  generationMaintenanceBody: z.string().trim().min(1).max(600)
});

export async function GET() {
  try {
    await requireSuperAdminUser();
    const announcement = await prisma.siteAnnouncement.findUnique({ where: { id: "main" } });
    return Response.json(announcement ? toSiteAnnouncementConfig(announcement) : defaultSiteAnnouncement);
  } catch (error) {
    return handleError(error, "读取公告设置失败", "SITE_ANNOUNCEMENT_READ_FAILED");
  }
}

export async function PUT(request: Request) {
  try {
    await requireSuperAdminUser();
    const parsed = announcementSchema.safeParse(await request.json());
    if (!parsed.success) return jsonError("请完整填写公告和强制维护内容", 400, "INVALID_ANNOUNCEMENT", parsed.error.flatten());

    const announcement = await prisma.siteAnnouncement.upsert({
      where: { id: "main" },
      create: { id: "main", ...parsed.data },
      update: parsed.data
    });
    return Response.json(toSiteAnnouncementConfig(announcement));
  } catch (error) {
    return handleError(error, "保存公告设置失败", "SITE_ANNOUNCEMENT_SAVE_FAILED");
  }
}

function handleError(error: unknown, fallback: string, code: string) {
  if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
  if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
  return jsonError(error instanceof Error ? error.message : fallback, 500, code);
}
