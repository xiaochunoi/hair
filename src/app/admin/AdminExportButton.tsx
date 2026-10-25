"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Preset = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";
type SectionKey = "operations" | "partners" | "finance";

export default function AdminExportButton({ className = "btn btn-primary" }: { className?: string }) {
  const today = shanghaiToday();
  const defaults = presetDates("30d", today);
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<Preset>("30d");
  const [start, setStart] = useState(defaults.start);
  const [end, setEnd] = useState(defaults.end);
  const [sections, setSections] = useState<Record<SectionKey, boolean>>({ operations: true, partners: true, finance: true });
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  function selectPreset(nextPreset: Preset) {
    setPreset(nextPreset);
    if (nextPreset === "custom") return;
    const next = presetDates(nextPreset, today);
    setStart(next.start);
    setEnd(next.end);
  }

  function toggleSection(key: SectionKey) {
    setSections((current) => ({ ...current, [key]: !current[key] }));
  }

  async function download() {
    if (!start || !end) {
      setMessage("请选择开始日期和结束日期。");
      return;
    }
    if (!Object.values(sections).some(Boolean)) {
      setMessage("请至少选择一类导出内容。");
      return;
    }
    setExporting(true);
    setMessage("");
    try {
      const params = new URLSearchParams({ start, end, operations: String(sections.operations), partners: String(sections.partners), finance: String(sections.finance) });
      const response = await fetch(`/api/admin/reports/export?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { message?: string };
        throw new Error(data.message ?? "生成运营报表失败");
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const filename = encodedName ? decodeURIComponent(encodedName) : `平台运营报表_${start}至${end}.xlsx`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "生成运营报表失败");
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <button className={className} type="button" onClick={() => { setMessage(""); setOpen(true); }}>导出运营报表</button>
      {open ? createPortal(
        <div className="admin-export-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !exporting) setOpen(false); }}>
          <section className="panel admin-export-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-export-title">
            <div className="admin-export-head">
              <div><p className="mini-badge">Excel 数据导出</p><h2 id="admin-export-title">运营、主播与财务报表</h2><p>所有日期按北京时间统计；当前在线等实时数据记录为导出时快照。</p></div>
              <button className="admin-export-close" type="button" aria-label="关闭导出窗口" disabled={exporting} onClick={() => setOpen(false)}>×</button>
            </div>

            <fieldset className="admin-export-fieldset">
              <legend>统计周期</legend>
              <div className="admin-export-presets">
                <PresetButton active={preset === "today"} onClick={() => selectPreset("today")}>今日</PresetButton>
                <PresetButton active={preset === "yesterday"} onClick={() => selectPreset("yesterday")}>昨日</PresetButton>
                <PresetButton active={preset === "7d"} onClick={() => selectPreset("7d")}>近 7 天</PresetButton>
                <PresetButton active={preset === "30d"} onClick={() => selectPreset("30d")}>近 30 天</PresetButton>
                <PresetButton active={preset === "month"} onClick={() => selectPreset("month")}>本月</PresetButton>
                <PresetButton active={preset === "custom"} onClick={() => selectPreset("custom")}>自定义</PresetButton>
              </div>
              <div className="admin-export-dates">
                <label>开始日期<input className="input" type="date" max={today} value={start} onChange={(event) => { setPreset("custom"); setStart(event.target.value); }} /></label>
                <span>至</span>
                <label>结束日期<input className="input" type="date" min={start} max={today} value={end} onChange={(event) => { setPreset("custom"); setEnd(event.target.value); }} /></label>
              </div>
              <small>单次最多导出 366 天；默认导出近 30 天。</small>
            </fieldset>

            <fieldset className="admin-export-fieldset">
              <legend>导出内容</legend>
              <div className="admin-export-sections">
                <ExportChoice checked={sections.operations} title="运营数据" detail="当前快照、周期汇总、每日趋势、小时分布" onChange={() => toggleSection("operations")} />
                <ExportChoice checked={sections.partners} title="主播数据" detail="主播汇总、主播每日转化和经营指标" onChange={() => toggleSection("partners")} />
                <ExportChoice checked={sections.finance} title="财务明细" detail="佣金流水、提现申请和打款核销" onChange={() => toggleSection("finance")} />
              </div>
            </fieldset>

            {message ? <p className="inline-message error">{message}</p> : null}
            <div className="admin-export-actions">
              <button className="btn btn-secondary" type="button" disabled={exporting} onClick={() => setOpen(false)}>取消</button>
              <button className="btn btn-primary" type="button" disabled={exporting} onClick={() => void download()}>{exporting ? "正在生成 Excel..." : "下载 Excel"}</button>
            </div>
          </section>
        </div>,
        document.body
      ) : null}
    </>
  );
}

function PresetButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button className={active ? "active" : ""} type="button" onClick={onClick}>{children}</button>;
}

function ExportChoice({ checked, title, detail, onChange }: { checked: boolean; title: string; detail: string; onChange: () => void }) {
  return <label className={checked ? "selected" : ""}><input type="checkbox" checked={checked} onChange={onChange} /><span><strong>{title}</strong><small>{detail}</small></span></label>;
}

function shanghaiToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function presetDates(preset: Exclude<Preset, "custom"> | "custom", today: string) {
  const todayDate = parseDate(today);
  if (preset === "yesterday") {
    const yesterday = addDays(todayDate, -1);
    return { start: formatDate(yesterday), end: formatDate(yesterday) };
  }
  if (preset === "7d") return { start: formatDate(addDays(todayDate, -6)), end: today };
  if (preset === "30d" || preset === "custom") return { start: formatDate(addDays(todayDate, -29)), end: today };
  if (preset === "month") return { start: `${today.slice(0, 7)}-01`, end: today };
  return { start: today, end: today };
}

function parseDate(value: string) {
  return new Date(`${value}T12:00:00.000Z`);
}

function addDays(value: Date, days: number) {
  return new Date(value.getTime() + days * 86_400_000);
}

function formatDate(value: Date) {
  return value.toISOString().slice(0, 10);
}
