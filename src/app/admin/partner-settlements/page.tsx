"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

type Withdrawal = { id: string; partnerId: string; status: "reviewing" | "awaiting_payment" | "paid" | "rejected"; requestedAmountFen: number; actualAmountFen: number | null; submittedAt: string; reviewedAt: string | null; rejectionReason: string | null; paymentMethod: "alipay" | "wechat" | null; paymentReference: string | null; paymentNote: string | null; paidAt: string | null; forceBelowMinimum: boolean; createdByPartner: boolean; partner: { name: string; platform: string | null }; _count: { commissions: number } };

export default function PartnerSettlementsPage() {
  return <Suspense fallback={<main className="partner-admin-page shell" />}><PartnerSettlementsPageContent /></Suspense>;
}

function PartnerSettlementsPageContent() {
  const searchParams = useSearchParams();
  const partnerId = searchParams.get("partnerId")?.trim() || "";
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [status, setStatus] = useState<"reviewing" | "awaiting_payment" | "paid" | "rejected">("reviewing");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [paymentTarget, setPaymentTarget] = useState<Withdrawal | null>(null);
  const [payment, setPayment] = useState({ method: "alipay" as "alipay" | "wechat", reference: "", amountYuan: "", note: "" });

  useEffect(() => { void load(); }, [status, partnerId]);
  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status });
      if (partnerId) params.set("partnerId", partnerId);
      const response = await fetch(`/api/admin/partner-settlements?${params.toString()}`, { cache: "no-store" });
      const data = await response.json() as { withdrawals?: Withdrawal[]; message?: string };
      if (!response.ok) throw new Error(data.message ?? "读取提现申请失败");
      setWithdrawals(data.withdrawals ?? []);
    } catch (error) { setMessage(error instanceof Error ? error.message : "读取提现申请失败"); }
    finally { setLoading(false); }
  }
  async function update(withdrawal: Withdrawal, action: "approve" | "reject") {
    const reason = action === "reject" ? window.prompt("请输入驳回原因：") : "";
    if (action === "reject" && !reason) return;
    try {
      const response = await fetch("/api/admin/partner-settlements", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ settlementId: withdrawal.id, action, reason }) });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "处理提现申请失败");
      setMessage(action === "approve" ? "已审核通过，等待线下打款。" : "已驳回，相关佣金已退回可提现余额。"); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "处理提现申请失败"); }
  }
  function openPayment(withdrawal: Withdrawal) { setPaymentTarget(withdrawal); setPayment({ method: "alipay", reference: "", amountYuan: (withdrawal.requestedAmountFen / 100).toFixed(2), note: "" }); }
  async function completePayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!paymentTarget) return;
    try {
      const response = await fetch("/api/admin/partner-settlements", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ settlementId: paymentTarget.id, action: "complete_payment", paymentMethod: payment.method, paymentReference: payment.reference, actualAmountFen: Math.round(Number(payment.amountYuan) * 100), paymentNote: payment.note }) });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "登记打款失败");
      setPaymentTarget(null); setMessage("打款信息已登记，提现状态已完成。"); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "登记打款失败"); }
  }
  return <main className="partner-admin-page shell">
    <section className="panel admin-hero"><div><p className="mini-badge">主播提现申请</p><h1>审核与打款核销</h1><p>主播申请后佣金会锁定；审核通过后，使用支付宝或微信线下打款，再登记流水号完成核销。</p></div><div className="admin-hero-actions"><Link className="btn btn-secondary" href="/admin/partners">返回主播合作后台</Link></div></section>
    {message ? <p className={`inline-message ${message.includes("失败") || message.includes("驳回") ? "error" : "success"}`}>{message}</p> : null}
    <section className="panel partner-list-panel"><div className="withdrawal-admin-tabs">{(["reviewing", "awaiting_payment", "paid", "rejected"] as const).map((item) => <button className={status === item ? "active" : ""} type="button" key={item} onClick={() => setStatus(item)}>{statusLabel(item)}</button>)}</div><div className="table-wrap"><table className="data-table"><thead><tr><th>主播</th><th>申请金额</th><th>佣金笔数</th><th>申请时间</th><th>状态</th><th>操作</th></tr></thead><tbody>{withdrawals.length ? withdrawals.map((item) => <tr key={item.id}><td><strong>{item.partner.name}</strong><small>{item.partner.platform || "未填写平台"}</small></td><td>{money(item.requestedAmountFen)}{item.forceBelowMinimum ? <small>管理员最终结清</small> : null}</td><td>{item._count.commissions} 笔</td><td>{dateTime(item.submittedAt)}</td><td><span className="status status-pending">{statusLabel(item.status)}</span>{item.rejectionReason ? <small>原因：{item.rejectionReason}</small> : null}</td><td>{item.status === "reviewing" ? <div className="withdrawal-actions"><button className="text-button" type="button" onClick={() => void update(item, "approve")}>审核通过</button><button className="text-button danger-text" type="button" onClick={() => void update(item, "reject")}>驳回</button></div> : item.status === "awaiting_payment" ? <button className="btn btn-primary" type="button" onClick={() => openPayment(item)}>登记打款</button> : item.status === "paid" ? <small>{item.paymentMethod === "alipay" ? "支付宝" : "微信"}<br />{item.paymentReference}<br />{dateTime(item.paidAt ?? item.submittedAt)}</small> : "-"}</td></tr>) : <tr><td colSpan={6}>{loading ? "读取中..." : "暂无该状态的提现申请。"}</td></tr>}</tbody></table></div></section>
    {paymentTarget ? <div className="payment-sheet-backdrop" role="presentation"><form className="panel withdrawal-payment-form" onSubmit={completePayment}><div className="partner-section-head"><div><p className="mini-badge">线下打款核销</p><h2>{paymentTarget.partner.name} · {money(paymentTarget.requestedAmountFen)}</h2><p>请先完成真实线下转账，再填写下列凭证。</p></div><button className="text-button" type="button" onClick={() => setPaymentTarget(null)}>关闭</button></div><label>打款方式<select className="input" value={payment.method} onChange={(event) => setPayment({ ...payment, method: event.target.value as "alipay" | "wechat" })}><option value="alipay">支付宝</option><option value="wechat">微信</option></select></label><label>实际打款金额（元）<input className="input" required type="number" min="0.01" step="0.01" value={payment.amountYuan} onChange={(event) => setPayment({ ...payment, amountYuan: event.target.value })} /></label><label>打款流水号 / 凭证<input className="input" required value={payment.reference} onChange={(event) => setPayment({ ...payment, reference: event.target.value })} /></label><label>调整说明（金额不一致时必填）<textarea className="input" value={payment.note} onChange={(event) => setPayment({ ...payment, note: event.target.value })} /></label><button className="btn btn-primary">确认已打款并完成核销</button></form></div> : null}
  </main>;
}
function money(fen: number) { return `￥${(fen / 100).toFixed(2)}`; }
function dateTime(value: string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }
function statusLabel(status: string) { return status === "reviewing" ? "审核中" : status === "awaiting_payment" ? "待打款" : status === "paid" ? "已完成" : status === "rejected" ? "已驳回" : status; }
