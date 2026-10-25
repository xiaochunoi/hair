ALTER TABLE "SiteAnnouncement"
ADD COLUMN "generationMaintenanceEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "generationMaintenanceTitle" TEXT NOT NULL DEFAULT '系统更新准备中',
ADD COLUMN "generationMaintenanceBody" TEXT NOT NULL DEFAULT E'为了发布新的功能，当前已暂停创建新的生成任务。\n\n正在生成的用户无需担心，已有任务会继续运行直至完成。系统将在全部任务处理完成后开始更新。';
