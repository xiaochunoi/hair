"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { REFERRAL_REGISTRATIONS_PER_REWARD, SINGLE_GENERATION_PACKAGE_AMOUNT_FEN, SINGLE_GENERATION_PACKAGE_GENERATION_COUNT, SINGLE_GENERATION_PACKAGE_IMAGE_COUNT } from "@/lib/billing/packages";
import QuickRechargeButton from "./QuickRechargeButton";

type User = {
  id: string;
  email: string;
  unlimitedGenerations?: boolean;
  isSuperAdmin?: boolean;
  isPartner?: boolean;
  referralCode?: string | null;
  availableGenerations?: number;
  invitedCount?: number;
  referralRegistrationsPerReward?: number;
  referralsUntilNextReward?: number;
  referralRewardsEarned?: number;
  currentReferralRewardTarget?: number;
};

export default function RechargePage() {
  return <Suspense fallback={<main className="recharge-page shell" />}><RechargePageContent /></Suspense>;
}

function RechargePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const partnerCode = searchParams.get("partner")?.trim().toUpperCase() || "";
  const [user, setUser] = useState<User | null>(null);
  const [origin, setOrigin] = useState("");
  const [copyMessage, setCopyMessage] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    void loadUser();
  }, []);

  const referralRegistrationsPerReward = user?.referralRegistrationsPerReward ?? REFERRAL_REGISTRATIONS_PER_REWARD;
  const referralsUntilNextReward = user?.referralsUntilNextReward ?? referralRegistrationsPerReward;
  const referralRewardTarget = user?.currentReferralRewardTarget ?? referralRegistrationsPerReward;
  const referralProgress = Math.max(0, (user?.invitedCount ?? 0) - (user?.referralRewardsEarned ?? 0) * referralRegistrationsPerReward);
  const referralLink = user?.referralCode && origin
    ? `${origin}/register?ref=${encodeURIComponent(user.referralCode)}`
    : "";

  async function loadUser() {
    const response = await fetch("/api/auth/me");
    const data: { user: User | null } = await response.json();
    if (!data.user) {
      router.push(`/login?next=${encodeURIComponent(`/recharge${partnerCode ? `?partner=${encodeURIComponent(partnerCode)}` : ""}`)}`);
      return;
    }
    setUser(data.user);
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

  return (
    <main className="recharge-page shell">
      {user ? (
        <section className="recharge-hero panel">
          <p className="account-line">
            <Link className="account-avatar" href="/m" aria-label="返回主页">👤</Link>
            <span className="account-credit">⭐ 当前可生成：<strong>{user.unlimitedGenerations ? "无限" : user.availableGenerations ?? 0}</strong> 次</span>
            {user.isSuperAdmin ? <Link href="/admin">进入管理后台</Link> : null}
            {user.isPartner ? <Link href="/partner">我的合作中心</Link> : null}
          </p>
          <div className="recharge-purchase">
            <div>
              <p className="mini-badge">生成套餐</p>
              <h1>补充 {SINGLE_GENERATION_PACKAGE_GENERATION_COUNT} 次完整形象报告</h1>
              <p>¥{(SINGLE_GENERATION_PACKAGE_AMOUNT_FEN / 100).toFixed(1)}，可生成 {SINGLE_GENERATION_PACKAGE_GENERATION_COUNT} 次，每次包含 5 张高清分析报告图片，共 {SINGLE_GENERATION_PACKAGE_IMAGE_COUNT} 张。</p>
            </div>
            <QuickRechargeButton className="btn btn-primary">立即充值</QuickRechargeButton>
          </div>
        </section>
      ) : null}

      {user ? (
        <section className="referral-panel panel">
          <div className="referral-content">
            <div className="referral-main">
              <p className="mini-badge"><span aria-hidden="true">🎁</span> 邀请好友</p>
              <h2>每邀请 <strong>{referralRegistrationsPerReward}</strong> 位新好友注册<br />自己 <em>免费生成一次</em></h2>
              <p>好友必须首次通过你的链接完成注册才会计入进度；<br />已注册过或已被他人邀请过的账号不会重复计入。<br />每满 {referralRegistrationsPerReward} 位新好友，你将获得 1 次免费生成奖励（5 张图片）。</p>
            </div>
            <div className="referral-steps" aria-label="邀请奖励流程">
              <div className="referral-step">
                <span className="referral-step-icon" aria-hidden="true">🔗</span>
                <div><strong>1. 分享链接</strong><span>复制你的专属链接<br />分享给好友</span></div>
              </div>
              <span className="referral-step-arrow" aria-hidden="true">›</span>
              <div className="referral-step">
                <span className="referral-step-icon" aria-hidden="true">👥</span>
                <div><strong>2. 好友注册</strong><span>好友通过你的链接<br />完成注册</span></div>
              </div>
              <span className="referral-step-arrow" aria-hidden="true">›</span>
              <div className="referral-step">
                <span className="referral-step-icon" aria-hidden="true">🎁</span>
                <div><strong>3. 获得奖励</strong><span>每满 {referralRegistrationsPerReward} 位新好友<br />获得 1 次免费生成（5 张图片）</span></div>
              </div>
            </div>
            <Link className="btn referral-generate-link" href="/upload"><span aria-hidden="true">▣</span> 去生成报告 <span aria-hidden="true">→</span></Link>
          </div>
          <aside className="referral-sidebar">
            <div className="referral-copy">
              <h3>我的邀请链接</h3>
              <label className="referral-link-field">
                <span aria-hidden="true">🔗</span>
                <input className="input" value={referralLink || "正在生成邀请链接..."} readOnly onFocus={(event) => event.currentTarget.select()} />
              </label>
              <button className="btn" type="button" disabled={!referralLink} onClick={() => void copyReferralLink()}><span aria-hidden="true">▣</span> 复制分享链接</button>
              {copyMessage ? <span className={copyMessage.includes("失败") ? "error" : "success"}>{copyMessage}</span> : null}
            </div>
            <div className="referral-stats" aria-label="邀请奖励统计">
              <p><span aria-hidden="true">👥</span><span>已邀请人数</span><strong>{user.invitedCount ?? 0}</strong></p>
              <p><span aria-hidden="true">🎯</span><span>本轮邀请进度</span><strong>{referralProgress} / {referralRegistrationsPerReward}</strong></p>
              <p><span aria-hidden="true">🎁</span><span>下次奖励节点</span><strong>累计 {referralRewardTarget} 人</strong></p>
              <p><span aria-hidden="true">◔</span><span>距下次奖励</span><strong>{referralsUntilNextReward} 人</strong></p>
              <p><span aria-hidden="true">★</span><span>已获免费次数</span><strong>{user.referralRewardsEarned ?? 0}</strong></p>
              <p><span aria-hidden="true">◔</span><span>可用次数</span><strong>{user.unlimitedGenerations ? "无限" : user.availableGenerations ?? 0}</strong></p>
            </div>
          </aside>
        </section>
      ) : null}
    </main>
  );
}
