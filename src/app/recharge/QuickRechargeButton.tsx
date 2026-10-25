"use client";

import { useEffect, useRef, useState } from "react";

type RechargeOrder = {
  id: string;
  packageName: string;
};

type MockPayment = {
  provider: "mock";
  label: string;
};

type AlipayPayment = {
  provider: "alipay_f2f";
  label: string;
  qrCodeDataUrl: string;
  mobilePayUrl: string;
  expiresAt: string;
};

type Payment = MockPayment | AlipayPayment;

type OrderResponse = {
  order?: RechargeOrder;
  payment?: Payment;
  message?: string;
};

type PaymentStatusResponse = {
  paid?: boolean;
  expired?: boolean;
  message?: string;
};

type QuickRechargeButtonProps = {
  className?: string;
  children: React.ReactNode;
  autoStart?: boolean;
  onPaymentSuccess?: () => void | Promise<void>;
};

const SINGLE_GENERATION_PACKAGE_ID = "single_generation";

export default function QuickRechargeButton({ className, children, autoStart = false, onPaymentSuccess }: QuickRechargeButtonProps) {
  const [order, setOrder] = useState<RechargeOrder | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const autoStartedRef = useRef(false);
  const paymentCompletedRef = useRef(false);

  useEffect(() => {
    if (!autoStart || autoStartedRef.current) return;
    autoStartedRef.current = true;
    void createRechargeOrder();
  }, [autoStart]);

  useEffect(() => {
    if (!order || payment?.provider !== "alipay_f2f") return;

    const timer = window.setInterval(() => void checkPayment(), 4000);
    return () => window.clearInterval(timer);
  }, [order?.id, payment?.provider]);

  async function createRechargeOrder() {
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/recharge/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ packageId: SINGLE_GENERATION_PACKAGE_ID })
      });
      const data = await response.json() as OrderResponse;
      if (!response.ok || !data.order || !data.payment) throw new Error(data.message ?? "创建充值订单失败");

      setOrder(data.order);
      setPayment(data.payment);

      if (data.payment.provider === "alipay_f2f" && isMobileDevice()) {
        try {
          window.location.assign(data.payment.mobilePayUrl);
        } catch {
          setMessage("未能自动打开支付宝，请使用付款面板中的二维码或再次打开支付宝。");
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "创建充值订单失败");
    } finally {
      setLoading(false);
    }
  }

  async function checkPayment() {
    if (!order) return;
    setChecking(true);
    try {
      const response = await fetch(`/api/recharge/orders/${order.id}/status`, { cache: "no-store" });
      const data = await response.json() as PaymentStatusResponse;
      if (!response.ok) throw new Error(data.message ?? "查询支付状态失败");
      if (data.paid) {
        await completePayment();
        return;
      }
      if (data.expired) {
        setOrder(null);
        setPayment(null);
        setMessage("充值订单已过期，请重新点击充值。");
      } else {
        setMessage("尚未收到支付成功通知，请完成支付后稍等片刻。");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "查询支付状态失败");
    } finally {
      setChecking(false);
    }
  }

  async function completeMockPayment() {
    if (!order) return;
    setChecking(true);
    try {
      const response = await fetch(`/api/recharge/orders/${order.id}/pay`, { method: "POST" });
      const data = await response.json() as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "支付失败");
      await completePayment();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "支付失败");
    } finally {
      setChecking(false);
    }
  }

  async function completePayment() {
    if (paymentCompletedRef.current) return;
    paymentCompletedRef.current = true;
    setOrder(null);
    setPayment(null);
    setMessage("");
    if (onPaymentSuccess) {
      await onPaymentSuccess();
      return;
    }
    window.location.reload();
  }

  function closePaymentSheet() {
    setOrder(null);
    setPayment(null);
    setMessage("");
  }

  return (
    <>
      <button className={className} type="button" disabled={loading} onClick={() => void createRechargeOrder()}>
        {loading ? "正在创建订单..." : children}
      </button>
      {message ? <p className="quick-recharge-message error" role="status">{message}</p> : null}
      {order && payment ? (
        <div className="payment-sheet-backdrop" role="presentation" onClick={closePaymentSheet}>
          <section className="payment-sheet panel" role="dialog" aria-modal="true" aria-label={payment.provider === "alipay_f2f" ? "支付宝付款二维码" : "模拟支付"} onClick={(event) => event.stopPropagation()}>
            {payment.provider === "alipay_f2f" ? (
              <div className="qr-card">
                <p className="payment-expire">订单有效期至：{new Date(payment.expiresAt).toLocaleString("zh-CN")}</p>
                <img src={payment.qrCodeDataUrl} alt="支付宝付款二维码" />
                <div className="payment-actions">
                  <a className="btn btn-primary" href={payment.mobilePayUrl}>打开支付宝支付</a>
                  <button className="btn btn-secondary" type="button" disabled={checking} onClick={() => void checkPayment()}>{checking ? "查询中..." : "我已完成支付"}</button>
                </div>
              </div>
            ) : (
              <div className="qr-card">
                <p>{payment.label}</p>
                <p>当前启用模拟支付，确认后套餐权益立即生效。</p>
                <button className="btn btn-primary" type="button" disabled={checking} onClick={() => void completeMockPayment()}>{checking ? "确认中..." : "模拟支付成功"}</button>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}

function isMobileDevice() {
  return window.matchMedia("(max-width: 760px)").matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}
