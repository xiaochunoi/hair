import { prisma } from "@/lib/db/prisma";
import { defaultSiteAnnouncement, toSiteAnnouncementConfig } from "@/lib/site-announcement";

export const dynamic = "force-dynamic";

export async function GET() {
  const announcement = await prisma.siteAnnouncement.findUnique({ where: { id: "main" } });
  return Response.json(announcement ? toSiteAnnouncementConfig(announcement) : defaultSiteAnnouncement, {
    headers: { "cache-control": "no-store" }
  });
}
