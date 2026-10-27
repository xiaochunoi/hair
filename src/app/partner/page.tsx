"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import "./partner.css";

type Withdrawal = {
  withdrawableFen: number; frozenFen: number; lockedFen: number; minimumWithdrawalFen: number; nextCommissionEligibleAt: string | null; nextSubmissionAt: string | null; canSubmit: boolean; disabledReason: string | null; openWithdrawal: { id: string; status: string; requestedAmountFen: number; submittedAt: string } | null;
};
type EffectiveStatus = "pending" | "active" | "paused" | "expired" | "terminated";
type PartnerDashboard = {
  id: string; name: string; platform: string | null; status: "active" | "paused" | "terminated"; effectiveStatus: EffectiveStatus; startsAt: string; endsAt: string | null; terminatedAt: string | null; commissionMode: "fixed" | "percentage"; fixedCommissionFen: number; commissionRateBasisPts: number;
  links: { id: string; code: string; name: string; landingPath: string; status: string }[];
  summary: { registrations: number; paidOrders: number; gmvFen: number; pendingCommissionFen: number; settledCommissionFen: number };
  registrationReward: { registrationsPerReward: number; currentRewardTarget: number; currentProgress: number; registrationsUntilNextReward: number; rewardsEarned: number };
  withdrawal: Withdrawal;
  commissions: { id: string; orderAmountFen: number; commissionAmountFen: number; commissionMode: string; status: string; createdAt: string; customerEmail: string; rechargeOrder: { packageName: string; paidAt: string | null }; partnerLink: { name: string; code: string } | null }[];
  settlements: { id: string; requestedAmountFen: number; actualAmountFen: number | null; status: string; submittedAt: string; reviewedAt: string | null; rejectionReason: string | null; paymentMethod: string | null; paymentReference: string | null; paidAt: string | null; paymentNote: string | null; forceBelowMinimum: boolean }[];
};

