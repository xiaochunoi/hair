"use client";

import { safeInternalPath } from "@/lib/navigation";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";

type AuthResponse = { user?: { id: string; email: string } | null; message?: string };
type SendCodeResponse = { ok?: boolean; expiresAt?: string; resendCooldownSeconds?: number; devVerificationCode?: string; message?: string };
type ResetResponse = { ok?: boolean; message?: string };
type LoginMode = "login" | "forgotEmail" | "resetPassword";

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="auth-page shell"><section className="auth-card panel">正在加载登录页...</section></main>}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeInternalPath(searchParams.get("next"));
  const partnerCode = (() => {
    const queryIndex = next.indexOf("?");
    return queryIndex >= 0 ? new URLSearchParams(next.slice(queryIndex + 1)).get("partner")?.trim().toUpperCase() || "" : "";
  })();
  const [mode, setMode] = useState<LoginMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [message, setMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => setCooldownSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data: AuthResponse = await response.json();
      if (!response.ok) throw new Error(data.message ?? "登录失败");
      router.push(next);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  async function sendResetCode(isResend = false) {
    const targetEmail = resetEmail || email;
    if (isResend) setResending(true);
    else setLoading(true);
    setMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch("/api/auth/forgot-password/send-code", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: targetEmail })
      });
      const data: SendCodeResponse & { code?: string; details?: { retryAfterSeconds?: number } } = await response.json();
      if (!response.ok) {
        if (data.code === "PASSWORD_RESET_CODE_RECENTLY_SENT") {
          setResetEmail(targetEmail);
          setMode("resetPassword");
          setCooldownSeconds(data.details?.retryAfterSeconds ?? data.resendCooldownSeconds ?? 60);
          setSuccessMessage("验证码已发送过，请查看邮箱；如果没收到，可以等倒计时结束后重新发送。");
          return;
        }
        throw new Error(data.message ?? "验证码发送失败");
      }
      setResetEmail(targetEmail);
      setMode("resetPassword");
      setCooldownSeconds(data.resendCooldownSeconds ?? 60);
      setVerificationCode(data.devVerificationCode ?? "");
      setSuccessMessage(data.devVerificationCode ? `验证码已发送；当前开发验证码：${data.devVerificationCode}` : "如果该邮箱已注册，验证码已发送，请在邮箱中查看。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "验证码发送失败");
    } finally {
      setLoading(false);
      setResending(false);
    }
  }

  async function submitForgotEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendResetCode(false);
  }

  async function submitResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setMessage("两次输入的密码不一致");
      return;
    }

    setLoading(true);
    setMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch("/api/auth/forgot-password/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: resetEmail, verificationCode, password: newPassword })
      });
      const data: ResetResponse = await response.json();
      if (!response.ok) throw new Error(data.message ?? "重置密码失败");
      setMode("login");
      setEmail(resetEmail);
      setPassword("");
      setVerificationCode("");
      setNewPassword("");
      setConfirmPassword("");
      setCooldownSeconds(0);
      setSuccessMessage("密码已重置，请使用新密码登录。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "重置密码失败");
    } finally {
      setLoading(false);
    }
  }

  function openForgotPassword() {
    setMode("forgotEmail");
    setResetEmail(email);
    setPassword("");
    setVerificationCode("");
    setNewPassword("");
    setConfirmPassword("");
    setMessage("");
    setSuccessMessage("");
  }

  function backToLogin() {
    setMode("login");
    setMessage("");
    setSuccessMessage("");
    setCooldownSeconds(0);
  }

  return (
    <main className="auth-page shell">
      <section className="auth-card panel">
        <p className="mini-badge">{mode === "login" ? "账号登录" : "找回密码"}</p>
        <h1>{mode === "login" ? "登录形象报告生成台" : "重置登录密码"}</h1>

        {mode === "login" ? (
          <form className="auth-form" onSubmit={submit}>
            <label className="form-row">
              <span>邮箱</span>
              <input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
            </label>
            <label className="form-row">
              <span>密码</span>
              <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 8 位" required />
            </label>
            {message ? <p className="inline-message error">{message}</p> : null}
            {successMessage ? <p className="inline-message success">{successMessage}</p> : null}
            <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? "登录中..." : "登录"}</button>
            <button className="btn btn-secondary" type="button" onClick={openForgotPassword}>忘记密码？</button>
          </form>
        ) : null}

        {mode === "forgotEmail" ? (
          <form className="auth-form" onSubmit={submitForgotEmail}>
            <label className="form-row">
              <span>邮箱</span>
              <input className="input" type="email" value={resetEmail} onChange={(event) => setResetEmail(event.target.value)} placeholder="you@example.com" required />
            </label>
            {message ? <p className="inline-message error">{message}</p> : null}
            {successMessage ? <p className="inline-message success">{successMessage}</p> : null}
            <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? "发送中..." : "发送验证码"}</button>
            <button className="btn btn-secondary" type="button" onClick={backToLogin}>返回登录</button>
          </form>
        ) : null}

        {mode === "resetPassword" ? (
          <form className="auth-form" onSubmit={submitResetPassword}>
            <p className="inline-message success">验证码已发送至 {resetEmail}，请输入邮箱中的 6 位验证码并设置新密码。</p>
            <label className="form-row">
              <span>邮箱</span>
              <input className="input" type="email" value={resetEmail} readOnly />
            </label>
            <label className="form-row">
              <span>邮箱验证码</span>
              <input className="input" inputMode="numeric" pattern="\d{6}" maxLength={6} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="输入 6 位验证码" required />
            </label>
            <label className="form-row">
              <span>新密码</span>
              <input className="input" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="至少 8 位" required />
            </label>
            <label className="form-row">
              <span>确认新密码</span>
              <input className="input" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入新密码" required />
            </label>
            {message ? <p className="inline-message error">{message}</p> : null}
            {successMessage ? <p className="inline-message success">{successMessage}</p> : null}
            <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? "重置中..." : "重置密码"}</button>
            <button className="btn btn-secondary" type="button" disabled={resending || cooldownSeconds > 0} onClick={() => sendResetCode(true)}>
              {resending ? "发送中..." : cooldownSeconds > 0 ? `${cooldownSeconds} 秒后可重新发送` : "重新发送验证码"}
            </button>
            <button className="btn btn-secondary" type="button" onClick={backToLogin}>返回登录</button>
          </form>
        ) : null}

        {mode === "login" ? <p className="auth-switch">还没有账号？<Link href={`/register?next=${encodeURIComponent(next)}${partnerCode ? `&partner=${encodeURIComponent(partnerCode)}` : ""}`}>立即注册</Link></p> : null}
      </section>
    </main>
  );
}
