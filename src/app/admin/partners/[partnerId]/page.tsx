"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

type EffectiveStatus = "pending" | "active" | "paused" | "expired" | "terminated";
type Detail = {
  id: string; name: string; platform: string | null; contactInfo: string | null; user: { email: string } | null; status: "active" | "paused" | "terminated"; effectiveStatus: EffectiveStatus; startsAt: string; endsAt: string | null; terminatedAt: string | null; terminationReason: string | null; commissionMode: "fixed" | "percentage"; fixedCommissionFen: number; commissionRateBasisPts: number; payoutInstructions: string | null; notes: string | null;
  lifecycleEvents: { id: string; action: string; fromStatus: Detail["status"] | null; toStatus: Detail["status"] | null; previousStartsAt: string | null; newStartsAt: string | null; previousEndsAt: string | null; newEndsAt: string | null; reason: string | null; createdAt: string; actorUser: { email: string | null } }[];
  links: { id: string; name: string; code: string; landingPath: string; status: "active" | "disabled"; _count: { clicks: number } }[];
  commissions: { id: string; rechargeOrderId: string; orderAmountFen: number; commissionAmountFen: number; status: "pending" | "settled" | "reversed"; createdAt: string; customerEmail: string; rechargeOrder: { packageName: string; paidAt: string | null }; partnerLink: { name: string; code: string } | null; reversalReason: string | null }[];
  settlements: { id: string; amountFen: number; requestedAmountFen: number; actualAmountFen: number | null; status: "reviewing" | "awaiting_payment" | "paid" | "rejected" | "void"; periodStart: string; periodEnd: string; paymentReference: string | null; paymentMethod: "alipay" | "wechat" | null; paymentNote: string | null; rejectionReason: string | null; paidAt: string | null }[];
};

