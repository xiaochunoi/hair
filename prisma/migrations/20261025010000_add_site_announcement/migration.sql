CREATE TABLE "SiteAnnouncement" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "showFeature" BOOLEAN NOT NULL DEFAULT false,
    "featureTitle" TEXT NOT NULL DEFAULT '新功能上线',
    "featureBody" TEXT NOT NULL DEFAULT '现在支持生成发型、眼镜、穿搭等多种形象报告，效果更真实，快来试试吧！',
    "showMaintenance" BOOLEAN NOT NULL DEFAULT false,
    "maintenanceTitle" TEXT NOT NULL DEFAULT '系统维护通知',
    "maintenanceBody" TEXT NOT NULL DEFAULT '预计 10 月 26 日 02:00 - 04:00 进行系统维护，期间可能无法生成图片，敬请谅解。',
    "showThanks" BOOLEAN NOT NULL DEFAULT false,
    "thanksTitle" TEXT NOT NULL DEFAULT '感谢大家的支持',
    "thanksBody" TEXT NOT NULL DEFAULT '感谢每一位用户的使用和反馈，你的支持是我们持续优化的动力！',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteAnnouncement_pkey" PRIMARY KEY ("id")
);

INSERT INTO "SiteAnnouncement" ("id") VALUES ('main');
