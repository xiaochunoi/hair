"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AdminExportButton from "../AdminExportButton";

type Summary = {
  activePartners: number;
  links: number;
  clicks: number;
  registrations: number;
  paidOrders: number;
  gmvFen: number;
  pendingCommissionFen: number;
  settledCommissionFen: number;
  reversedCommissionFen: number;
};

type Trend = { date: string; gmvFen: number; commissionFen: number; orders: number };
type Partner = {
  id: string;
  name: string;
  platform: string | null;
  contactInfo: string | null;
  userEmail: string | null;
  status: "active" | "paused" | "terminated";
  effectiveStatus: "pending" | "active" | "paused" | "expired" | "terminated";
  startsAt: string;
  endsAt: string | null;
  commissionMode: "fixed" | "percentage";
  fixedCommissionFen: number;
  commissionRateBasisPts: number;
  links: { id: string; code: string; name: string; status: string; createdAt: string; isDefault: boolean }[];
  attributionCount: number;
  gmvFen: number;
  pendingCommissionFen: number;
  settledCommissionFen: number;
  commissionCount: number;
};

type CurrentUser = { email: string; isSuperAdmin?: boolean };
type PartnerAccountValidation = { state: "idle" | "checking" | "eligible" | "invalid"; message: string; email?: string; createdAt?: string };
const defaultSummary: Summary = { activePartners: 0, links: 0, clicks: 0, registrations: 0, paidOrders: 0, gmvFen: 0, pendingCommissionFen: 0, settledCommissionFen: 0, reversedCommissionFen: 0 };

