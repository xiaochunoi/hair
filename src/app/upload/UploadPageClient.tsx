"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { REFERRAL_REGISTRATIONS_PER_REWARD, SINGLE_GENERATION_PACKAGE_AMOUNT_FEN, SINGLE_GENERATION_PACKAGE_GENERATION_COUNT, SINGLE_GENERATION_PACKAGE_IMAGE_COUNT } from "@/lib/billing/packages";
import { useUploadGenerationController } from "./useUploadGenerationController";
import StylingGenderSelector from "./StylingGenderSelector";
import QuickRechargeButton from "@/app/recharge/QuickRechargeButton";
import { formatDateTime, getDisplayTaskName, getMemoryJobStatus, getTaskExpiryLabel, getUserFacingTaskError, getVisualTaskStatus } from "./uploadShared";

type UploadPageClientProps = {
  homeHref?: string;
  returnPath?: string;
};

export default function UploadPageClient({ homeHref = "/", returnPath = "/upload" }: UploadPageClientProps = {}) {
  const {
    activeJob,
    activeReportIndex,
    activeTaskExpiryLabel,
    completed,
    downloadGeneratedReport,
    downloadGeneratedReports,
    generatedTasks,
    handleMainGenerateAction,
    handleRechargeSuccess,
    handleRetryTask,
    isClientDriving,
    isGeneratingJob,
    isJobLocked,
    loadMemoryJobs,
    loginHref,
    mainButtonDisabled,
    mainButtonText,
    photoRequirementMessage,
    memoryError,
    memoryJobs,
    memoryLoading,
    message,
    now,
    order,
    percent,
    progressTitle,
    rechargeAttempt,
    rechargeRequired,
    reportTemplates,
    retryingTaskId,
    setActiveReportIndex,
    showRechargeLink,
    slotPreviews,
    stylingGender,
    updateStylingGender,
    sortedTasks,
    taskProgressList,
    total,
    canRetryTask,
    updatePhotoSlot,
    uploadLockedMessage,
    user,
    logout
  } = useUploadGenerationController({ homeHref, returnPath });
  const pathname = usePathname();
  const router = useRouter();
  const visibleMemoryJobs = memoryJobs
    .map((memoryJob) => ({
      ...memoryJob,
      tasks: memoryJob.tasks.filter((task) => (task.outputUrl && !task.outputExpired) || task.status === "failed")
    }))
    .filter((memoryJob) => memoryJob.tasks.length > 0);

  useEffect(() => {
    if ((pathname === "/" || pathname === "/upload") && window.matchMedia("(max-width: 760px)").matches) {
      router.replace("/m");
    }
  }, [pathname, router]);

  return (
    <main className="upload-page">
      <header className="topbar">
        <Link className="upload-brand" href={homeHref}>
          <div className="logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" role="img">
              <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
              <path d="M9 10h.01M15 10h.01M9 15c.8.67 1.8 1 3 1s2.2-.33 3-1" />
            </svg>
          </div>
          <div>
            <h1>形象报告生成台</h1>
            <p>上传2张照片 · 生成5张9:16高清分析报告</p>
          </div>
        </Link>
        {user ? (
          <div className="account-actions" aria-label="账户操作">
            <span className="account-email" title={user.email}>
              <i />{user.email}{user.unlimitedGenerations ? " · 超级管理员 · 无限生成" : ` · 可生成 ${user.availableGenerations ?? 0} 次`}
            </span>
            {user.isSuperAdmin ? <Link className="account-action primary" href="/admin">管理后台</Link> : null}
            {user.isPartner ? <Link className="account-action primary" href="/partner">合作中心</Link> : null}
            <Link className="account-action primary" href="/recharge">我的</Link>
            <button className="account-action" type="button" onClick={logout}>退出</button>
          </div>
        ) : (
          <Link className="login-btn" href={loginHref}>登录</Link>
        )}
      </header>

      <section className="layout-top">
        <section className="panel upload-panel">
          <StylingGenderSelector value={stylingGender} disabled={isJobLocked} onChange={updateStylingGender} />
          <div className="section-head">
            <div>
              <span className="mini-badge">9:16 竖版 · 5张报告</span>
              <h2>上传照片，开始生成<br />你的形象升级报告</h2>
              <p>请上传大头照和全身照，两张照片缺一不可。系统会根据照片完成脸型五官、发型、眼镜、妆容和整体穿搭分析。</p>
            </div>
            <span className="step-badge">步骤 1</span>
          </div>

          <div className="upload-grid upload-grid-two-slots">
            {slotPreviews.map((slot) => (
              <label className={`upload-card${slot.file ? " done" : ""}${isJobLocked ? " locked" : ""}`} key={slot.key}>
                <div className="thumb">
                  {slot.url ? <img src={slot.url} alt={`${slot.title}预览`} /> : "+"}
                </div>
                <div className="upload-info">
                  <h4>{slot.title}</h4>
                  <p>{slot.description}</p>
                  <div className="upload-meta"><i className="status-dot" /><span>{isJobLocked ? "生成中不可更换" : slot.file ? "已上传" : "点击上传"}</span></div>
                </div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={isJobLocked}
                  onChange={(event) => {
                    updatePhotoSlot(slot.key, event.target.files);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
            )).flatMap((slot, index) => index === 0 ? [
              slot,
              <aside className="photo-tips-card" key="photo-tips" aria-label="拍照小贴士与效果示例">
                <span className="photo-tips-icon" aria-hidden="true">💡</span>
                <strong>拍照小贴士</strong>
                <span>光线充足</span>
                <span>正面拍摄 · 无滤镜</span>
                <Link className="photo-tips-example-link" href="/examples">查看完整效果示例 <span aria-hidden="true">→</span></Link>
              </aside>
            ] : [slot])}
          </div>

          <div className="upload-note">
            建议使用正脸清晰照片，避免多人合照、强滤镜、过度美颜和遮挡五官。照片越真实，生成建议越准确。
          </div>
        </section>

        <aside className="price-card">
          <div>
            <small>套餐权益</small>
            <div className="price"><b>¥{(SINGLE_GENERATION_PACKAGE_AMOUNT_FEN / 100).toFixed(1)}</b><span>/ {SINGLE_GENERATION_PACKAGE_GENERATION_COUNT} 次生成 / 共 {SINGLE_GENERATION_PACKAGE_IMAGE_COUNT} 张图片</span></div>
          </div>

          <ul className="pain-list">
            <li><i>✓</i><span>{(SINGLE_GENERATION_PACKAGE_AMOUNT_FEN / 100).toFixed(1)} 元可生成 {SINGLE_GENERATION_PACKAGE_GENERATION_COUNT} 次完整形象报告，每次包含 5 张高清图片，共 {SINGLE_GENERATION_PACKAGE_IMAGE_COUNT} 张。</span></li>
            <li><i>✓</i><span>分享邀请链接，每 {REFERRAL_REGISTRATIONS_PER_REWARD} 位新好友首次注册后可免费获得 1 次生成。</span></li>
            <li><i>✓</i><span>购买后直接回到生成台，按完整 5 张报告出图。</span></li>
          </ul>

          <div className="value-strip">
            <span>2照分析</span>
            <span>5图报告</span>
            <span>高清下载</span>
          </div>

          <QuickRechargeButton className="btn btn-primary package-link">充值</QuickRechargeButton>
          <div className="price-tip">适合：想换发型、换眼镜、提升穿搭、做头像/相亲/面试形象升级的人。</div>
        </aside>
      </section>

      <section className="panel main-panel">
        <div className="generate-head">
          <div>
            <h3>生成流程</h3>
            <p>先充值，然后上传完成后点击开始生成。系统会连续生成 5 张报告图</p>
            {order ? <p className="job-meta">订单号：{order.order.orderNo} · 订单状态：{order.order.status}</p> : null}
          </div>

          <div className="progress-area">
            <div className="progress-top">
              <strong>{progressTitle}</strong>
              <span>{percent}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${percent}%` }} />
            </div>
            {activeJob ? <small>{completed}/{total} · Job {activeJob.id} · {activeJob.status}{isClientDriving ? " · 本站内持续生成中" : ""}</small> : null}
          </div>

          <button className="btn btn-primary" type="button" disabled={mainButtonDisabled} onClick={() => void handleMainGenerateAction()} title={isJobLocked ? uploadLockedMessage : undefined}>{mainButtonText}</button>
          {rechargeRequired ? (
            <QuickRechargeButton key={rechargeAttempt} autoStart onPaymentSuccess={handleRechargeSuccess} className="payment-trigger-hidden">立即充值</QuickRechargeButton>
          ) : null}
        </div>

        {photoRequirementMessage ? <p className="inline-message error" role="status">{photoRequirementMessage}</p> : null}
        {message ? (
          <p className={`inline-message ${message.includes("失败") || message.includes("停止") || message.includes("无效") || message.includes("不足") ? "error" : "success"}`}>
            {message}
            {showRechargeLink ? <Link href="/recharge">去选择套餐</Link> : null}
          </p>
        ) : null}

        <div className="report-grid">
          {reportTemplates.map((report, index) => (
            <button
              className={`report-card${activeReportIndex === index ? " active" : ""}`}
              key={report.title}
              type="button"
              onClick={() => setActiveReportIndex(index)}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              <h4>{report.title}</h4>
              <p>{report.description}</p>
            </button>
          ))}
        </div>

        <div className="task-list">
          {reportTemplates.map((report, index) => {
            const task = sortedTasks[index];
            const status = getVisualTaskStatus(task, isGeneratingJob);
            const progress = taskProgressList[index];
            const isActive = activeReportIndex === index;

            return (
              <article className={`task-card${isActive ? " active" : ""}`} key={report.taskTitle}>
                <button className="task-num" type="button" onClick={() => setActiveReportIndex(index)}>{String(index + 1).padStart(2, "0")}</button>
                <div className="task-main">
                  <h4>{task ? getDisplayTaskName(task) : report.taskTitle}</h4>
                  {task?.stage && task.status !== "failed" ? <p>{`阶段：${task.stage}`}</p> : null}
                  {!task && report.detail ? <p>{report.detail}</p> : null}
                  {task?.status === "retrying" || task?.status === "failed" ? <p className="task-error">{getUserFacingTaskError(task)}</p> : null}
                {task?.outputExpired ? <p className="task-error">图片已超过 24 小时保留时间，无法预览或下载。</p> : null}
                  {task?.outputUrl ? <button className="task-link" type="button" onClick={() => downloadGeneratedReport(task)}>下载</button> : null}
                  {task && canRetryTask(task) ? (
                    <button
                      className="retry-link"
                      type="button"
                      disabled={isClientDriving || retryingTaskId === task.id}
                      onClick={() => handleRetryTask(task)}
                    >
                      {retryingTaskId === task.id ? "提交中..." : "重试"}
                    </button>
                  ) : null}
                </div>
                <div
                  className={`task-progress ${status.className}${progress.showProgress ? "" : " no-progress"}`}
                  role={progress.showProgress ? "progressbar" : undefined}
                  aria-label={progress.showProgress ? `${task ? getDisplayTaskName(task) : report.taskTitle}生成进度` : undefined}
                  aria-valuemin={progress.showProgress ? 0 : undefined}
                  aria-valuemax={progress.showProgress ? 100 : undefined}
                  aria-valuenow={progress.showProgress ? progress.percent : undefined}
                >
                  <div className="task-progress-top">
                    <span>{progress.label}</span>
                    {progress.showProgress ? <b>{progress.percent}%</b> : null}
                    {task?.assetExpiresAt ? <em>{getTaskExpiryLabel(task, now)}</em> : null}
                  </div>
                  {progress.showProgress ? <div className="task-progress-track"><i style={{ width: `${progress.percent}%` }} /></div> : null}
                </div>
                {task?.status === "failed" ? (
                  <span className={`status ${status.className}`}>{status.label}</span>
                ) : (
                  <span className={`status ${status.className}`}>{status.label}</span>
                )}
              </article>
            );
          })}
        </div>

        <div className={`download-row${generatedTasks.length > 0 || activeJob ? " show" : ""}`}>
          <button className="btn btn-primary" type="button" disabled={generatedTasks.length === 0} onClick={downloadGeneratedReports}>下载全部报告</button>
        </div>

        {activeJob ? (
          <div className="retention-notice">
            <strong>云端记忆提示</strong>
            <span>生成图片存储在云端 COS，仅保留 24 小时。倒计时结束后将自动删除，请及时下载保存。</span>
            {activeTaskExpiryLabel ? <b>{activeTaskExpiryLabel}</b> : null}
          </div>
        ) : null}

        {generatedTasks.length > 0 ? (
          <section className="output-gallery" aria-label="已生成报告图">
            {generatedTasks.map((task) => {
              if (!task.outputUrl) return null;
              const taskIndex = sortedTasks.findIndex((item) => item.id === task.id);
              const isActive = taskIndex === activeReportIndex;

              return (
                <button
                  className={`output-card${isActive ? " active" : ""}`}
                  key={task.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    if (taskIndex >= 0) setActiveReportIndex(taskIndex);
                  }}
                >
                  <img src={task.outputUrl} alt={`生成报告图 ${task.imageNo}`} />
                  <span>{String(task.imageNo).padStart(2, "0")}</span>
                  <strong>{getDisplayTaskName(task)}</strong>
                  {task.assetExpiresAt ? <small>{getTaskExpiryLabel(task, now)}</small> : null}
                </button>
              );
            })}
          </section>
        ) : activeJob ? (
          <div className="output-empty">生成完成后的图片会显示在这里。</div>
        ) : null}
      </section>

      <section className="panel memory-library" aria-label="记忆库">
        <div className="memory-head">
          <div>
            <span className="mini-badge">记忆库</span>
            <h3>生成记录记忆库</h3>
            <p>这里保存当前账号 24 小时内可预览和下载的生成图片；如果部分图片失败，可点击失败图片的“重试”继续生成。</p>
          </div>
          {user ? <button className="btn btn-ghost" type="button" disabled={memoryLoading} onClick={() => void loadMemoryJobs()}>{memoryLoading ? "刷新中..." : "刷新记忆库"}</button> : null}
        </div>

        <div className="retention-notice memory-retention">
          <strong>保存规则</strong>
          <span>生成图片会进入 COS 云端存储并保留 24 小时。过期后会自动从记忆库和云端存储中清理，请及时下载保存。</span>
        </div>

        {!user ? (
          <div className="memory-empty">登录后可查看自己的生成记录和未过期报告图。</div>
        ) : memoryError ? (
          <div className="memory-empty error">{memoryError}</div>
        ) : memoryLoading && visibleMemoryJobs.length === 0 ? (
          <div className="memory-empty">正在读取记忆库...</div>
        ) : visibleMemoryJobs.length === 0 ? (
          <div className="memory-empty">生成完成的报告会出现在这里，图片仅保留 24 小时，请及时下载。</div>
        ) : (
          <div className="memory-job-list">
            {visibleMemoryJobs.map((memoryJob) => {
              const memoryTasks = [...memoryJob.tasks].sort((a, b) => a.imageNo - b.imageNo);
              const availableCount = memoryTasks.filter((task) => task.outputUrl && !task.outputExpired).length;
              const memoryStatus = getMemoryJobStatus(memoryJob);

              return (
                <article className="memory-job" key={memoryJob.id}>
                  <div className="memory-job-head">
                    <div>
                      <h4>生成记录 · {formatDateTime(memoryJob.completedAt ?? memoryJob.updatedAt ?? memoryJob.createdAt ?? "")}</h4>
                      <p>Job {memoryJob.id} · {availableCount}/{memoryTasks.length} 张图片仍可查看</p>
                    </div>
                    <span className={`status ${memoryStatus.className}`}>{memoryStatus.label}</span>
                  </div>

                  <div className="memory-grid">
                    {memoryTasks.map((task) => {
                      const expiryLabel = getTaskExpiryLabel(task, now);
                      const expired = task.outputExpired || !task.outputUrl;

                      return (
                        <article className={`memory-card${expired ? " expired" : ""}`} key={task.id}>
                          {task.outputUrl ? (
                            <img src={task.outputUrl} alt={`记忆库报告图 ${task.imageNo}`} />
                          ) : (
                            <div className="memory-placeholder">{task.status === "failed" ? "生成失败" : "已过期"}</div>
                          )}
                          <div className="memory-card-body">
                            <span>{String(task.imageNo).padStart(2, "0")}</span>
                            <strong>{getDisplayTaskName(task)}</strong>
                            <small>{task.status === "failed" ? getUserFacingTaskError(task) : expiryLabel || "生成图片仅保留 24 小时"}</small>
                            {task.outputUrl ? (
                              <button className="task-link" type="button" onClick={() => downloadGeneratedReport(task)}>下载</button>
                            ) : task.outputExpired ? (
                              <em>无法预览或下载</em>
                            ) : null}
                            {canRetryTask(task) ? (
                              <button className="retry-link" type="button" disabled={isClientDriving || retryingTaskId === task.id} onClick={() => handleRetryTask(task)}>
                                {retryingTaskId === task.id ? "提交中..." : "重试"}
                              </button>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
