import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export const generationMaintenanceDefaults = {
  enabled: false,
  title: "系统更新准备中",
  body: "为了发布新的功能，当前已暂停创建新的生成任务。\n\n正在生成的用户无需担心，已有任务会继续运行直至完成。系统将在全部任务处理完成后开始更新。"
};

export async function getGenerationMaintenance(client: Pick<PrismaClient, "siteAnnouncement"> = prisma) {
  const settings = await client.siteAnnouncement.findUnique({
    where: { id: "main" },
    select: {
      generationMaintenanceEnabled: true,
      generationMaintenanceTitle: true,
      generationMaintenanceBody: true
    }
  });

  return settings ? {
    enabled: settings.generationMaintenanceEnabled,
    title: settings.generationMaintenanceTitle,
    body: settings.generationMaintenanceBody
  } : generationMaintenanceDefaults;
}

export async function isGenerationMaintenanceEnabled(client: Pick<PrismaClient, "siteAnnouncement"> = prisma) {
  const settings = await client.siteAnnouncement.findUnique({
    where: { id: "main" },
    select: { generationMaintenanceEnabled: true }
  });
  return settings?.generationMaintenanceEnabled ?? false;
}
