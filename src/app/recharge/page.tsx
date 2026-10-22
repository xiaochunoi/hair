"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type User = {
  id: string;
  email: string;
  role?: string;
  unlimitedGenerations?: boolean;
  isSuperAdmin?: boolean;
  referralCode?: string | null;
  availableCredits?: number;
  reservedCredits?: number;
  availableGenerations?: number;
  partialCredits?: number;
  invitedCount?: number;
  referralRegistrationsPerReward?: number;
  referralsUntilNextReward?: number;
  referralRewardsEarned?: number;
};
type RechargePackage = {
  id: string;
  name: string;
  displayPrice: string;
  displayTitle: string;
  displaySubtitle: string;
  amountFen: number;
  generationCount: number;
  imageCount: number;
  featured: boolean;
};
type RechargeOrder = {
  id: string;
  packageName: string;
  status: string;
  paidAt?: string | null;
};
type MockRechargePayment = { provider: "mock"; label: string };
type AlipayRechargePayment = {
  provider: "alipay_f2f";
  label: string;
  outTradeNo: string;
  qrCodeUrl: string;
  qrCodeDataUrl: string;
  mobilePayUrl: string;
  expiresAt: string;
};
type RechargePayment = MockRechargePayment | AlipayRechargePayment;

type PackageDetail = {
  icon: string;
  average: string;
  button: string;
  perks: string[];
};

const PACKAGE_DETAILS: Record<string, PackageDetail> = {
  single_generation: {
    icon: "⚡",
    average: "￥19.9 / 次",
    button: "购买一次生成",
    perks: ["1 次完整生成", "5 张高清参考图", "支付后次数立即到账"]
  }
};

