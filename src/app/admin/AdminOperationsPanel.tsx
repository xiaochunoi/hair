"use client";

import { useEffect, useMemo, useState } from "react";

type OperationsData = {
  generatedAt: string;
  onlineWindowSeconds: number;
  onlineVisitors: number;
  activeGenerating: number;
  usersByWindow: { oneMinute: number; thirtyMinutes: number; oneHour: number; twentyFourHours: number };
  generationUsers24h: number;
  hourly: Array<{ hour: number; label: string; users: number; generationBatches: number; generatedImages: number }>;
  timeZones: Array<{ label: string; users: number; generationBatches: number; generatedImages: number }>;
};

const refreshIntervalMs = 30 * 1000;

export default function AdminOperationsPanel() {
  const [data, setData] = useState<OperationsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  async function load() {
    try {
      const response = await fetch("/api/admin/operations", { cache: "no-store" });
      const nextData = await response.json() as OperationsData & { message?: string };
      if (!response.ok) throw new Error(nextData.message ?? "读取运营数据失败");
      setData(nextData);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取运营数据失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), refreshIntervalMs);
    return () => window.clearInterval(interval);
  }, []);

  const peakHour = useMemo(() => data?.hourly.reduce((peak, item) => item.users > peak.users ? item : peak, data.hourly[0]), [data]);
  const selectedRow = selectedHour === null ? null : data?.hourly.find((item) => item.hour === selectedHour) ?? null;

  return (
    <section className="admin-operations" aria-label="实时运营概览">
      <div className="admin-section-head">
        <div>
          <p className="mini-badge">实时运营</p>
          <h2>在线、生成与使用节奏</h2>
          <p>在线人数按最近 {data?.onlineWindowSeconds ?? 120} 秒心跳去重；使用人数按设备访问去重。每 30 秒自动更新。</p>
        </div>
        <div className="admin-section-actions">
          <span>{data ? `更新于 ${formatTime(data.generatedAt)}` : "正在读取..."}</span>
          <button className="btn btn-secondary" type="button" onClick={() => void load()} disabled={loading}>{loading ? "刷新中..." : "刷新"}</button>
        </div>
      </div>

      {message ? <p className="inline-message error">{message}</p> : null}

      <div className="operations-metric-grid">
        <Metric label="当前在线" value={data?.onlineVisitors ?? "—"} detail="打开网站且最近 2 分钟活跃" tone="live" />
        <Metric label="正在生成" value={data?.activeGenerating ?? "—"} detail="待处理或处理中生成批次" tone="processing" />
        <Metric label="近 1 分钟用户" value={data?.usersByWindow.oneMinute ?? "—"} detail="访问网站的去重设备" />
        <Metric label="近 30 分钟用户" value={data?.usersByWindow.thirtyMinutes ?? "—"} detail="访问网站的去重设备" />
        <Metric label="近 1 小时用户" value={data?.usersByWindow.oneHour ?? "—"} detail="访问网站的去重设备" />
        <Metric label="近 24 小时用户" value={data?.usersByWindow.twentyFourHours ?? "—"} detail={`生成用户 ${data?.generationUsers24h ?? "—"} 人`} />
      </div>

      <div className="admin-analytics-grid">
        <section className="panel operations-chart-panel">
          <div className="operations-chart-head">
            <div><h3>今日使用分布</h3><p>北京时间今天每小时的活跃用户、完整生成批次和成功出图数；点击柱形查看详情。</p></div>
            <span>{peakHour ? `高峰 ${peakHour.label} · ${peakHour.users} 人` : "暂无数据"}</span>
          </div>
          <HourlyUsageChart rows={data?.hourly ?? []} selectedHour={selectedHour} onSelectHour={setSelectedHour} />
          <p className="chart-selection" aria-live="polite">{selectedRow ? `${selectedRow.label}–${String((selectedRow.hour + 1) % 24).padStart(2, "0")}:00：${selectedRow.users} 位活跃用户，提交 ${selectedRow.generationBatches} 个生成批次，成功生成 ${selectedRow.generatedImages} 张图片。` : "点击任一时段查看活跃用户、生成批次和成功出图数。"}</p>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>时段</th><th>活跃用户</th><th>生成批次</th><th>成功出图</th></tr></thead><tbody>{data?.hourly.map((item) => <tr key={item.hour}><td>{item.label}–{String((item.hour + 1) % 24).padStart(2, "0")}:00</td><td>{item.users}</td><td>{item.generationBatches}</td><td>{item.generatedImages}</td></tr>)}</tbody></table></div>
        </section>

        <section className="panel operations-timezone-panel">
          <div className="operations-chart-head"><div><h3>时段汇总</h3><p>帮助安排客服值守、推广投放与模型算力。</p></div></div>
          <div className="time-zone-list">
            {(data?.timeZones ?? []).map((zone) => <article key={zone.label}><span>{zone.label}</span><strong>{zone.users} <small>人</small></strong><p>提交 {zone.generationBatches} 批 · 成功出图 {zone.generatedImages} 张</p></article>)}
          </div>
          <div className="operations-notes"><strong>建议优先关注</strong><ul><li>在线人数持续上升且“正在生成”堆积时，检查任务执行耗时与并发配置。</li><li>连续多个高峰时段可安排客服在线，并集中在高峰前发布推广内容。</li><li>后续可补充生成成功率、平均耗时、付费转化与来源渠道，形成完整漏斗。</li></ul></div>
        </section>
      </div>
    </section>
  );
}

function Metric({ label, value, detail, tone }: { label: string; value: number | string; detail: string; tone?: "live" | "processing" }) {
  return <article className={`panel operations-metric${tone ? ` ${tone}` : ""}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function HourlyUsageChart({ rows, selectedHour, onSelectHour }: { rows: OperationsData["hourly"]; selectedHour: number | null; onSelectHour: (hour: number | null) => void }) {
  const max = Math.max(...rows.map((row) => row.users), 1);
  return <div className="hourly-chart" role="group" aria-label="今日每小时活跃用户柱状图">{rows.map((row) => {
    const active = selectedHour === row.hour;
    return <button key={row.hour} className={active ? "active" : ""} type="button" onClick={() => onSelectHour(active ? null : row.hour)} aria-pressed={active} aria-label={`${row.label} 到 ${String((row.hour + 1) % 24).padStart(2, "0")}:00，${row.users} 位活跃用户，${row.generationBatches} 个生成批次，成功生成 ${row.generatedImages} 张图片`}><span className="hourly-bar-wrap"><span className="hourly-bar" style={{ height: `${Math.max(4, row.users / max * 100)}%` }} /></span><small>{row.hour % 3 === 0 ? row.label : ""}</small></button>;
  })}</div>;
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}
