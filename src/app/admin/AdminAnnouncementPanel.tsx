"use client";

import { useEffect, useState } from "react";
import { defaultSiteAnnouncement, type SiteAnnouncementConfig } from "@/lib/site-announcement";

type TextKey = "featureTitle" | "featureBody" | "maintenanceTitle" | "maintenanceBody" | "thanksTitle" | "thanksBody" | "generationMaintenanceTitle" | "generationMaintenanceBody";
type BooleanKey = "enabled" | "showFeature" | "showMaintenance" | "showThanks" | "generationMaintenanceEnabled";

const rows = [
  { enabledKey: "showFeature" as const, titleKey: "featureTitle" as const, bodyKey: "featureBody" as const, icon: "🎁", label: "新功能上线" },
  { enabledKey: "showMaintenance" as const, titleKey: "maintenanceTitle" as const, bodyKey: "maintenanceBody" as const, icon: "◷", label: "系统维护通知" },
  { enabledKey: "showThanks" as const, titleKey: "thanksTitle" as const, bodyKey: "thanksBody" as const, icon: "♥", label: "感谢支持" }
];

export default function AdminAnnouncementPanel() {
  const [config, setConfig] = useState<SiteAnnouncementConfig>(defaultSiteAnnouncement);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { void load(); }, []);

  async function load() {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/site-announcement", { cache: "no-store" });
      const data = await response.json() as SiteAnnouncementConfig & { message?: string };
      if (!response.ok) throw new Error(data.message ?? "读取公告设置失败");
      setConfig(data);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取公告设置失败");
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/site-announcement", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(config)
      });
      const data = await response.json() as SiteAnnouncementConfig & { message?: string };
      if (!response.ok) throw new Error(data.message ?? "保存公告设置失败");
      setConfig(data);
      setMessage(data.generationMaintenanceEnabled
        ? "设置已保存，强制维护已开启：新生成任务将被暂停，已有任务继续运行。"
        : "弹窗设置已保存。用户页面会在 5 秒内读取最新状态。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存公告设置失败");
    } finally {
      setSaving(false);
    }
  }

  function setBoolean(key: BooleanKey, value: boolean) {
    setConfig((current) => ({ ...current, [key]: value }));
  }

  function setText(key: TextKey, value: string) {
    setConfig((current) => ({ ...current, [key]: value }));
  }

  return (
    <section className="panel admin-announcement-panel" aria-label="首页公告弹窗设置">
      <div className="admin-section-head">
        <div>
          <p className="mini-badge">弹窗管理</p>
          <h2>首页重要公告</h2>
          <p>总开关和三个内容项默认全部关闭。选中需要展示的内容并保存后，才会出现在用户页面。</p>
        </div>
        <label className="announcement-master-switch">
          <span><strong>弹窗总开关</strong><small>{config.enabled ? "当前已开启" : "当前已关闭"}</small></span>
          <input type="checkbox" checked={config.enabled} disabled={loading} onChange={(event) => setBoolean("enabled", event.target.checked)} />
          <i aria-hidden="true" />
        </label>
      </div>

      <div className="admin-announcement-grid">
        {rows.map((row) => (
          <article className={`admin-announcement-card ${config[row.enabledKey] ? "selected" : ""}`} key={row.enabledKey}>
            <div className="admin-announcement-card-head">
              <span aria-hidden="true">{row.icon}</span>
              <div><strong>{row.label}</strong><small>{config[row.enabledKey] ? "会显示在弹窗中" : "不会显示"}</small></div>
              <label className="announcement-item-check"><input type="checkbox" checked={config[row.enabledKey]} disabled={loading} onChange={(event) => setBoolean(row.enabledKey, event.target.checked)} /><span>显示</span></label>
            </div>
            <label>标题<input className="input" maxLength={80} value={config[row.titleKey]} onChange={(event) => setText(row.titleKey, event.target.value)} /></label>
            <label>正文<textarea className="input" maxLength={300} rows={4} value={config[row.bodyKey]} onChange={(event) => setText(row.bodyKey, event.target.value)} /></label>
          </article>
        ))}
      </div>

      <section className={`admin-generation-maintenance ${config.generationMaintenanceEnabled ? "enabled" : ""}`}>
        <div className="admin-generation-maintenance-head">
          <div>
            <span className="status status-processing">强制模式</span>
            <h3>生图维护拦截</h3>
            <p>开启后用户无法关闭维护弹窗，也不能创建新的生成任务；已创建的任务仍会继续生成。</p>
          </div>
          <label className="announcement-master-switch">
            <span><strong>强制维护</strong><small>{config.generationMaintenanceEnabled ? "正在拦截新任务" : "当前未启用"}</small></span>
            <input type="checkbox" checked={config.generationMaintenanceEnabled} disabled={loading} onChange={(event) => setBoolean("generationMaintenanceEnabled", event.target.checked)} />
            <i aria-hidden="true" />
          </label>
        </div>
        <div className="admin-generation-maintenance-fields">
          <label>标题<input className="input" maxLength={80} value={config.generationMaintenanceTitle} onChange={(event) => setText("generationMaintenanceTitle", event.target.value)} /></label>
          <label>正文<textarea className="input" maxLength={600} rows={6} value={config.generationMaintenanceBody} onChange={(event) => setText("generationMaintenanceBody", event.target.value)} /></label>
        </div>
      </section>

      <div className="admin-announcement-actions">
        <p className={message.includes("失败") || message.includes("填写") ? "error" : "success"} aria-live="polite">{message}</p>
        <button className="btn btn-primary" type="button" disabled={loading || saving} onClick={() => void save()}>{saving ? "保存中..." : "保存弹窗设置"}</button>
      </div>
    </section>
  );
}
