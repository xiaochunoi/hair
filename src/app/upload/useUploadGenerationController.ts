"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useGeneration } from "@/app/generation/GenerationProvider";
import type { JobDetail, Task } from "@/app/generation/types";
import type { StylingGender } from "@/lib/domain/styling-gender";
import {
  buildInitialVisualProgress,
  getBackendTaskProgress,
  getDisplayTaskProgress,
  getGenerateButtonText,
  getJobDisplayPercent,
  getProgressTitle,
  getReportFileName,
  getTaskExpiryLabel,
  getVisualProgressKey,
  initialPhotoSlots,
  isRetryableTask,
  maxPhotos,
  reportTemplates,
  shallowEqualProgress,
  type JobHistoryResponse,
  type UploadSlotKey,
  type UploadSlotPreview,
  type User
} from "./uploadShared";

type UseUploadGenerationControllerOptions = {
  homeHref?: string;
  returnPath?: string;
};

const stylingGenderStorageKey = "styling-gender";

export function useUploadGenerationController({ homeHref = "/", returnPath = "/upload" }: UseUploadGenerationControllerOptions = {}) {
  const router = useRouter();
  const loginHref = `/login?next=${encodeURIComponent(returnPath)}`;
  const {
    order,
    message,
    showRechargeLink,
    loading,
    generationState,
    activeJob,
    isClientDriving,
    isGeneratingJob,
    isJobLocked,
    startGeneration,
    retryFailedTask,
    loadCurrentJob,
    stopForLogout,
    resetGenerationState,
    setMessage,
    setShowRechargeLink
  } = useGeneration();
  const [user, setUser] = useState<User | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [photoSlots, setPhotoSlots] = useState(initialPhotoSlots);
  const [selectedGender, setSelectedGender] = useState<StylingGender>("male");
  const stylingGender = isGeneratingJob && activeJob ? activeJob.stylingGender ?? "male" : selectedGender;
  const [activeReportIndex, setActiveReportIndex] = useState(0);
  const [visualTaskProgress, setVisualTaskProgress] = useState<Record<string, number>>({});
  const [memoryJobs, setMemoryJobs] = useState<JobDetail[]>([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState("");
  const [retryingTaskId, setRetryingTaskId] = useState<string | null>(null);
  const [rechargeRequired, setRechargeRequired] = useState(false);
  const [rechargeAttempt, setRechargeAttempt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const files = useMemo(() => photoSlots.map((slot) => slot.file).filter((file): file is File => Boolean(file)), [photoSlots]);
  const slotPreviews = useMemo<UploadSlotPreview[]>(
    () => photoSlots.map((slot) => ({ ...slot, url: slot.file ? URL.createObjectURL(slot.file) : null })),
    [photoSlots]
  );
  const sortedTasks = useMemo(() => [...(activeJob?.tasks ?? [])].sort((a, b) => a.imageNo - b.imageNo), [activeJob?.tasks]);
  const uploadLockedMessage = "报告任务正在云端处理，当前不能更换照片；您可以关闭页面，稍后回来查看结果。";
  const taskProgressList = reportTemplates.map((_, index) => getDisplayTaskProgress({
    task: sortedTasks[index],
    index,
    jobId: activeJob?.id,
    isGeneratingJob,
    visualTaskProgress
  }));
  const completed = activeJob?.completedTasks ?? sortedTasks.filter((task) => task.status === "success").length;
  const total = activeJob?.totalTasks ?? (sortedTasks.length || reportTemplates.length);
  const percent = activeJob ? getJobDisplayPercent(activeJob, taskProgressList) : 0;
  const photoRequirementMessage = !isJobLocked && files.length !== maxPhotos ? "必须上传两张照片：大头照和全身照各一张，上传完整后才能生成。" : "";
  const canStartNewGeneration = files.length === maxPhotos && !loading && !isClientDriving && authLoaded && !isJobLocked;
  const generatedTasks = sortedTasks.filter((task) => task.outputUrl && !task.outputExpired);
  const hasExpiringAssets = sortedTasks.some((task) => task.assetExpiresAt)
    || memoryJobs.some((memoryJob) => memoryJob.tasks.some((task) => task.assetExpiresAt));
  const activeTask = sortedTasks[activeReportIndex];
  const activeTaskExpiryLabel = getTaskExpiryLabel(activeTask, now);
  const progressTitle = getProgressTitle(activeJob, generationState);
  const mainButtonText = getGenerateButtonText({ activeJob, loading, generationState });
  const mainButtonDisabled = !canStartNewGeneration;

  async function handleMainGenerateAction() {
    if (!authLoaded || isJobLocked || isClientDriving) return;
    if (files.length !== maxPhotos) {
      setMessage("必须上传两张照片：大头照和全身照各一张。");
      return;
    }
    if (!user) {
      router.push(loginHref);
      return;
    }
    const result = await startGeneration(files, stylingGender);
    if (result === "recharge_required") {
      setRechargeAttempt((current) => current + 1);
      setRechargeRequired(true);
      setShowRechargeLink(false);
      setMessage("当前没有可用生成次数，请先完成充值；支付成功后将自动开始生成。");
    }
  }

  async function handleRechargeSuccess() {
    setShowRechargeLink(false);
    setMessage("充值成功，正在开始生成报告...");
    await loadCurrentUser();
    const result = await startGeneration(files, stylingGender);
    if (result === "recharge_required") {
      setRechargeAttempt((current) => current + 1);
      setRechargeRequired(true);
      return;
    }
    setRechargeRequired(false);
  }

  useEffect(() => {
    try {
      const savedGender = window.localStorage.getItem(stylingGenderStorageKey);
      if (savedGender === "female" || savedGender === "male") setSelectedGender(savedGender);
    } catch {
      // Keep the male default when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!hasExpiringAssets) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasExpiringAssets]);

  useEffect(() => {
    void loadCurrentUser();
  }, []);

  useEffect(() => {
    if (!user) return;

    let refreshing = false;
    const refreshFromServer = async () => {
      if (refreshing || document.visibilityState !== "visible") return;
      refreshing = true;
      try {
        await Promise.all([loadCurrentJob(), loadMemoryJobs({ silent: true })]);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "同步生成结果失败，请刷新重试。");
      } finally {
        refreshing = false;
      }
    };
    document.addEventListener("visibilitychange", refreshFromServer);
    return () => document.removeEventListener("visibilitychange", refreshFromServer);
  }, [user?.id]);

  useEffect(() => {
    return () => {
      slotPreviews.forEach((slot) => {
        if (slot.url) URL.revokeObjectURL(slot.url);
      });
    };
  }, [slotPreviews]);

  useEffect(() => {
    if (!activeJob) {
      setVisualTaskProgress({});
      return;
    }

    setVisualTaskProgress((current) => {
      const next = buildInitialVisualProgress(activeJob, current);
      return shallowEqualProgress(current, next) ? current : next;
    });
  }, [activeJob?.id, activeJob?.tasks]);

  useEffect(() => {
    if (!activeJob || !isGeneratingJob) return;

    const timer = window.setInterval(() => {
      setVisualTaskProgress((current) => {
        let changed = false;
        const next = { ...current };
        const tasks = [...activeJob.tasks].sort((a, b) => a.imageNo - b.imageNo);

        reportTemplates.forEach((_, index) => {
          const task = tasks[index];
          if (task?.status !== "processing") return;

          const key = getVisualProgressKey(activeJob.id, index, task);
          const backendPercent = getBackendTaskProgress(task).percent;
          const currentPercent = Math.max(current[key] ?? 1, backendPercent, 1);
          const step = currentPercent < 35 ? 2.4 : currentPercent < 70 ? 1.6 : currentPercent < 90 ? 0.85 : 0.35;
          const nextPercent = Math.min(99, Math.max(currentPercent, backendPercent) + step);

          if (nextPercent > currentPercent) {
            next[key] = nextPercent;
            changed = true;
          }
        });

        return changed ? next : current;
      });
    }, 1200);

    return () => window.clearInterval(timer);
  }, [activeJob, isGeneratingJob]);

  useEffect(() => {
    setActiveReportIndex(0);
  }, [activeJob?.id]);

  useEffect(() => {
    if (user && activeJob && !isGeneratingJob) void loadMemoryJobs();
  }, [user?.id, activeJob?.id, activeJob?.status, isGeneratingJob]);

  async function loadCurrentUser() {
    setAuthLoaded(false);
    try {
      const response = await fetch("/api/auth/me");
      const data: { user: User | null; message?: string } = await response.json();
      if (!response.ok) throw new Error(data.message ?? "读取账号失败，请刷新重试。");
      setUser(data.user);
      if (data.user) {
        setMessage("");
        await loadCurrentJob();
        void loadMemoryJobs();
      } else {
        setMemoryJobs([]);
      }
      setAuthLoaded(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取生成任务失败，请刷新重试。");
    }
  }

  async function loadMemoryJobs({ silent = false }: { silent?: boolean } = {}) {
    if (!silent) setMemoryLoading(true);
    setMemoryError("");
    try {
      const response = await fetch("/api/jobs/history", { cache: "no-store" });
      const data: JobHistoryResponse & { message?: string } = await response.json();
      if (!response.ok) throw new Error(data.message ?? "读取记忆库失败");
      setMemoryJobs(data.jobs);
    } catch (error) {
      setMemoryError(error instanceof Error ? error.message : "读取记忆库失败");
    } finally {
      if (!silent) setMemoryLoading(false);
    }
  }

  async function logout() {
    await stopForLogout();
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setMemoryJobs([]);
    setVisualTaskProgress({});
    setMessage("已退出登录。");
    setShowRechargeLink(false);
    setRechargeRequired(false);
  }

  function updateStylingGender(gender: StylingGender) {
    if (isJobLocked) return;
    setSelectedGender(gender);
    try {
      window.localStorage.setItem(stylingGenderStorageKey, gender);
    } catch {
      // The current selection still works when browser storage is unavailable.
    }
  }

  function updatePhotoSlot(key: UploadSlotKey, selected: FileList | null) {
    if (isJobLocked) {
      setMessage(uploadLockedMessage);
      return;
    }

    const file = Array.from(selected ?? []).find((item) => item.type.startsWith("image/")) ?? null;
    setPhotoSlots((current) => current.map((slot) => (slot.key === key ? { ...slot, file } : slot)));
    setVisualTaskProgress({});
    resetGenerationState();
    setShowRechargeLink(false);
    setRechargeRequired(false);
    setMessage(file ? "照片已上传；大头照和全身照都上传后才能开始生成。" : "未选择有效图片。请上传 JPG / PNG / WEBP 照片。");
  }

  async function handleRetryTask(task: Task) {
    if (!isRetryableTask(task) || retryingTaskId) return;
    setRetryingTaskId(task.id);
    try {
      await retryFailedTask(task.id);
    } finally {
      setRetryingTaskId(null);
    }
  }

  async function downloadGeneratedReport(task: Task) {
    if (!task.outputUrl) return;
    try {
      const response = await fetch(task.outputUrl);
      if (!response.ok) throw new Error("下载报告失败");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = getReportFileName(task);
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "下载报告失败");
    }
  }

  async function downloadGeneratedReports() {
    for (const task of generatedTasks) {
      await downloadGeneratedReport(task);
    }
  }

  return {
    activeJob,
    activeReportIndex,
    activeTask,
    activeTaskExpiryLabel,
    authLoaded,
    completed,
    downloadGeneratedReport,
    downloadGeneratedReports,
    generatedTasks,
    handleMainGenerateAction,
    handleRechargeSuccess,
    handleRetryTask,
    homeHref,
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
    canRetryTask: isRetryableTask,
    updatePhotoSlot,
    uploadLockedMessage,
    user,
    logout
  };
}
