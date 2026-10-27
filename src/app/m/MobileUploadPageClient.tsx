"use client";

import Link from "next/link";
import QuickRechargeButton from "@/app/recharge/QuickRechargeButton";
import { REFERRAL_REGISTRATIONS_PER_REWARD } from "@/lib/billing/packages";
import { useUploadGenerationController } from "@/app/upload/useUploadGenerationController";
import StylingGenderSelector from "@/app/upload/StylingGenderSelector";
import { formatDateTime, getDisplayTaskName, getMemoryJobStatus, getTaskExpiryLabel, getUserFacingTaskError, getVisualTaskStatus } from "@/app/upload/uploadShared";
import styles from "./MobileUploadPage.module.css";

function statusClass(className: string) {
  if (className === "done") return styles.done;
  if (className === "fail") return styles.fail;
  if (className === "running") return styles.running;
  return styles.pending;
}

function isErrorMessage(message: string) {
  return message.includes("失败") || message.includes("停止") || message.includes("无效") || message.includes("不足");
}

export default function MobileUploadPageClient() {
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
  } = useUploadGenerationController({ homeHref: "/m", returnPath: "/m" });
  const visibleMemoryJobs = memoryJobs
    .map((memoryJob) => ({
      ...memoryJob,
      tasks: memoryJob.tasks.filter((task) => (task.outputUrl && !task.outputExpired) || task.status === "failed")
    }))
    .filter((memoryJob) => memoryJob.tasks.length > 0);

  return (
    <main className={styles.page}>
      <header className={styles.topbar}>
        {user ? (
          <div className={styles.account}>
            <span title={user.email}>可用次数：{user.unlimitedGenerations ? "无限" : user.availableGenerations ?? 0}次</span>
            <a href="#generation-notice">说明必看</a>
            {user.isSuperAdmin ? <Link href="/admin">管理</Link> : null}
            {user.isPartner ? <Link href="/partner">合作中心</Link> : null}
            <Link href="/recharge">我的</Link>
            <button type="button" onClick={logout}>退出</button>
          </div>
        ) : (
          <Link className={styles.loginButton} href={loginHref}>登录</Link>
        )}
      </header>

      <StylingGenderSelector value={stylingGender} disabled={isJobLocked} onChange={updateStylingGender} />

      <section className={styles.heroCard}>
        <span className={styles.badge}>9:16 竖版 · 5张报告</span>
        <h1>上传照片，生成<br />形象升级报告</h1>
        <p>上传大头照和全身照，两张照片缺一不可。系统会分析脸型五官、发型、眼镜、妆容和穿搭建议。</p>
        <div className={styles.heroActions}>
          <Link className={styles.exampleLink} href="/examples">查看完整效果示例 <span aria-hidden="true">→</span></Link>
        </div>
        <div className={styles.heroStats}>
          <span>邀请 {REFERRAL_REGISTRATIONS_PER_REWARD} 位新好友首次注册，即可免费生成一次</span>
        </div>
      </section>

      <section className={`${styles.card} ${styles.noticeCard}`} id="generation-notice" aria-label="生成说明必看">
        <div className={styles.sectionHead}>
          <div>
            <span>说明必看</span>
            <h2>下单生成前请先阅读</h2>
          </div>
        </div>
        <div className={styles.noticeText}>
          <p>当前图片生成仍受技术能力、上传照片清晰度、角度、光线、遮挡、发型露出程度等因素影响，系统不能保证生成结果与本人百分百相似，也不能保证每一张图都完全符合你的预期。</p>
          <p>报告图片中的文字、符号、边缘细节、手部、配饰、眼镜、发丝、服装纹理等位置，可能出现变形、错字、缺字、模糊、比例不自然或局部崩坏，这是现阶段 AI 图片生成常见情况。</p>
          <p>生成结果主要用于发型、妆容、穿搭和形象方向参考，不等同于真人写真、证件照、医学建议或专业线下设计定稿。介意相似度、文字准确性、细节稳定性或对结果有强确定性要求的用户，建议暂不下单。</p>
          <p>如果单张图片失败，可在页面内使用重试功能继续生成。</p>
          <p>一旦开始生成，将按系统资源消耗预留权益；成功图片才会扣除，失败图片可重试或按规则退回。所有生成图片仅供参考，请以实际发型师沟通、个人审美和现实执行效果为准。</p>
        </div>
      </section>

      <section className={styles.card} aria-label="上传照片">
        <div className={styles.sectionHead}>
          <div>
            <span>步骤 1</span>
            <h2>上传照片</h2>
          </div>
          <small>{isJobLocked ? "生成中不可更换" : "JPG / PNG / WEBP"}</small>
        </div>

        <div className={styles.uploadList}>
          {slotPreviews.map((slot, index) => (
            <label className={`${styles.uploadCard} ${slot.file ? styles.uploadDone : ""} ${isJobLocked ? styles.locked : ""}`} key={slot.key}>
              <div className={styles.uploadThumb}>{slot.url ? <img src={slot.url} alt={`${slot.title}预览`} /> : <span>+</span>}</div>
              <div className={styles.uploadCopy}>
                <strong>{index + 1}. {slot.title}</strong>
                <p>{slot.description}</p>
                <em>{isJobLocked ? "生成中不可更换" : slot.file ? "已上传，可重新选择" : "点击上传"}</em>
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
          ))}
        </div>
      </section>

      <section className={styles.card} aria-label="生成进度">
        <div className={styles.sectionHead}>
          <div>
            <span>步骤 2</span>
            <h2>生成报告</h2>
          </div>
          <small>{activeJob ? `${completed}/${total}` : "等待开始"}</small>
        </div>

        <div className={styles.progressCard}>
          <div className={styles.progressTop}>
            <strong>{progressTitle}</strong>
            <b>{percent}%</b>
          </div>
          <div className={styles.progressTrack}><i style={{ width: `${percent}%` }} /></div>
          {activeJob ? <p>Job {activeJob.id} · {activeJob.status}{isClientDriving ? " · 本站内持续生成中" : ""}</p> : <p>上传照片后点击底部按钮开始生成。</p>}
        </div>

        <button className={styles.inlineGenerateButton} type="button" disabled={mainButtonDisabled} onClick={() => void handleMainGenerateAction()} title={isJobLocked ? uploadLockedMessage : undefined}>{mainButtonText}</button>
        {rechargeRequired ? (
          <QuickRechargeButton key={rechargeAttempt} autoStart onPaymentSuccess={handleRechargeSuccess} className="payment-trigger-hidden">立即充值</QuickRechargeButton>
        ) : null}

        {photoRequirementMessage ? <p className={`${styles.message} ${styles.messageError}`} role="status">{photoRequirementMessage}</p> : null}
        {message ? (
          <div className={`${styles.message} ${isErrorMessage(message) ? styles.messageError : styles.messageSuccess}`}>
            <span>{message}</span>
            {showRechargeLink ? <Link href="/recharge">去选择套餐</Link> : null}
          </div>
        ) : null}

        <div className={styles.reportChips} aria-label="报告类型">
          {reportTemplates.map((report, index) => (
            <button
              className={activeReportIndex === index ? styles.activeChip : ""}
              key={report.title}
              type="button"
              onClick={() => setActiveReportIndex(index)}
            >
              {String(index + 1).padStart(2, "0")} {report.title}
            </button>
          ))}
        </div>

        <div className={styles.taskList}>
          {reportTemplates.map((report, index) => {
            const task = sortedTasks[index];
            const status = getVisualTaskStatus(task, isGeneratingJob);
            const progress = taskProgressList[index];
            const isActive = activeReportIndex === index;

            return (
              <article className={`${styles.taskCard} ${isActive ? styles.activeTask : ""}`} key={report.taskTitle}>
                <button className={styles.taskTitle} type="button" onClick={() => setActiveReportIndex(index)}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{task ? getDisplayTaskName(task) : report.taskTitle}</strong>
                  <em className={`${styles.status} ${statusClass(status.className)}`}>{status.label}</em>
                </button>
                {task?.stage && task.status !== "failed" ? <p>阶段：{task.stage}</p> : null}
                {!task ? <p>{report.detail}</p> : null}
                {task?.status === "retrying" || task?.status === "failed" ? <p className={styles.taskError}>{getUserFacingTaskError(task)}</p> : null}
                {task?.outputExpired ? <p className={styles.taskError}>图片已超过 24 小时保留时间，无法预览或下载。</p> : null}
                <div className={styles.taskProgressTop}>
                  <span>{progress.label}</span>
                  {progress.showProgress ? <b>{progress.percent}%</b> : null}
                </div>
                {progress.showProgress ? <div className={styles.miniProgress}><i style={{ width: `${progress.percent}%` }} /></div> : null}
                <div className={styles.taskFoot}>
                  {task?.assetExpiresAt ? <small>{getTaskExpiryLabel(task, now)}</small> : <small>生成后可下载高清报告图</small>}
                  <span className={styles.taskActions}>
                    {task?.outputUrl ? <button type="button" onClick={() => downloadGeneratedReport(task)}>下载</button> : null}
                    {task && canRetryTask(task) ? (
                      <button type="button" disabled={isClientDriving || retryingTaskId === task.id} onClick={() => handleRetryTask(task)}>
                        {retryingTaskId === task.id ? "提交中" : "重试"}
                      </button>
                    ) : null}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className={styles.card} aria-label="生成结果">
        <div className={styles.sectionHead}>
          <div>
            <span>步骤 3</span>
            <h2>生成结果</h2>
          </div>
          <button className={styles.textButton} type="button" disabled={generatedTasks.length === 0} onClick={downloadGeneratedReports}>下载全部</button>
        </div>

        {activeJob ? (
          <div className={styles.notice}>
            <strong>云端记忆提示</strong>
            <span>生成图片仅保留 24 小时，请及时下载。</span>
            {activeTaskExpiryLabel ? <b>{activeTaskExpiryLabel}</b> : null}
          </div>
        ) : null}

        {generatedTasks.length > 0 ? (
          <div className={styles.outputGrid}>
            {generatedTasks.map((task) => {
              if (!task.outputUrl) return null;
              const taskIndex = sortedTasks.findIndex((item) => item.id === task.id);
              const isActive = taskIndex === activeReportIndex;

              return (
                <button
                  className={`${styles.outputCard} ${isActive ? styles.activeOutput : ""}`}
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
          </div>
        ) : (
          <div className={styles.empty}>生成完成后的图片会显示在这里。</div>
        )}
      </section>

      <section className={styles.card} aria-label="记忆库">
        <div className={styles.sectionHead}>
          <div>
            <span>记忆库</span>
            <h2>已生成报告</h2>
          </div>
          {user ? <button className={styles.textButton} type="button" disabled={memoryLoading} onClick={() => void loadMemoryJobs()}>{memoryLoading ? "刷新中" : "刷新"}</button> : null}
        </div>

        {!user ? (
          <div className={styles.empty}>登录后可查看 24 小时内可下载的生成图片。</div>
        ) : memoryError ? (
          <div className={`${styles.empty} ${styles.errorEmpty}`}>{memoryError}</div>
        ) : memoryLoading && visibleMemoryJobs.length === 0 ? (
          <div className={styles.empty}>正在读取记忆库...</div>
        ) : visibleMemoryJobs.length === 0 ? (
          <div className={styles.empty}>生成完成的报告会出现在这里，图片过期后会自动清理。</div>
        ) : (
          <div className={styles.memoryList}>
            {visibleMemoryJobs.map((memoryJob) => {
              const memoryTasks = [...memoryJob.tasks].sort((a, b) => a.imageNo - b.imageNo);
              const availableCount = memoryTasks.filter((task) => task.outputUrl && !task.outputExpired).length;
              const memoryStatus = getMemoryJobStatus(memoryJob);

              return (
                <article className={styles.memoryJob} key={memoryJob.id}>
                  <div className={styles.memoryHead}>
                    <div>
                      <strong>{formatDateTime(memoryJob.completedAt ?? memoryJob.updatedAt ?? memoryJob.createdAt ?? "")}</strong>
                      <span>Job {memoryJob.id} · {availableCount}/{memoryTasks.length} 张可查看</span>
                    </div>
                    <em>{memoryStatus.label}</em>
                  </div>

                  <div className={styles.memoryGrid}>
                    {memoryTasks.map((task) => {
                      const expiryLabel = getTaskExpiryLabel(task, now);
                      const expired = task.outputExpired || !task.outputUrl;

                      return (
                        <article className={`${styles.memoryCard} ${expired ? styles.expired : ""}`} key={task.id}>
                          {task.outputUrl ? <img src={task.outputUrl} alt={`记忆库报告图 ${task.imageNo}`} /> : <div>{task.status === "failed" ? "生成失败" : "已过期"}</div>}
                          <strong>{String(task.imageNo).padStart(2, "0")} · {getDisplayTaskName(task)}</strong>
                          <small>{task.status === "failed" ? getUserFacingTaskError(task) : expiryLabel || "生成图片仅保留 24 小时"}</small>
                          {task.outputUrl ? <button type="button" onClick={() => downloadGeneratedReport(task)}>下载</button> : task.outputExpired ? <em>无法下载</em> : null}
                          {canRetryTask(task) ? (
                            <button type="button" disabled={isClientDriving || retryingTaskId === task.id} onClick={() => handleRetryTask(task)}>
                              {retryingTaskId === task.id ? "提交中" : "重试"}
                            </button>
                          ) : null}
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