export default function PartnerPage() {
  const [partner, setPartner] = useState<PartnerDashboard | null | undefined>(undefined);
  const [message, setMessage] = useState("");
  const [origin, setOrigin] = useState("");
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);

  useEffect(() => { setOrigin(window.location.origin); void load(); }, []);
  async function load() {
    try {
      const response = await fetch("/api/partner/dashboard", { cache: "no-store" });
      const data = await response.json() as { partner?: PartnerDashboard | null; message?: string };
      if (response.status === 401) { window.location.href = "/login?next=/partner"; return; }
      if (!response.ok) throw new Error(data.message ?? "读取合作中心失败");
      setPartner(data.partner ?? null);
    } catch (error) { setMessage(error instanceof Error ? error.message : "读取合作中心失败"); setPartner(null); }
  }
  async function copy(link: string) { try { await navigator.clipboard.writeText(link); setMessage("推广链接已复制。"); } catch { setMessage("复制失败，请手动复制。 "); } }
  async function submitWithdrawal() {
    setSubmittingWithdrawal(true); setMessage("");
    try {
      const response = await fetch("/api/partner/withdrawals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID() }) });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "提交提现申请失败");
      setMessage("提现申请已提交，等待平台审核。"); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "提交提现申请失败"); }
    finally { setSubmittingWithdrawal(false); }
  }

  if (partner === undefined) return <main className="partner-page shell"><section className="panel partner-hero"><p>正在加载合作中心...</p></section></main>;
  if (!partner && message) return <main className="partner-page shell"><section className="panel partner-hero"><p className="mini-badge">合作中心</p><h1>合作中心加载失败</h1><p>{message}</p><button className="btn btn-primary" type="button" onClick={() => { setPartner(undefined); setMessage(""); void load(); }}>重新加载</button><Link className="btn btn-secondary" href="/upload">返回生成台</Link></section></main>;
  if (!partner) return <main className="partner-page shell"><section className="panel partner-hero"><p className="mini-badge">合作中心</p><h1>当前账号尚未绑定主播合作档案</h1><p>请联系平台管理员，将你的已注册网站账号绑定到主播合作档案后再进入。</p><Link className="btn btn-secondary" href="/upload">返回生成台</Link></section></main>;
  const rule = partner.commissionMode === "fixed" ? `固定 ${money(partner.fixedCommissionFen)} / 成功订单` : `订单金额的 ${(partner.commissionRateBasisPts / 100).toFixed(2)}%`;
  const readonlyNotice = partner.effectiveStatus === "active" ? "推广链接有效，佣金在订单支付成功后自动生成。" : partner.effectiveStatus === "pending" ? `合作将在 ${dateTime(partner.startsAt)} 开始，开始前推广链接不会产生归因或佣金。` : partner.effectiveStatus === "paused" ? "合作已暂停：可查看历史数据，暂停期间不会产生新佣金。" : partner.effectiveStatus === "expired" ? "合作已到期：不再产生新佣金；此前符合条件的佣金仍可申请提现。" : "合作已终止：不再产生新佣金；此前符合条件的佣金仍可申请提现。";
  const period = `${dateTime(partner.startsAt)} 至 ${partner.endsAt ? dateTime(partner.endsAt) : "长期合作"}`;
  return <main className="partner-page shell">
    <header className="partner-page-title"><span aria-hidden="true">◉</span> 主播合作中心</header>
    <section className="panel partner-hero"><div><p className="partner-kicker">主播合作中心</p><h1>{partner.name}</h1><p>{partner.platform || "合作主播"} · 当前规则：{rule}</p><p>合作周期：{period}</p><p>{readonlyNotice}</p></div><div className="partner-hero-actions"><span className={`status ${partner.effectiveStatus === "active" ? "status-success" : partner.effectiveStatus === "expired" || partner.effectiveStatus === "terminated" ? "status-error" : "status-pending"}`}><i />{effectiveStatusLabel(partner.effectiveStatus)}</span><Link className="btn btn-secondary" href="/upload">←　返回生成台</Link></div></section>
    {message ? <p className={`inline-message ${message.includes("失败") || message.includes("不足") || message.includes("尚未") ? "error" : "success"}`}>{message}</p> : null}
    <section className="partner-metric-grid"><Metric icon="♧" label="注册人数" value={String(partner.summary.registrations)} /><Metric icon="▱" label="成功订单" value={String(partner.summary.paidOrders)} /><Metric icon="▥" label="累计成交额" value={money(partner.summary.gmvFen)} /><Metric icon="▣" label="待结算佣金" value={money(partner.summary.pendingCommissionFen)} /><Metric icon="◉" label="已结算佣金" value={money(partner.summary.settledCommissionFen)} /></section>
    <section className="panel withdrawal-wallet"><div className="partner-section-head"><div><p className="mini-badge">佣金钱包</p><h2>申请提现</h2><p>订单佣金支付成功满 7 天后可提现；每次申请后需等待 7 天，单次最低 ¥100.00。</p></div>{partner.withdrawal.openWithdrawal ? <span className="status status-pending">{withdrawalStatusLabel(partner.withdrawal.openWithdrawal.status)}</span> : null}</div><div className="withdrawal-balance-grid"><Balance label="可提现佣金" value={money(partner.withdrawal.withdrawableFen)} /><Balance label="冻结中佣金" value={money(partner.withdrawal.frozenFen)} /><Balance label="申请锁定中" value={money(partner.withdrawal.lockedFen)} /></div>{partner.withdrawal.nextCommissionEligibleAt ? <p className="wallet-hint">下一笔冻结佣金最早解锁：{dateTime(partner.withdrawal.nextCommissionEligibleAt)}</p> : null}{partner.withdrawal.openWithdrawal ? <div className="withdrawal-open"><strong>本期申请 {money(partner.withdrawal.openWithdrawal.requestedAmountFen)}</strong><span>提交时间：{dateTime(partner.withdrawal.openWithdrawal.submittedAt)}</span><span>{withdrawalStatusLabel(partner.withdrawal.openWithdrawal.status)}</span></div> : <><button className="btn btn-primary withdrawal-button" type="button" disabled={!partner.withdrawal.canSubmit || submittingWithdrawal} onClick={() => void submitWithdrawal()}>{submittingWithdrawal ? "提交中..." : `申请提现 ${money(partner.withdrawal.withdrawableFen)}`}</button><p className="wallet-hint">{partner.withdrawal.disabledReason || "系统会自动锁定当前全部可提现佣金。"}</p></>}</section>
    <section className="panel partner-links-panel"><div className="partner-section-head"><div><p className="mini-badge"><span aria-hidden="true">🔗</span> 我的专属链接</p><h2>复制后分享给你的粉丝</h2><p>粉丝首次通过你的链接完成注册会计入奖励进度；每注册 {partner.registrationReward.registrationsPerReward} 位新用户，奖励 1 次免费生成。用户完成首笔付款后，归属关系会锁定并自动记录订单佣金。</p></div></div><div className="partner-registration-reward"><div className="partner-reward-summary"><span>注册奖励进度</span><strong>{partner.registrationReward.currentProgress} / {partner.registrationReward.registrationsPerReward}</strong><small>累计注册 {partner.summary.registrations} 人 · 已领取 {partner.registrationReward.rewardsEarned} 次免费生成</small></div><div className="partner-reward-progress" role="progressbar" aria-label="注册奖励进度" aria-valuemin={0} aria-valuemax={partner.registrationReward.registrationsPerReward} aria-valuenow={partner.registrationReward.currentProgress}><span style={{ width: `${Math.min(100, partner.registrationReward.currentProgress / partner.registrationReward.registrationsPerReward * 100)}%` }} /></div><div className="partner-reward-next"><span>距离下次奖励</span><strong>还差 {partner.registrationReward.registrationsUntilNextReward} 人注册</strong><small>下一个奖励节点：累计 {partner.registrationReward.currentRewardTarget} 人</small></div></div><div className="partner-link-list">{partner.links.map((link) => { const url = `${origin}/r/${link.code}`; return <article key={link.id} className="partner-link-card"><span className="partner-link-icon" aria-hidden="true">🔗</span><div><p><strong>{link.name}</strong><span className="status status-success">{link.status === "active" ? "链接有效" : "已禁用"}</span></p><code>{origin ? url : `/r/${link.code}`}　▣</code></div><button className="btn partner-copy-button" type="button" disabled={!origin} onClick={() => void copy(url)}>▣　复制链接</button></article>; })}</div></section>
    <section className="partner-data-grid"><section className="panel partner-record-panel"><div className="partner-section-head"><div><p className="mini-badge">订单佣金</p><h2>最近成交明细</h2><p>用户信息已脱敏；已结算和已冲销的历史记录仍会保留。</p></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>时间</th><th>用户</th><th>套餐</th><th>实付</th><th>佣金</th><th>状态</th></tr></thead><tbody>{partner.commissions.length ? partner.commissions.map((item) => <tr key={item.id}><td>{dateTime(item.createdAt)}</td><td>{item.customerEmail}</td><td>{item.rechargeOrder.packageName}</td><td>{money(item.orderAmountFen)}</td><td>{money(item.commissionAmountFen)}</td><td><span className="status status-pending">{item.status === "pending" ? "待解锁 / 待结算" : item.status === "settled" ? "已结算" : "已冲销"}</span></td></tr>) : <tr><td colSpan={6}><EmptyState text="暂无成交佣金记录" /></td></tr>}</tbody></table></div></section><section className="panel partner-record-panel"><div className="partner-section-head"><div><p className="mini-badge">提现记录</p><h2>申请和打款状态</h2><p>平台线下打款后会登记方式、流水号和完成时间。</p></div></div><div className="settlement-list">{partner.settlements.length ? partner.settlements.map((item) => <article key={item.id}><strong>{money(item.requestedAmountFen)}</strong><span>申请时间：{dateTime(item.submittedAt)}</span><span className="status status-pending">{withdrawalStatusLabel(item.status)}</span>{item.rejectionReason ? <small>驳回原因：{item.rejectionReason}</small> : null}{item.paidAt ? <><small>完成时间：{dateTime(item.paidAt)}</small><small>打款方式：{item.paymentMethod === "alipay" ? "支付宝" : "微信"} · 流水号：{item.paymentReference || "-"}</small><small>实际到账：{money(item.actualAmountFen ?? item.requestedAmountFen)}{item.paymentNote ? ` · ${item.paymentNote}` : ""}</small></> : null}</article>) : <EmptyState text="暂无提现记录。" />}</div></section></section>
  </main>;
}
function Metric({ icon, label, value }: { icon: string; label: string; value: string }) { return <article className="panel partner-metric"><span className="partner-metric-icon" aria-hidden="true">{icon}</span><div><span>{label}</span><strong>{value}</strong></div></article>; }
function Balance({ label, value }: { label: string; value: string }) { return <div className="withdrawal-balance"><span>{label}</span><strong>{value}</strong></div>; }
function EmptyState({ text }: { text: string }) { return <div className="partner-empty-state"><span aria-hidden="true">▧</span><p>{text}</p></div>; }
function money(value: number) { return `￥${(value / 100).toFixed(2)}`; }
function dateTime(value: string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }
function withdrawalStatusLabel(status: string) { return status === "reviewing" ? "审核中" : status === "awaiting_payment" ? "待打款" : status === "paid" ? "已完成" : status === "rejected" ? "已驳回" : status; }
function effectiveStatusLabel(status: EffectiveStatus) { return status === "pending" ? "待开始" : status === "active" ? "合作中" : status === "paused" ? "已暂停" : status === "expired" ? "已到期" : "已终止"; }