export default function PartnerAdminPage() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [summary, setSummary] = useState<Summary>(defaultSummary);
  const [trend, setTrend] = useState<Trend[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [metric, setMetric] = useState<"gmv" | "commission">("gmv");
  const [form, setForm] = useState(() => ({ name: "", platform: "", contactInfo: "", accountEmail: "", commissionMode: "fixed" as "fixed" | "percentage", fixedAmountYuan: "10", percentage: "10", startsAt: dateTimeLocal(new Date()), endsAt: dateTimeLocal(addDays(new Date(), 30)), isLongTerm: false }));
  const [creating, setCreating] = useState(false);
  const [accountValidation, setAccountValidation] = useState<PartnerAccountValidation>({ state: "idle", message: "请输入主播已注册的网站邮箱后进行校验。" });
  const [partnerQuery, setPartnerQuery] = useState("");
  const [submittedPartnerQuery, setSubmittedPartnerQuery] = useState("");
  const [sortBy, setSortBy] = useState<"createdAt" | "registrations" | "orders" | "gmv" | "pendingCommission" | "settledCommission">("createdAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    void boot();
  }, []);

  async function boot() {
    try {
      const me = await fetch("/api/auth/me").then((response) => response.json()) as { user: CurrentUser | null };
      if (!me.user?.isSuperAdmin) {
        setCurrentUser(me.user);
        setMessage("当前账号没有超级管理员权限。");
        return;
      }
      setCurrentUser(me.user);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取推广后台失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (currentUser?.isSuperAdmin) {
      void reload().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "读取推广后台失败"));
    }
  }, [currentUser?.isSuperAdmin, submittedPartnerQuery, sortBy, sortDirection]);

  async function reload() {
    const partnerParams = new URLSearchParams({ pageSize: "100", sortBy, sortDirection });
    if (submittedPartnerQuery) partnerParams.set("query", submittedPartnerQuery);
    const [overviewResponse, partnersResponse] = await Promise.all([fetch("/api/admin/partner-overview", { cache: "no-store" }), fetch(`/api/admin/partners?${partnerParams.toString()}`, { cache: "no-store" })]);
    const overview = await overviewResponse.json() as { summary?: Summary; trend?: Trend[]; message?: string };
    const partnerData = await partnersResponse.json() as { partners?: Partner[]; message?: string };
    if (!overviewResponse.ok) throw new Error(overview.message ?? "读取推广总览失败");
    if (!partnersResponse.ok) throw new Error(partnerData.message ?? "读取主播失败");
    setSummary(overview.summary ?? defaultSummary);
    setTrend(overview.trend ?? []);
    setPartners(partnerData.partners ?? []);
  }

  function searchPartners(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittedPartnerQuery(partnerQuery.trim());
  }

  function clearPartnerSearch() {
    setPartnerQuery("");
    setSubmittedPartnerQuery("");
  }

  function toggleSort(nextSortBy: "registrations" | "orders" | "gmv" | "pendingCommission" | "settledCommission") {
    if (sortBy === nextSortBy) {
      setSortDirection((current) => current === "asc" ? "desc" : "asc");
      return;
    }
    setSortBy(nextSortBy);
    setSortDirection("desc");
  }

  async function validatePartnerAccount() {
    const email = form.accountEmail.trim();
    if (!email) {
      setAccountValidation({ state: "invalid", message: "请填写主播已注册的网站账号邮箱。" });
      return;
    }
    setAccountValidation({ state: "checking", message: "正在校验网站账号..." });
    try {
      const response = await fetch(`/api/admin/partner-accounts?email=${encodeURIComponent(email)}`, { cache: "no-store" });
      const data = await response.json() as { eligible?: boolean; account?: { email: string; createdAt: string }; message?: string };
      if (!response.ok || !data.eligible || !data.account) throw new Error(data.message ?? "账号校验失败");
      setAccountValidation({ state: "eligible", message: "已找到已验证的网站账号，可用于创建主播合作档案。", email: data.account.email, createdAt: data.account.createdAt });
    } catch (error) {
      setAccountValidation({ state: "invalid", message: error instanceof Error ? error.message : "账号校验失败" });
    }
  }

  async function createPartner(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (accountValidation.state !== "eligible") {
      setMessage("请先校验主播网站账号，确认该邮箱已注册且未绑定其他主播。");
      return;
    }
    setCreating(true);
    setMessage("");
    try {
      const fixedCommissionFen = Math.round(Number(form.fixedAmountYuan) * 100);
      const commissionRateBasisPts = Math.round(Number(form.percentage) * 100);
      const response = await fetch("/api/admin/partners", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, startsAt: new Date(form.startsAt).toISOString(), endsAt: form.isLongTerm ? null : new Date(form.endsAt).toISOString(), fixedCommissionFen, commissionRateBasisPts })
      });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "创建主播失败");
      setForm({ name: "", platform: "", contactInfo: "", accountEmail: "", commissionMode: "fixed", fixedAmountYuan: "10", percentage: "10", startsAt: dateTimeLocal(new Date()), endsAt: dateTimeLocal(addDays(new Date(), 30)), isLongTerm: false });
      setAccountValidation({ state: "idle", message: "请输入下一位主播已注册的网站邮箱后进行校验。" });
      setMessage("主播已创建，默认推广链接已生成。");
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "创建主播失败");
    } finally {
      setCreating(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("推广链接已复制。");
    } catch {
      setMessage("复制失败，请手动复制链接。");
    }
  }

  const metricRows = useMemo(() => trend.map((item) => ({ label: item.date, value: metric === "gmv" ? item.gmvFen : item.commissionFen })), [metric, trend]);
  const isError = /失败|没有|无权限/.test(message);

  if (!loading && !currentUser?.isSuperAdmin) {
    return <main className="admin-page shell"><section className="panel admin-hero"><div><p className="mini-badge">无权限</p><h1>仅超级管理员可进入主播合作后台</h1><p>{message || "请切换超级管理员账号后重试。"}</p></div><Link className="btn btn-secondary" href="/upload">返回生成台</Link></section></main>;
  }

  return (
    <main className="partner-admin-page shell">
      <section className="panel admin-hero">
        <div>
          <p className="mini-badge">主播合作后台</p>
          <h1>推广、佣金与结算</h1>
          <p>默认每笔成功充值固定佣金 ¥10。每位主播可切换为固定金额或比例分佣，但任一时刻只启用一种；历史订单按成交时的规则快照保留。</p>
        </div>
        <div className="admin-hero-actions"><span>当前账号：{currentUser?.email}</span><AdminExportButton /><Link className="btn btn-secondary" href="/admin/partner-settlements">提现申请管理</Link><Link className="btn btn-secondary" href="/admin">用户次数管理</Link><Link className="btn btn-secondary" href="/upload">返回生成台</Link></div>
      </section>

      {message ? <p className={`inline-message ${isError ? "error" : "success"}`}>{message}</p> : null}

      <section className="partner-metric-grid" aria-label="推广汇总">
        <Metric label="合作中主播" value={String(summary.activePartners)} />
        <Metric label="推广链接" value={String(summary.links)} />
        <Metric label="推广访问" value={String(summary.clicks)} />
        <Metric label="归因注册" value={String(summary.registrations)} />
        <Metric label="成交订单" value={String(summary.paidOrders)} />
        <Metric label="推广成交额" value={money(summary.gmvFen)} />
        <Metric label="待结算佣金" value={money(summary.pendingCommissionFen)} />
        <Metric label="已结算佣金" value={money(summary.settledCommissionFen)} />
      </section>

      <section className="panel partner-chart-panel">
        <div className="partner-section-head"><div><p className="mini-badge">每日趋势</p><h2>{metric === "gmv" ? "推广成交额" : "应付佣金"}</h2><p>每次只显示一个指标，金额单位为人民币；表格提供完整数值。</p></div><div className="segment-control"><button className={metric === "gmv" ? "active" : ""} type="button" onClick={() => setMetric("gmv")}>成交额</button><button className={metric === "commission" ? "active" : ""} type="button" onClick={() => setMetric("commission")}>佣金</button></div></div>
        <TrendChart rows={metricRows} />
        <div className="table-wrap"><table className="data-table"><thead><tr><th>日期</th><th>{metric === "gmv" ? "推广成交额" : "应付佣金"}</th></tr></thead><tbody>{metricRows.length ? metricRows.map((row) => <tr key={row.label}><td>{row.label}</td><td>{money(row.value)}</td></tr>) : <tr><td colSpan={2}>暂无趋势数据</td></tr>}</tbody></table></div>
      </section>

      <section className="partner-admin-two-column">
        <form className="panel partner-create-form" onSubmit={createPartner}>
          <div className="partner-section-head"><div><p className="mini-badge">新建合作主播</p><h2>建立合作档案</h2></div></div>
          <label>主播名称<input className="input" required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="例如：小美" /></label>
          <label>平台<input className="input" maxLength={80} value={form.platform} onChange={(event) => setForm({ ...form, platform: event.target.value })} placeholder="抖音 / 小红书 / B站" /></label>
          <label>联系方式<input className="input" maxLength={200} value={form.contactInfo} onChange={(event) => setForm({ ...form, contactInfo: event.target.value })} placeholder="用于内部沟通" /></label>
          <label>主播网站账号邮箱（必填）<input className="input" required type="email" value={form.accountEmail} onChange={(event) => { setForm({ ...form, accountEmail: event.target.value }); setAccountValidation({ state: "idle", message: "邮箱已变更，请重新校验。" }); }} onBlur={() => void validatePartnerAccount()} placeholder="主播已注册的网站邮箱" /><small className="field-help">系统会校验该邮箱已注册、已完成邮箱验证且未绑定其他主播。创建后绑定永久固定，不能更换。</small></label>
          <div className={`account-validation ${accountValidation.state}`} aria-live="polite">{accountValidation.state === "checking" ? "校验中：" : accountValidation.state === "eligible" ? "✓ " : accountValidation.state === "invalid" ? "✕ " : ""}{accountValidation.message}{accountValidation.state === "eligible" && accountValidation.email ? <small>账号：{accountValidation.email} · 注册于 {new Date(accountValidation.createdAt ?? "").toLocaleDateString("zh-CN")}</small> : null}</div>
          <fieldset className="commission-fieldset"><legend>合作周期</legend><label>开始时间<input className="input" required type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} /></label><label className="radio-row"><input type="checkbox" checked={form.isLongTerm} onChange={(event) => setForm({ ...form, isLongTerm: event.target.checked })} />长期合作，不设置到期时间</label>{!form.isLongTerm ? <><label>到期时间<input className="input" required type="datetime-local" min={form.startsAt} value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} /></label><div className="lifecycle-quick-actions"><button className="btn btn-secondary" type="button" onClick={() => setForm({ ...form, endsAt: dateTimeLocal(addDays(new Date(form.startsAt), 7)) })}>7 天</button><button className="btn btn-secondary" type="button" onClick={() => setForm({ ...form, endsAt: dateTimeLocal(addDays(new Date(form.startsAt), 30)) })}>30 天</button><button className="btn btn-secondary" type="button" onClick={() => setForm({ ...form, endsAt: dateTimeLocal(addDays(new Date(form.startsAt), 90)) })}>90 天</button></div></> : null}<small className="field-help">可设置立即开始、未来开始或长期合作；到期后系统实时停止新归因和新佣金。</small></fieldset>
          <fieldset className="commission-fieldset"><legend>佣金规则</legend><label className="radio-row"><input type="radio" checked={form.commissionMode === "fixed"} onChange={() => setForm({ ...form, commissionMode: "fixed" })} />固定金额</label><label className="radio-row"><input type="radio" checked={form.commissionMode === "percentage"} onChange={() => setForm({ ...form, commissionMode: "percentage" })} />订单比例</label>{form.commissionMode === "fixed" ? <label>每笔成功订单佣金（元）<input className="input" type="number" min="0" step="0.01" value={form.fixedAmountYuan} onChange={(event) => setForm({ ...form, fixedAmountYuan: event.target.value })} /></label> : <label>订单分佣比例（%）<input className="input" type="number" min="0" max="100" step="0.01" value={form.percentage} onChange={(event) => setForm({ ...form, percentage: event.target.value })} /></label>}</fieldset>
          <button className="btn btn-primary" disabled={creating || accountValidation.state !== "eligible"}>{creating ? "创建中..." : accountValidation.state === "checking" ? "账号校验中..." : "创建主播和默认链接"}</button>
        </form>

        <section className="panel partner-help"><p className="mini-badge">归因规则</p><h2>首次付费后永久归属</h2><ol><li>用户进入 <strong>/r/推广码</strong>，系统记录访问并保存 30 天候选归因。</li><li>用户在期限内注册或充值时，会绑定至该主播。</li><li>首笔成功充值锁定关系；该用户后续成功充值继续产生佣金。</li><li>暂停或终止合作后，新的佣金不再产生；结算需后台人工确认。</li></ol><Link className="btn btn-secondary" href="/partner">查看主播合作中心</Link></section>
      </section>

      <section className="panel partner-list-panel">
        <div className="partner-section-head"><div><p className="mini-badge">主播列表</p><h2>合作数据与专属链接</h2></div><button className="btn btn-secondary" type="button" onClick={() => void reload()} disabled={loading}>刷新数据</button></div>
        <form className="partner-list-toolbar" onSubmit={searchPartners}>
          <label><span>按账号查找主播</span><input className="input" type="search" value={partnerQuery} onChange={(event) => setPartnerQuery(event.target.value)} placeholder="主播名称、平台或绑定账号邮箱" /></label>
          <button className="btn btn-primary" type="submit">搜索</button>
          <button className="btn btn-secondary" type="button" onClick={clearPartnerSearch} disabled={!partnerQuery && !submittedPartnerQuery}>清除</button>
          <span>{partners.length} 位匹配主播</span>
        </form>
        <div className="table-wrap"><table className="data-table partner-list"><thead><tr><th>主播</th><th>规则</th><SortableHeader label="归因注册" field="registrations" active={sortBy} direction={sortDirection} onSort={toggleSort} /><SortableHeader label="成交订单" field="orders" active={sortBy} direction={sortDirection} onSort={toggleSort} /><SortableHeader label="成交额" field="gmv" active={sortBy} direction={sortDirection} onSort={toggleSort} /><SortableHeader label="待结算" field="pendingCommission" active={sortBy} direction={sortDirection} onSort={toggleSort} /><SortableHeader label="已结算" field="settledCommission" active={sortBy} direction={sortDirection} onSort={toggleSort} /><th>默认链接</th></tr></thead><tbody>{partners.length ? partners.map((partner) => { const link = partner.links[0]; return <tr key={partner.id}><td><strong>{partner.name}</strong><small>{partner.platform || "未填写平台"}<br />{partner.userEmail || "未绑定账号"}</small><span className={`status ${partner.effectiveStatus === "active" ? "status-success" : partner.effectiveStatus === "terminated" || partner.effectiveStatus === "expired" ? "status-error" : "status-pending"}`}>{statusLabel(partner.effectiveStatus)}</span><small>{formatPartnerPeriod(partner.startsAt, partner.endsAt)}</small><Link className="text-button" href={`/admin/partners/${partner.id}`}>管理详情</Link></td><td>{partner.commissionMode === "fixed" ? `固定 ${money(partner.fixedCommissionFen)}/单` : `${(partner.commissionRateBasisPts / 100).toFixed(2)}%`}</td><td>{partner.attributionCount}</td><td>{partner.commissionCount}</td><td>{money(partner.gmvFen)}</td><td>{money(partner.pendingCommissionFen)}</td><td>{money(partner.settledCommissionFen)}</td><td>{link ? <div className="link-cell"><code>{origin ? `${origin}/r/${link.code}` : `/r/${link.code}`}</code><button className="text-button" type="button" onClick={() => void copy(`${origin}/r/${link.code}`)}>复制</button></div> : "-"}</td></tr>; }) : <tr><td colSpan={8}>没有找到匹配的主播。</td></tr>}</tbody></table></div>
      </section>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) { return <article className="panel partner-metric"><span>{label}</span><strong>{value}</strong></article>; }