export default function RechargePage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [packages, setPackages] = useState<RechargePackage[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<RechargeOrder | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<RechargePayment | null>(null);
  const [loadingPackageId, setLoadingPackageId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [message, setMessage] = useState("");
  const [origin, setOrigin] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [isPaymentSheetOpen, setPaymentSheetOpen] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    void boot();
  }, []);

  useEffect(() => {
    if (!selectedOrder || selectedPayment?.provider !== "alipay_f2f") return;

    const orderId = selectedOrder.id;
    let cancelled = false;
    async function pollStatus() {
      try {
        const result = await fetchOrderStatus(orderId);
        if (cancelled) return;
        await applyOrderStatus(result);
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "查询支付状态失败");
      }
    }

    void pollStatus();
    const timer = window.setInterval(pollStatus, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedOrder?.id, selectedPayment?.provider]);

  const referralRegistrationsPerReward = user?.referralRegistrationsPerReward ?? 15;
  const referralsUntilNextReward = user?.referralsUntilNextReward ?? referralRegistrationsPerReward;
  const referralProgress = (user?.invitedCount ?? 0) % referralRegistrationsPerReward;
  const referralLink = user?.referralCode && origin
    ? `${origin}/register?ref=${encodeURIComponent(user.referralCode)}`
    : "";

  async function boot() {
    const meData = await refreshCurrentUser();
    if (!meData.user) {
      router.push("/login?next=/recharge");
      return;
    }

    const packageResponse = await fetch("/api/recharge/packages");
    const packageData: { packages: RechargePackage[] } = await packageResponse.json();
    setPackages(packageData.packages);
  }

  async function refreshCurrentUser() {
    const meResponse = await fetch("/api/auth/me");
    const meData: { user: User | null } = await meResponse.json();
    setUser(meData.user);
    return meData;
  }

  async function createOrder(packageId: string) {
    setLoadingPackageId(packageId);
    setSelectedOrder(null);
    setSelectedPayment(null);
    setPaymentSheetOpen(false);
    setMessage("");
    try {
      const response = await fetch("/api/recharge/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ packageId })
      });
      const data = await readApiJson<{ order?: RechargeOrder; payment?: RechargePayment; message?: string }>(response, "创建充值订单失败");
      if (!response.ok || !data.order || !data.payment) throw new Error(data.message ?? "创建充值订单失败");
      setSelectedOrder(data.order);
      setSelectedPayment(data.payment);
      setPaymentSheetOpen(data.payment.provider === "alipay_f2f");
      setMessage(data.payment.provider === "mock" ? "充值订单已创建，请完成模拟支付。" : "支付宝订单已创建，请扫码支付。支付成功后本页会自动更新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "创建充值订单失败");
    } finally {
      setLoadingPackageId(null);
    }
  }

  async function mockPay() {
    if (!selectedOrder) return;
    setPaying(true);
    setMessage("");
    try {
      const response = await fetch(`/api/recharge/orders/${selectedOrder.id}/pay`, { method: "POST" });
      const data = await readApiJson<{ message?: string }>(response, "支付失败");
      if (!response.ok) throw new Error(data.message ?? "支付失败");
      setSelectedOrder(null);
      setSelectedPayment(null);
      setPaymentSheetOpen(false);
      await refreshCurrentUser();
      setMessage("充值成功，套餐权益已生效。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "支付失败");
    } finally {
      setPaying(false);
    }
  }

  async function refreshPaymentStatus() {
    if (!selectedOrder) return;
    setCheckingStatus(true);
    setMessage("");
    try {
      const result = await fetchOrderStatus(selectedOrder.id);
      await applyOrderStatus(result);
      if (!result.paid && !result.expired) setMessage("尚未收到支付成功通知，请完成支付后稍等片刻。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "查询支付状态失败");
    } finally {
      setCheckingStatus(false);
    }
  }

  async function fetchOrderStatus(orderId: string) {
    const response = await fetch(`/api/recharge/orders/${orderId}/status`, { cache: "no-store" });
    const data = await readApiJson<{ order?: RechargeOrder; paid?: boolean; expired?: boolean; message?: string }>(response, "查询支付状态失败");
    if (!response.ok) throw new Error(data.message ?? "查询支付状态失败");
    return data;
  }

  async function applyOrderStatus(data: { order?: RechargeOrder; paid?: boolean; expired?: boolean }) {
    if (data.paid) {
      setSelectedOrder(null);
      setSelectedPayment(null);
      setPaymentSheetOpen(false);
      await refreshCurrentUser();
      setMessage("充值成功，套餐权益已生效。");
      return;
    }

    if (data.expired) {
      setSelectedOrder(null);
      setSelectedPayment(null);
      setPaymentSheetOpen(false);
      setMessage("充值订单已过期，请重新创建订单。");
      return;
    }

    if (data.order) setSelectedOrder(data.order);
  }

  async function copyReferralLink() {
    if (!referralLink) return;
    setCopyMessage("");
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopyMessage("邀请链接已复制");
    } catch {
      setCopyMessage("复制失败，请手动选择链接复制");
    }
  }

  function openPaymentSheet() {
    if (selectedPayment?.provider !== "alipay_f2f") return;
    setPaymentSheetOpen(true);
  }

  function closePaymentSheet() {
    setPaymentSheetOpen(false);
  }

  const messageClassName = message.includes("失败") || message.includes("不存在") || message.includes("更新") || message.includes("过期")
    ? "error"
    : "success";

  return (
    <main className="recharge-page shell">
      {user ? (
        <section className="recharge-hero panel">
          <p className="account-line">
            <Link className="account-avatar" href="/m" aria-label="返回主页">👤</Link>
            <span className="account-credit">⭐ 当前可生成：<strong>{user.unlimitedGenerations ? "无限" : user.availableGenerations ?? 0}</strong> 次</span>
            {user.isSuperAdmin ? <Link href="/admin">进入管理后台</Link> : null}
          </p>
        </section>
      ) : null}

      {message ? <p className={`inline-message ${messageClassName}`}>{message}</p> : null}

      <section className={`package-grid${packages.length === 1 ? " single" : ""}`}>
        {packages.map((pkg) => {
          const detail = PACKAGE_DETAILS[pkg.id];
          return (
            <article className={`package-card panel${pkg.featured ? " featured" : ""}`} key={pkg.id}>
              {pkg.featured ? <span className="recommend-badge">推荐</span> : null}
              <div className="package-icon" aria-hidden="true">{detail?.icon ?? "套"}</div>
              <h2>{pkg.name}</h2>
              <div className="package-price">{pkg.displayPrice}</div>
              <p className="package-title">{pkg.displayTitle}</p>
              <p className="package-subtitle">{pkg.displaySubtitle}</p>
              {detail ? <p className="package-average">{detail.average}</p> : null}
              {detail ? (
                <ul className="package-perks">
                  {detail.perks.map((perk) => <li key={perk}>{perk}</li>)}
                </ul>
              ) : null}
              <button className="btn btn-primary" type="button" disabled={Boolean(loadingPackageId)} onClick={() => createOrder(pkg.id)}>
                {loadingPackageId === pkg.id ? "创建订单中..." : detail?.button ?? "立即购买"}
              </button>
            </article>
          );
        })}
      </section>

      {user ? (
        <section className="referral-panel panel">
          <div className="referral-main">
            <div>
              <p className="mini-badge">邀请好友</p>
              <h2>每邀请 <strong>{referralRegistrationsPerReward}</strong> 位新好友注册，自己免费生成一次</h2>
              <p>好友必须首次通过你的链接完成注册才会计入进度；已注册过或已被他人邀请过的账号不会重复计入。每满 {referralRegistrationsPerReward} 位新好友，你将获得 1 次免费生成奖励（5 张图片）。</p>
            </div>
          </div>
          <div className="referral-copy">
            <label className="referral-link-field">
              <span aria-hidden="true">🔗</span>
              <input className="input" value={referralLink || "正在生成邀请链接..."} readOnly onFocus={(event) => event.currentTarget.select()} />
            </label>
            <button className="btn btn-secondary" type="button" disabled={!referralLink} onClick={copyReferralLink}>复制分享链接</button>
            {copyMessage ? <span className={copyMessage.includes("失败") ? "error" : "success"}>{copyMessage}</span> : null}
          </div>
          <div className="referral-stats" aria-label="邀请奖励统计">
            <p><span>已邀请人数</span><strong>{user.invitedCount ?? 0}</strong></p>
            <p><span>本轮邀请进度</span><strong>{referralProgress} / {referralRegistrationsPerReward}</strong></p>
            <p><span>距下次奖励</span><strong>{referralsUntilNextReward} 人</strong></p>
            <p><span>已获免费次数</span><strong>{user.referralRewardsEarned ?? 0}</strong></p>
            <p><span>可用次数</span><strong>{user.unlimitedGenerations ? "无限" : user.availableGenerations ?? 0}</strong></p>
          </div>
        </section>
      ) : null}

      {selectedOrder && selectedPayment ? (
        <section className={`payment-panel panel${selectedPayment.provider === "mock" ? " mock-only" : ""}`}>
          <div className="payment-copy">
            <p className="mini-badge">{selectedPayment.label}</p>
            <h2>{selectedOrder.packageName}</h2>
            {selectedPayment.provider === "mock" ? (
              <p>当前启用模拟支付，点击确认后套餐权益立即生效。</p>
            ) : (
              <>
                <p>请使用支付宝扫码完成付款，页面会每 4 秒自动查询支付状态。</p>
                <p className="payment-expire">订单有效期至：{new Date(selectedPayment.expiresAt).toLocaleString("zh-CN")}</p>
              </>
            )}
          </div>

          {selectedPayment.provider === "mock" ? (
            <button className="btn btn-primary" type="button" disabled={paying} onClick={mockPay}>{paying ? "确认中..." : "模拟支付成功"}</button>
          ) : (
            <div className="payment-summary-actions">
              <button className="btn btn-primary" type="button" onClick={openPaymentSheet}>查看付款二维码</button>
              <button className="btn btn-secondary" type="button" disabled={checkingStatus} onClick={refreshPaymentStatus}>{checkingStatus ? "查询中..." : "我已完成支付"}</button>
            </div>
          )}
        </section>
      ) : null}

      {selectedOrder && selectedPayment?.provider === "alipay_f2f" && isPaymentSheetOpen ? (
        <div className="payment-sheet-backdrop" role="presentation" onClick={closePaymentSheet}>
          <section className="payment-sheet panel" role="dialog" aria-modal="true" aria-label="支付宝付款二维码" onClick={(event) => event.stopPropagation()}>
            <div className="qr-card">
              <p className="payment-expire">订单有效期至：{new Date(selectedPayment.expiresAt).toLocaleString("zh-CN")}</p>
              <img src={selectedPayment.qrCodeDataUrl} alt="支付宝付款二维码" />
              <div className="payment-actions">
                <a className="btn btn-primary" href={selectedPayment.mobilePayUrl} target="_blank" rel="noreferrer">打开支付宝支付</a>
                <button className="btn btn-secondary" type="button" disabled={checkingStatus} onClick={refreshPaymentStatus}>{checkingStatus ? "查询中..." : "我已完成支付"}</button>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      <Link className="mobile-home-link" href="/m">返回主页</Link>

      <div className="cta-row recharge-actions">
        <Link className="btn btn-secondary" href="/upload">去生成报告</Link>
      </div>
    </main>
  );
}

async function readApiJson<T extends { message?: string }>(response: Response, fallbackMessage: string): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return response.json() as Promise<T>;

  return {
    message: response.ok ? fallbackMessage : `${fallbackMessage}，请稍后重试。`
  } as T;
}
