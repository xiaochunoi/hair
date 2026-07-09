"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useGeneration } from "@/app/generation/GenerationProvider";
import type { JobDetail, Task } from "@/app/generation/types";
import {
  buildInitialVisualProgress,
  getDisplayTaskProgress,
  getGenerateButtonText,
  getJobDisplayPercent,
  getProgressTitle,
  getReportFileName,
  getTaskExpiryLabel,
  initialPhotoSlots,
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
    stopForLogout,
    resetGenerationState,
    setMessage,
    setShowRechargeLink
  } = useGeneration();
  const [user, setUser] = useState<User | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [photoSlots, setPhotoSlots] = useState(initialPhotoSlots);
  const [activeReportIndex, setActiveReportIndex] = useState(0);
  const [visualTaskProgress, setVisualTaskProgress] = useState<Record<string, number>>({});
  const [memoryJobs, setMemoryJobs] = useState<JobDetail[]>([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const files = useMemo(() => photoSlots.map((slot) => slot.file).filter((file): file is File => Boolean(file)), [photoSlots]);
  const slotPreviews = useMemo<UploadSlotPreview[]>(
    () => photoSlots.map((slot) => ({ ...slot, url: slot.file ? URL.createObjectURL(slot.file) : null })),
    [photoSlots]
  );
  const sortedTasks = useMemo(() => [...(activeJob?.tasks ?? [])].sort((a, b) => a.imageNo - b.imageNo), [activeJob?.tasks]);
  const uploadLockedMessage = "报告正在生成中，可以浏览本站其他页面，但请勿更换照片、刷新、退出登录或离开本站。";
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
  const canStartNewGeneration = files.length >= 1 && files.length <= maxPhotos && !loading && !isClientDriving && authLoaded && !isJobLocked;
  const generatedTasks = sortedTasks.filter((task) => task.outputUrl);
  const activeTask = sortedTasks[activeReportIndex];
  const activeTaskExpiryLabel = getTaskExpiryLabel(activeTask, now);
  const progressTitle = getProgressTitle(activeJob, generationState);
  const mainButtonText = getGenerateButtonText({ activeJob, loading, generationState });
  const mainButtonDisabled = !canStartNewGeneration;

  function handleMainGenerateAction() {
    if (!user) {
      router.push(loginHref);
      return;
    }
    void startGeneration(files);
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    void loadCurrentUser();
  }, []);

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
    setActiveReportIndex(0);
  }, [activeJob?.id]);

  useEffect(() => {
    if (user && activeJob?.status === "completed") void loadMemoryJobs();
  }, [user?.id, activeJob?.id, activeJob?.status]);

  async function loadCurrentUser() {
    try {
      const response = await fetch("/api/auth/me");
      const data: { user: User | null } = await response.json();
      setUser(data.user);
      if (data.user) {
        setMessage("");
        void loadMemoryJobs();
      } else {
        setMemoryJobs([]);
      }
    } finally {
      setAuthLoaded(true);
    }
  }

  async function loadMemoryJobs() {
    setMemoryLoading(true);
    setMemoryError("");
    try {
      const response = await fetch("/api/jobs/history");
      const data: JobHistoryResponse & { message?: string } = await response.json();
      if (!response.ok) throw new Error(data.message ?? "读取记忆库失败");
      setMemoryJobs(data.jobs);
    } catch (error) {
      setMemoryError(error instanceof Error ? error.message : "读取记忆库失败");
    } finally {
      setMemoryLoading(false);
    }
  }

  async function logout() {
    await stopForLogout();
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setMemoryJobs([]);
    setVisualTaskProgress({});
    setMessage("已退出登录。本次未完成生成已失效。需要登录后重新生成报告。");
    setShowRechargeLink(false);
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
    setMessage(file ? "照片已上传，可继续补充其他角度或直接开始生成。" : "未选择有效图片。请上传 JPG / PNG / WEBP 照片。");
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
    homeHref,
    isClientDriving,
    isGeneratingJob,
    isJobLocked,
    loadMemoryJobs,
    loginHref,
    mainButtonDisabled,
    mainButtonText,
    memoryError,
    memoryJobs,
    memoryLoading,
    message,
    now,
    order,
    percent,
    progressTitle,
    reportTemplates,
    setActiveReportIndex,
    showRechargeLink,
    slotPreviews,
    sortedTasks,
    taskProgressList,
    total,
    updatePhotoSlot,
    uploadLockedMessage,
    user,
    logout
  };
}