type SortField = "registrations" | "orders" | "gmv" | "pendingCommission" | "settledCommission";
function SortableHeader({ label, field, active, direction, onSort }: { label: string; field: SortField; active: string; direction: "asc" | "desc"; onSort: (field: SortField) => void }) {
  const isActive = active === field;
  return <th aria-sort={isActive ? (direction === "asc" ? "ascending" : "descending") : "none"}><button className={`sortable-header${isActive ? " active" : ""}`} type="button" onClick={() => onSort(field)}>{label}<span aria-hidden="true">{isActive ? direction === "asc" ? "↑" : "↓" : "↕"}</span></button></th>;
}
function money(value: number) { return `￥${(value / 100).toFixed(2)}`; }
function statusLabel(value: Partner["effectiveStatus"]) { return value === "pending" ? "待开始" : value === "active" ? "合作中" : value === "paused" ? "已暂停" : value === "expired" ? "已到期" : "已终止"; }
function addDays(value: Date, days: number) { const result = new Date(value); result.setDate(result.getDate() + days); return result; }
function dateTimeLocal(value: Date) { const offset = value.getTimezoneOffset() * 60_000; return new Date(value.getTime() - offset).toISOString().slice(0, 16); }
function formatPartnerPeriod(startsAt: string, endsAt: string | null) { return `${new Date(startsAt).toLocaleString("zh-CN", { hour12: false })} 至 ${endsAt ? new Date(endsAt).toLocaleString("zh-CN", { hour12: false }) : "长期"}`; }

function TrendChart({ rows }: { rows: { label: string; value: number }[] }) {
  if (!rows.length) return <div className="trend-empty">完成推广成交后，这里会显示每日趋势。</div>;
  const width = 760;
  const height = 210;
  const padding = 24;
  const max = Math.max(...rows.map((row) => row.value), 1);
  const points = rows.map((row, index) => `${padding + index * ((width - padding * 2) / Math.max(1, rows.length - 1))},${height - padding - row.value / max * (height - padding * 2)}`).join(" ");
  return <div className="trend-chart" aria-label="每日趋势折线图"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="每日金额趋势"><line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="currentColor" opacity=".16" /><polyline fill="none" stroke="var(--accent-dark)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={points} />{rows.map((row, index) => { const x = padding + index * ((width - padding * 2) / Math.max(1, rows.length - 1)); const y = height - padding - row.value / max * (height - padding * 2); return <circle key={row.label} cx={x} cy={y} r="5" fill="var(--panel)" stroke="var(--accent-dark)" strokeWidth="3"><title>{`${row.label}: ${money(row.value)}`}</title></circle>; })}</svg></div>;
}