export default function PartnerDetailPage() {
  const { partnerId } = useParams<{ partnerId: string }>();
  const [partner, setPartner] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [origin, setOrigin] = useState("");
  const [linkName, setLinkName] = useState("");
  const [landingPath, setLandingPath] = useState("/recharge");
  const [lifecycleReason, setLifecycleReason] = useState("");
  const [restarting, setRestarting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => { setOrigin(window.location.origin); void load(); }, [partnerId]);
  async function load() {
    try {
      const response = await fetch(`/api/admin/partners/${partnerId}`, { cache: "no-store" });
      const data = await response.json() as { partner?: Detail; message?: string };
      if (!response.ok || !data.partner) throw new Error(data.message ?? "读取主播详情失败");
      setPartner(data.partner);
      setRestarting(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : "读取主播详情失败"); }
    finally { setLoading(false); }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!partner || saving) return;
    setMessage("");
    setSaving(true);
    try {
      const payload = {
        action: restarting ? "restart_cooperation" : undefined,
        name: partner.name,
        platform: partner.platform,
        contactInfo: partner.contactInfo,
        status: restarting ? "active" : partner.status,
        startsAt: partner.startsAt,
        endsAt: partner.endsAt,
        isLongTerm: partner.endsAt === null,
        lifecycleReason,
        commissionMode: partner.commissionMode,
        fixedCommissionFen: Math.round(partner.fixedCommissionFen),
        commissionRateBasisPts: Math.round(partner.commissionRateBasisPts),
        payoutInstructions: partner.payoutInstructions,
        notes: partner.notes
      };
      const response = await fetch(`/api/admin/partners/${partnerId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "保存失败");
      setMessage(restarting ? "新合作周期已开启；原账号、推广链接与历史佣金保持不变。" : "主播合作规则已保存；历史佣金不受本次改动影响。");
      setLifecycleReason("");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败"); }
    finally { setSaving(false); }
  }
  function beginNewCooperation() {
    if (!partner || partner.effectiveStatus !== "terminated") return;
    const startsAt = new Date(Math.ceil(Math.max(Date.now(), new Date(partner.terminatedAt ?? partner.startsAt).getTime()) / 60_000) * 60_000).toISOString();
    setPartner({ ...partner, startsAt, endsAt: defaultEndDate(startsAt) });
    setLifecycleReason("");
    setRestarting(true);
    setMessage("请设置新合作周期并填写原因，再点击确认开启；历史佣金和账号绑定不变。");
  }
  async function createLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const response = await fetch(`/api/admin/partners/${partnerId}/links`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: linkName, landingPath }) });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "创建推广链接失败");
      setLinkName(""); setLandingPath("/recharge"); setMessage("新的推广链接已创建。"); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "创建推广链接失败"); }
  }
  async function updateLinkStatus(linkId: string, status: "active" | "disabled") {
    try {
      const response = await fetch(`/api/admin/partners/${partnerId}/links/${linkId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "更新推广链接失败");
      setMessage(status === "disabled" ? "推广链接已停用。" : "推广链接已启用。");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "更新推广链接失败"); }
  }
  async function reverse(rechargeOrderId: string) {
    const reason = window.prompt("请输入冲销原因（退款、拒付或订单更正）：");
    if (!reason) return;
    try {
      const response = await fetch("/api/admin/partner-commissions", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ rechargeOrderId, reason }) });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "冲销失败");
      setMessage("佣金已冲销。"); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "冲销失败"); }
  }
  async function forceFinalWithdrawal() {
    if (!partner || (partner.effectiveStatus !== "terminated" && partner.effectiveStatus !== "expired")) {
      setMessage("仅已终止或已到期的合作可以最终强制结清。");
      return;
    }
    if (!window.confirm(`确定为 ${partner.name} 创建最终强制结清提现吗？系统只会纳入已满 7 天且尚未锁定的佣金；金额可低于 ¥100。`)) return;
    try {
      const response = await fetch(`/api/admin/partners/${partnerId}/force-withdrawal`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requestId: crypto.randomUUID() })
      });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "创建最终结清失败");
      setMessage("最终强制结清已创建，请前往提现申请管理登记线下打款。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "创建最终结清失败"); }
  }
  async function copy(text: string) { try { await navigator.clipboard.writeText(text); setMessage("推广链接已复制。"); } catch { setMessage("复制失败，请手动复制。"); } }

  if (loading) return <main className="partner-admin-page shell"><section className="panel admin-hero">正在加载主播资料...</section></main>;
  if (!partner) return <main className="partner-admin-page shell"><section className="panel admin-hero"><h1>未找到主播资料</h1><p>{message}</p><Link className="btn btn-secondary" href="/admin/partners">返回主播列表</Link></section></main>;
  return <main className="partner-admin-page shell">
    <section className="panel admin-hero"><div><p className="mini-badge">主播合作详情</p><h1>{partner.name}</h1><p>修改的规则只会应用于新的支付订单；已经生成的佣金永久保留成交时的规则快照。</p></div><div className="admin-hero-actions"><Link className="btn btn-secondary" href="/admin/partners">返回主播列表</Link></div></section>
    {message ? <p className={`inline-message ${message.includes("失败") ? "error" : "success"}`}>{message}</p> : null}
    <section className="partner-admin-two-column"><form className="panel partner-create-form" onSubmit={save}><div className="partner-section-head"><div><p className="mini-badge">合作配置</p><h2>资料和佣金规则</h2></div></div><label>主播名称<input className="input" value={partner.name} onChange={(event) => setPartner({ ...partner, name: event.target.value })} /></label><label>平台<input className="input" value={partner.platform ?? ""} onChange={(event) => setPartner({ ...partner, platform: event.target.value || null })} /></label><label>联系方式<input className="input" value={partner.contactInfo ?? ""} onChange={(event) => setPartner({ ...partner, contactInfo: event.target.value || null })} /></label><label>已绑定账号<input className="input" value={partner.user?.email ?? ""} readOnly /><small className="field-help">该账号为主播唯一登录身份；创建后永久固定，不支持更换或解绑。</small></label><label>合作状态<select className="input" value={restarting ? "active" : partner.status} disabled={restarting || partner.status === "terminated"} onChange={(event) => setPartner({ ...partner, status: event.target.value as Detail["status"] })}><option value="active">正常（按合作时间生效）</option><option value="paused">暂停</option><option value="terminated">提前终止</option></select><small className="field-help">当前实际状态：{effectiveStatusLabel(partner.effectiveStatus)}。{restarting ? "正在设置新合作周期，保存后生效。" : "已终止合作可通过下方操作开启新周期。"}</small></label>{partner.effectiveStatus === "terminated" ? <div className="lifecycle-quick-actions">{restarting ? <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => { setLifecycleReason(""); setMessage(""); void load(); }}>取消开启新周期</button> : <button className="btn btn-secondary" type="button" onClick={beginNewCooperation}>开启新合作周期</button>}</div> : null}<fieldset className="commission-fieldset"><legend>合作周期</legend><label>开始时间<input className="input" required type="datetime-local" value={toDateTimeLocal(partner.startsAt)} disabled={partner.status === "terminated" && !restarting} onChange={(event) => { if (event.target.value) setPartner({ ...partner, startsAt: fromDateTimeLocal(event.target.value) }); }} /></label><label className="radio-row"><input type="checkbox" checked={partner.endsAt === null} disabled={partner.status === "terminated" && !restarting} onChange={(event) => setPartner({ ...partner, endsAt: event.target.checked ? null : defaultEndDate(partner.startsAt) })} />长期合作，不设置到期时间</label>{partner.endsAt !== null ? <><label>到期时间<input className="input" required type="datetime-local" value={toDateTimeLocal(partner.endsAt)} disabled={partner.status === "terminated" && !restarting} onChange={(event) => { if (event.target.value) setPartner({ ...partner, endsAt: fromDateTimeLocal(event.target.value) }); }} /></label><div className="lifecycle-quick-actions"><button className="btn btn-secondary" type="button" onClick={() => setPartner({ ...partner, endsAt: extendDate(partner.endsAt, 7) })}>延长 7 天</button><button className="btn btn-secondary" type="button" onClick={() => setPartner({ ...partner, endsAt: extendDate(partner.endsAt, 30) })}>延长 30 天</button><button className="btn btn-secondary" type="button" onClick={() => setPartner({ ...partner, endsAt: extendDate(partner.endsAt, 90) })}>延长 90 天</button></div></> : null}<small className="field-help">到期时间一到，推广归因和新佣金会立即停止；历史佣金仍可提现。</small></fieldset><label>状态或时间调整原因<textarea className="input" maxLength={500} required={restarting} value={lifecycleReason} onChange={(event) => setLifecycleReason(event.target.value)} placeholder="开启新周期、提前终止或缩短合作时间时必填；续期、暂停和恢复时建议填写" /></label><fieldset className="commission-fieldset"><legend>佣金方式（只能选择一种）</legend><label className="radio-row"><input type="radio" checked={partner.commissionMode === "fixed"} onChange={() => setPartner({ ...partner, commissionMode: "fixed" })} />固定金额</label><label className="radio-row"><input type="radio" checked={partner.commissionMode === "percentage"} onChange={() => setPartner({ ...partner, commissionMode: "percentage" })} />订单比例</label>{partner.commissionMode === "fixed" ? <label>每笔佣金（元）<input className="input" type="number" min="0" step="0.01" value={(partner.fixedCommissionFen / 100).toFixed(2)} onChange={(event) => setPartner({ ...partner, fixedCommissionFen: Math.round(Number(event.target.value) * 100) })} /></label> : <label>佣金比例（%）<input className="input" type="number" min="0" max="100" step="0.01" value={(partner.commissionRateBasisPts / 100).toFixed(2)} onChange={(event) => setPartner({ ...partner, commissionRateBasisPts: Math.round(Number(event.target.value) * 100) })} /></label>}</fieldset><label>线下收款说明<input className="input" value={partner.payoutInstructions ?? ""} onChange={(event) => setPartner({ ...partner, payoutInstructions: event.target.value || null })} /></label><label>内部备注<textarea className="input" value={partner.notes ?? ""} onChange={(event) => setPartner({ ...partner, notes: event.target.value || null })} /></label><button className="btn btn-primary" disabled={saving}>{saving ? "保存中..." : restarting ? "确认开启新合作周期" : "保存合作配置"}</button></form></section>
    <section className="panel partner-list-panel"><div className="partner-section-head"><div><p className="mini-badge">提现申请管理</p><h2>主播申请和平台打款</h2><p>主播每 7 天可提交一次申请；佣金满 7 天且达到 ¥100 后自动进入审核。终止合作后可由管理员最终强制结清。</p></div><div className="partner-detail-actions"><Link className="btn btn-secondary" href={`/admin/partner-settlements?partnerId=${partnerId}`}>查看提现申请</Link><button className="btn btn-primary" type="button" disabled={partner.effectiveStatus !== "terminated" && partner.effectiveStatus !== "expired"} title={partner.effectiveStatus !== "terminated" && partner.effectiveStatus !== "expired" ? "仅已终止或已到期的主播可以最终强制结清" : undefined} onClick={() => void forceFinalWithdrawal()}>最终强制结清</button></div></div></section>
    <section className="panel partner-list-panel"><div className="partner-section-head"><div><p className="mini-badge">操作记录</p><h2>合作生命周期</h2><p>记录创建、开启新周期、续期、暂停、恢复、时间调整和提前终止。</p></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>时间</th><th>操作人</th><th>操作</th><th>合作时间变化</th><th>原因</th></tr></thead><tbody>{partner.lifecycleEvents.length ? partner.lifecycleEvents.map((event) => <tr key={event.id}><td>{dateTime(event.createdAt)}</td><td>{event.actorUser.email || "管理员"}</td><td>{lifecycleActionLabel(event.action)}</td><td>{formatScheduleChange(event)}</td><td>{event.reason || "-"}</td></tr>) : <tr><td colSpan={5}>暂无合作操作记录</td></tr>}</tbody></table></div></section>
    <section className="panel partner-list-panel"><div className="partner-section-head"><div><p className="mini-badge">推广链接</p><h2>全部来源</h2></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>名称</th><th>链接</th><th>落地页</th><th>访问量</th><th>状态</th><th>操作</th></tr></thead><tbody>{partner.links.map((link) => <tr key={link.id}><td>{link.name}</td><td><div className="link-cell"><code>{origin ? `${origin}/r/${link.code}` : `/r/${link.code}`}</code><button className="text-button" type="button" disabled={!origin} onClick={() => void copy(`${origin}/r/${link.code}`)}>复制</button></div></td><td>{link.landingPath}</td><td>{link._count.clicks}</td><td><span className={`status ${link.status === "active" ? "status-success" : "status-error"}`}>{link.status === "active" ? "有效" : "已禁用"}</span></td><td><button className="text-button" type="button" onClick={() => void updateLinkStatus(link.id, link.status === "active" ? "disabled" : "active")}>{link.status === "active" ? "停用" : "启用"}</button></td></tr>)}</tbody></table></div></section>
    <section className="partner-data-grid"><section className="panel partner-list-panel"><div className="partner-section-head"><div><p className="mini-badge">佣金明细</p><h2>成交和冲销记录</h2></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>时间</th><th>用户</th><th>订单金额</th><th>佣金</th><th>状态</th><th>操作</th></tr></thead><tbody>{partner.commissions.length ? partner.commissions.map((item) => <tr key={item.id}><td>{dateTime(item.createdAt)}</td><td>{item.customerEmail}</td><td>{money(item.orderAmountFen)}</td><td>{money(item.commissionAmountFen)}</td><td><span className="status status-pending">{item.status === "pending" ? "待结算" : item.status === "settled" ? "已结算" : "已冲销"}</span></td><td>{item.status === "pending" ? <button className="text-button" type="button" onClick={() => void reverse(item.rechargeOrderId)}>冲销</button> : item.reversalReason || "-"}</td></tr>) : <tr><td colSpan={6}>暂无佣金记录</td></tr>}</tbody></table></div></section><section className="panel partner-list-panel"><div className="partner-section-head"><div><p className="mini-badge">提现申请</p><h2>审核与打款状态</h2></div><Link className="btn btn-secondary" href={`/admin/partner-settlements?partnerId=${partnerId}`}>前往处理</Link></div><div className="settlement-list">{partner.settlements.length ? partner.settlements.map((settlement) => <article key={settlement.id}><strong>{money(settlement.actualAmountFen ?? settlement.requestedAmountFen ?? settlement.amountFen)}</strong><span>{dateTime(settlement.periodStart)} 至 {dateTime(settlement.periodEnd)}</span><span className={`status ${settlement.status === "paid" ? "status-success" : settlement.status === "rejected" || settlement.status === "void" ? "status-error" : "status-pending"}`}>{settlementStatusLabel(settlement.status)}</span>{settlement.status === "rejected" ? <small>驳回原因：{settlement.rejectionReason || "-"}</small> : settlement.status === "paid" ? <small>{settlement.paymentMethod === "alipay" ? "支付宝" : settlement.paymentMethod === "wechat" ? "微信" : ""} 凭证：{settlement.paymentReference || "-"}</small> : settlement.status === "awaiting_payment" ? <small>已审核通过，等待线下打款。</small> : settlement.status === "reviewing" ? <small>等待平台审核。</small> : <small>该申请已作废。</small>}</article>) : <p className="admin-empty">暂无提现申请</p>}</div></section></section>
  </main>;
}
function money(fen: number) { return `￥${(fen / 100).toFixed(2)}`; }
function dateTime(value: string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }
function settlementStatusLabel(status: Detail["settlements"][number]["status"]) { return status === "reviewing" ? "审核中" : status === "awaiting_payment" ? "待打款" : status === "paid" ? "已完成" : status === "rejected" ? "已驳回" : "已作废"; }
function effectiveStatusLabel(status: EffectiveStatus) { return status === "pending" ? "待开始" : status === "active" ? "合作中" : status === "paused" ? "已暂停" : status === "expired" ? "已到期" : "已终止"; }
function toDateTimeLocal(value: string) { const date = new Date(value); const offset = date.getTimezoneOffset() * 60_000; return new Date(date.getTime() - offset).toISOString().slice(0, 16); }
function fromDateTimeLocal(value: string) { return new Date(value).toISOString(); }
function defaultEndDate(startsAt: string) { const date = new Date(startsAt); date.setDate(date.getDate() + 30); return date.toISOString(); }
function extendDate(value: string | null, days: number) { const date = value ? new Date(value) : new Date(); date.setDate(date.getDate() + days); return date.toISOString(); }
function lifecycleActionLabel(action: string) { return action === "created" ? "创建合作" : action === "restarted" ? "开启新合作周期" : action === "extended" ? "延长合作" : action === "renewed" ? "恢复并续期" : action === "paused" ? "暂停合作" : action === "resumed" ? "恢复合作" : action === "terminated" ? "提前终止" : action === "expired_finalized" ? "到期最终结清" : action === "schedule_updated" ? "调整合作时间" : "更新状态"; }
function formatScheduleChange(event: Detail["lifecycleEvents"][number]) { const before = event.previousStartsAt ? `${dateTime(event.previousStartsAt)} 至 ${event.previousEndsAt ? dateTime(event.previousEndsAt) : "长期"}` : "-"; const after = event.newStartsAt ? `${dateTime(event.newStartsAt)} 至 ${event.newEndsAt ? dateTime(event.newEndsAt) : "长期"}` : "-"; return before === after ? after : `${before} → ${after}`; }
