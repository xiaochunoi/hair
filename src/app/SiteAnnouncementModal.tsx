"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SiteAnnouncementConfig } from "@/lib/site-announcement";

const items = [
  { key: "showFeature" as const, titleKey: "featureTitle" as const, bodyKey: "featureBody" as const, icon: "🎁", tone: "feature" },
  { key: "showMaintenance" as const, titleKey: "maintenanceTitle" as const, bodyKey: "maintenanceBody" as const, icon: "◷", tone: "maintenance" },
  { key: "showThanks" as const, titleKey: "thanksTitle" as const, bodyKey: "thanksBody" as const, icon: "♥", tone: "thanks" }
];

const settingsRefreshMs = 5000;

export default function SiteAnnouncementModal() {
  const pathname = usePathname();
  const [config, setConfig] = useState<SiteAnnouncementConfig | null>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [rememberToday, setRememberToday] = useState(false);
  const closedAnnouncementVersion = useRef<string | null>(null);
  const visibleItems = useMemo(() => config ? items.filter((item) => config[item.key]) : [], [config]);
  const adminAccessPath = pathname.startsWith("/admin") || pathname === "/login";
  const forceMaintenanceOpen = Boolean(config?.generationMaintenanceEnabled && !adminAccessPath);

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const response = await fetch("/api/site-announcement", { cache: "no-store" });
        if (!response.ok) return;
        const value = await response.json() as unknown;
        if (!isSiteAnnouncementConfig(value)) return;
        const nextConfig = value;
        if (!active) return;
        setConfig(nextConfig);

        const hasAnnouncement = nextConfig.enabled && items.some((item) => nextConfig[item.key]);
        const dismissedVersion = readDismissedVersion();
        const closedVersion = closedAnnouncementVersion.current;
        setAnnouncementOpen(hasAnnouncement && dismissedVersion !== nextConfig.updatedAt && closedVersion !== nextConfig.updatedAt);
      } catch {}
    }

    void loadSettings();
    const interval = window.setInterval(() => void loadSettings(), settingsRefreshMs);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (adminAccessPath || (!forceMaintenanceOpen && !announcementOpen)) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !forceMaintenanceOpen) closeAnnouncement(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [adminAccessPath, forceMaintenanceOpen, announcementOpen]);

  if (adminAccessPath || !config) return null;

  function closeAnnouncement(remember = false) {
    if (!config) return;
    closedAnnouncementVersion.current = config.updatedAt;
    if (remember) {
      try {
        window.localStorage.setItem(dismissedKey(), config.updatedAt);
      } catch {}
    }
    setAnnouncementOpen(false);
  }

  if (forceMaintenanceOpen) {
    return (
      <div className="site-announcement-backdrop force-maintenance-backdrop">
        <section className="force-maintenance-modal" role="alertdialog" aria-modal="true" aria-labelledby="force-maintenance-title">
          <span className="force-maintenance-icon" aria-hidden="true">⚙</span>
          <h2 id="force-maintenance-title">{config.generationMaintenanceTitle}</h2>
          <p>{config.generationMaintenanceBody}</p>
        </section>
      </div>
    );
  }

  if (!announcementOpen || visibleItems.length === 0) return null;

  return (
    <div className="site-announcement-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closeAnnouncement(false)}>
      <section className="site-announcement-modal" role="dialog" aria-modal="true" aria-labelledby="site-announcement-title">
        <button className="site-announcement-close" type="button" aria-label="关闭公告" onClick={() => closeAnnouncement(false)}>×</button>
        <header className="site-announcement-header">
          <div>
            <span className="site-announcement-badge">📣 公告</span>
            <h2 id="site-announcement-title">重要公告</h2>
            <p>为了给大家提供更好的体验，现将相关通知如下：</p>
          </div>
          <div className="site-announcement-megaphone" aria-hidden="true">📣</div>
        </header>

        <div className="site-announcement-list">
          {visibleItems.map((item) => (
            <article className={`site-announcement-item ${item.tone}`} key={item.key}>
              <span className="site-announcement-icon" aria-hidden="true">{item.icon}</span>
              <div><h3>{config[item.titleKey]}</h3><p>{config[item.bodyKey]}</p></div>
            </article>
          ))}
        </div>

        <footer className="site-announcement-footer">
          <label><input type="checkbox" checked={rememberToday} onChange={(event) => setRememberToday(event.target.checked)} /> 今日不再提示</label>
          <button type="button" onClick={() => closeAnnouncement(rememberToday)}>我知道了</button>
        </footer>
      </section>
    </div>
  );
}

function isSiteAnnouncementConfig(value: unknown): value is SiteAnnouncementConfig {
  if (!value || typeof value !== "object") return false;
  const config = value as Record<string, unknown>;
  const booleans = ["enabled", "showFeature", "showMaintenance", "showThanks", "generationMaintenanceEnabled"];
  const strings = [
    "featureTitle",
    "featureBody",
    "maintenanceTitle",
    "maintenanceBody",
    "thanksTitle",
    "thanksBody",
    "generationMaintenanceTitle",
    "generationMaintenanceBody",
    "updatedAt"
  ];
  return booleans.every((key) => typeof config[key] === "boolean")
    && strings.every((key) => typeof config[key] === "string");
}

function dismissedKey() {
  return `site-announcement-dismissed:${new Date().toLocaleDateString("en-CA")}`;
}

function readDismissedVersion() {
  try {
    return window.localStorage.getItem(dismissedKey());
  } catch {
    return null;
  }
}
