export type SiteAnnouncementConfig = {
  enabled: boolean;
  showFeature: boolean;
  featureTitle: string;
  featureBody: string;
  showMaintenance: boolean;
  maintenanceTitle: string;
  maintenanceBody: string;
  showThanks: boolean;
  thanksTitle: string;
  thanksBody: string;
  generationMaintenanceEnabled: boolean;
  generationMaintenanceTitle: string;
  generationMaintenanceBody: string;
  updatedAt: string;
};

export const defaultSiteAnnouncement: SiteAnnouncementConfig = {
  enabled: false,
  showFeature: false,
  featureTitle: "新功能上线",
  featureBody: "现在支持生成发型、眼镜、穿搭等多种形象报告，效果更真实，快来试试吧！",
  showMaintenance: false,
  maintenanceTitle: "系统维护通知",
  maintenanceBody: "预计 10 月 26 日 02:00 - 04:00 进行系统维护，期间可能无法生成图片，敬请谅解。",
  showThanks: false,
  thanksTitle: "感谢大家的支持",
  thanksBody: "感谢每一位用户的使用和反馈，你的支持是我们持续优化的动力！",
  generationMaintenanceEnabled: false,
  generationMaintenanceTitle: "系统更新准备中",
  generationMaintenanceBody: "为了发布新的功能，当前已暂停创建新的生成任务。\n\n正在生成的用户无需担心，已有任务会继续运行直至完成。系统将在全部任务处理完成后开始更新。",
  updatedAt: ""
};

export function toSiteAnnouncementConfig(value: {
  enabled: boolean;
  showFeature: boolean;
  featureTitle: string;
  featureBody: string;
  showMaintenance: boolean;
  maintenanceTitle: string;
  maintenanceBody: string;
  showThanks: boolean;
  thanksTitle: string;
  thanksBody: string;
  generationMaintenanceEnabled: boolean;
  generationMaintenanceTitle: string;
  generationMaintenanceBody: string;
  updatedAt: Date;
}): SiteAnnouncementConfig {
  return {
    enabled: value.enabled,
    showFeature: value.showFeature,
    featureTitle: value.featureTitle,
    featureBody: value.featureBody,
    showMaintenance: value.showMaintenance,
    maintenanceTitle: value.maintenanceTitle,
    maintenanceBody: value.maintenanceBody,
    showThanks: value.showThanks,
    thanksTitle: value.thanksTitle,
    thanksBody: value.thanksBody,
    generationMaintenanceEnabled: value.generationMaintenanceEnabled,
    generationMaintenanceTitle: value.generationMaintenanceTitle,
    generationMaintenanceBody: value.generationMaintenanceBody,
    updatedAt: value.updatedAt.toISOString()
  };
}
