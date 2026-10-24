"use client";

import { REFERRAL_REGISTRATIONS_PER_REWARD } from "@/lib/billing/packages";
import { safeInternalPath } from "@/lib/navigation";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";

type AuthResponse = { user?: { id: string; email: string } | null; message?: string };
type SendCodeResponse = { ok?: boolean; expiresAt?: string; resendCooldownSeconds?: number; devVerificationCode?: string; message?: string };

export default function RegisterPage() {
  return (
    <Suspense fallback={<main className="auth-page shell"><section className="auth-card panel">正在加载注册页...</section></main>}>
      <RegisterForm />
    </Suspense>
  );
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeInternalPath(searchParams.get("next"));
  const referralCode = searchParams.get("ref")?.trim().toUpperCase() || "";
  const partnerCode = searchParams.get("partner")?.trim().toUpperCase() || "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [message, setMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => setCooldownSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  async function sendCode() {
    if (password !== confirmPassword) {
      setMessage("两次输入的密码不一致");
      return;
    }

    setSendingCode(true);
    setMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch("/api/auth/register/send-code", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, referralCode, partnerCode })
      });
      const data: SendCodeResponse = await response.json();
      if (!response.ok) throw new Error(data.message ?? "验证码发送失败");
      setCooldownSeconds(data.resendCooldownSeconds ?? 60);
      setVerificationCode(data.devVerificationCode ?? "");
      setSuccessMessage(data.devVerificationCode ? `验证码已发送；当前开发验证码：${data.devVerificationCode}` : `验证码已发送至 ${email}，请在邮箱中查看。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "验证码发送失败");
    } finally {
      setSendingCode(false);
    }
  }

  async function submitVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setMessage("两次输入的密码不一致");
      return;
    }

    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, verificationCode })
      });
      const data: AuthResponse = await response.json();
      if (!response.ok) throw new Error(data.message ?? "注册失败");
      router.push(next);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "注册失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page shell">
      <section className="auth-card panel">
        <p className="mini-badge">创建账号</p>
        <h1>注册形象报告生成台</h1>
        {referralCode ? <p className="inline-message success">已识别好友邀请。你必须是首次注册用户，注册成功后才会计入邀请人的奖励进度；每 {REFERRAL_REGISTRATIONS_PER_REWARD} 位新好友注册可奖励 1 次生成。</p> : null}
        {partnerCode ? <p className="inline-message success">已识别主播推广来源。完成注册并支付套餐后，订单将自动计入该主播合作数据。</p> : null}

        <form className="auth-form" onSubmit={submitVerification}>
          <label className="form-row">
            <span>邮箱</span>
            <input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
          </label>
          <label className="form-row">
            <span>密码</span>
            <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 8 位" required />
          </label>
          <label className="form-row">
            <span>确认密码</span>
            <input className="input" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入密码" required />
          </label>
          <label className="form-row">
            <span>邮箱验证码</span>
            <input className="input" inputMode="numeric" pattern="\d{6}" maxLength={6} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="输入邮箱中的 6 位验证码" required />
          </label>
          {message ? <p className="inline-message error">{message}</p> : null}
          {successMessage ? <p className="inline-message success">{successMessage}</p> : null}
          <button className="btn btn-secondary" type="button" disabled={sendingCode || cooldownSeconds > 0} onClick={sendCode}>
            {sendingCode ? "发送中..." : cooldownSeconds > 0 ? `${cooldownSeconds} 秒后可重新发送` : "发送验证码"}
          </button>
          <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? "验证中..." : "验证并完成注册"}</button>
        </form>

        <p className="auth-switch">已有账号？<Link href={`/login?next=${encodeURIComponent(next)}${partnerCode ? `&partner=${encodeURIComponent(partnerCode)}` : ""}`}>去登录</Link></p>
      </section>
    </main>
  );
}
