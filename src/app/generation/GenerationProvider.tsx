"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createGenerationOrder, fetchJob, GenerationClientError, invalidateJob, invalidateJobOnPageExit, runJobOnce } from "./job-client";
import type { CreatedOrder, GenerationState, JobDetail } from "./types";

type GenerationContextValue = {
  order: CreatedOrder | null;
  job: JobDetail | null;
  message: string;
  showRechargeLink: boolean;
  loading: boolean;
  generationState: GenerationState;
  activeJob: JobDetail | null;
  isClientDriving: boolean;
  isGeneratingJob: boolean;
  isJobLocked: boolean;
  startGeneration: (files: File[]) => Promise<void>;
  refreshJob: (jobId?: string) => Promise<JobDetail>;
  invalidateActiveJob: () => Promise<void>;
  invalidateActiveJobOnLeave: () => void;
  stopForLogout: () => Promise<void>;
  clearGenerationState: () => void;
  resetGenerationState: () => void;
  setMessage: (message: string) => void;
  setShowRechargeLink: (show: boolean) => void;
};

const GenerationContext = createContext<GenerationContextValue | null>(null);

export function GenerationProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [job, setJob] = useState<JobDetail | null>(null);
  const [message, setMessage] = useState("");
  const [showRechargeLink, setShowRechargeLink] = useState(false);
  const [loading, setLoading] = useState(false);
  const [generationState, setGenerationState] = useState<GenerationState>("idle");
  const generationSessionRef = useRef(0);
  const activeRunAbortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const activeJobTerminalRef = useRef(true);
  const invalidatedJobIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(false);

  const activeJob = job ?? order?.job ?? null;
  const isClientDriving = generationState === "running" || generationState === "waiting_inflight" || generationState === "submitting";
  const isGeneratingJob = Boolean(activeJob && !isTerminalJob(activeJob));
  const isJobLocked = Boolean(activeJob && !isTerminalJob(activeJob));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationSessionRef.current += 1;
      invalidateActiveJobOnLeave();
      activeRunAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    activeJobIdRef.current = activeJob?.id ?? null;
    activeJobTerminalRef.current = activeJob ? isTerminalJob(activeJob) : true;
  }, [activeJob]);

  useEffect(() => {
    const handlePageHide = () => {
      invalidateActiveJobOnLeave();
    };
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (activeJobIdRef.current && !activeJobTerminalRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };

    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  async function startGeneration(files: File[]) {
    if (files.length < 1 || files.length > 3) return;
    setLoading(true);
    setGenerationState("submitting");
    setShowRechargeLink(false);
    setMessage("正在上传照片并创建生成任务...");
    try {
      const data = await createGenerationOrder(files);
      setOrder(data);
      setJob(data.job);
      activeJobIdRef.current = data.job.id;
      activeJobTerminalRef.current = isTerminalJob(data.job);
      invalidatedJobIdsRef.current.delete(data.job.id);
      setMessage("正在连续生成 5 张报告图。你可以在本站内浏览其他页面，生成会继续；请勿刷新、关闭标签页、退出登录或离开本站。");
      setLoading(false);
      void runClientGenerationLoop(data.job.id);
    } catch (error) {
      if (error instanceof GenerationClientError) {
        if (error.status === 401) {
          router.push("/login?next=/upload");
          return;
        }
        if (error.status === 402 || error.code === "INSUFFICIENT_GENERATION_PACKAGE") {
          setShowRechargeLink(true);
        }
      }
      setMessage(error instanceof Error ? error.message : "创建生成任务失败");
      setGenerationState("error");
      setLoading(false);
    }
  }

  async function runClientGenerationLoop(jobId: string) {
    const sessionId = generationSessionRef.current + 1;
    generationSessionRef.current = sessionId;
    setGenerationState("running");

    try {
      while (mountedRef.current && generationSessionRef.current === sessionId) {
        const current = await refreshJob(jobId);
        if (!isCurrentGenerationSession(sessionId)) return;

        if (isTerminalJob(current)) {
          finishByJob(current);
          return;
        }

        if (current.runState.hasInFlightTask) {
          setGenerationState("waiting_inflight");
          await waitForNextRun(2500);
          continue;
        }

        activeRunAbortRef.current?.abort();
        const controller = new AbortController();
        activeRunAbortRef.current = controller;
        setGenerationState("running");

        const data = await runJobOnce(jobId, controller.signal);
        if (!isCurrentGenerationSession(sessionId)) return;

        setJob(data.job);
        if (isTerminalJob(data.job)) {
          finishByJob(data.job);
          return;
        }

        if (data.run.status === "in_progress") {
          setGenerationState("waiting_inflight");
          await waitForNextRun(2500);
          continue;
        }

        if (data.run.status === "no_runnable_task") {
          if (data.run.nextRunAt) {
            setGenerationState("waiting_inflight");
            await waitForNextRun(Math.max(1000, Math.min(15000, new Date(data.run.nextRunAt).getTime() - Date.now())));
            continue;
          }
          setMessage("本次生成已停止，请重新开始生成。");
          setGenerationState("error");
          return;
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setGenerationState("error");
      setMessage(error instanceof Error ? error.message : "生成任务执行失败");
    } finally {
      if (generationSessionRef.current === sessionId) {
        activeRunAbortRef.current = null;
      }
    }
  }

  function isCurrentGenerationSession(sessionId: number) {
    return mountedRef.current && generationSessionRef.current === sessionId;
  }

  function waitForNextRun(ms: number) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  function finishByJob(nextJob: JobDetail) {
    setJob(nextJob);
    setGenerationState(nextJob.status === "completed" ? "completed" : "partial_failed");
    setMessage(nextJob.status === "completed" ? "5 张报告图已全部生成完成，图片将保留 1 天，请及时下载。" : getPartialFailureMessage(nextJob));
  }

  async function refreshJob(jobId = activeJob?.id) {
    if (!jobId) throw new Error("缺少生成任务 ID");
    const nextJob = await fetchJob(jobId);
    setJob(nextJob);
    return nextJob;
  }

  async function invalidateActiveJob() {
    const jobId = activeJobIdRef.current;
    if (!jobId || activeJobTerminalRef.current || invalidatedJobIdsRef.current.has(jobId)) return;
    invalidatedJobIdsRef.current.add(jobId);
    await invalidateJob(jobId);
  }

  function invalidateActiveJobOnLeave() {
    const jobId = activeJobIdRef.current;
    if (!jobId || activeJobTerminalRef.current || invalidatedJobIdsRef.current.has(jobId)) return;
    invalidatedJobIdsRef.current.add(jobId);
    invalidateJobOnPageExit(jobId);
  }

  async function stopForLogout() {
    await invalidateActiveJob();
    generationSessionRef.current += 1;
    activeRunAbortRef.current?.abort();
    clearGenerationState();
  }

  function clearGenerationState() {
    setOrder(null);
    setJob(null);
    setShowRechargeLink(false);
    setLoading(false);
    setGenerationState("idle");
  }

  function resetGenerationState() {
    clearGenerationState();
    setMessage("");
  }

  const value = useMemo<GenerationContextValue>(() => ({
    order,
    job,
    message,
    showRechargeLink,
    loading,
    generationState,
    activeJob,
    isClientDriving,
    isGeneratingJob,
    isJobLocked,
    startGeneration,
    refreshJob,
    invalidateActiveJob,
    invalidateActiveJobOnLeave,
    stopForLogout,
    clearGenerationState,
    resetGenerationState,
    setMessage,
    setShowRechargeLink
  }), [order, job, message, showRechargeLink, loading, generationState, activeJob, isClientDriving, isGeneratingJob, isJobLocked]);

  return <GenerationContext.Provider value={value}>{children}</GenerationContext.Provider>;
}

export function useGeneration() {
  const context = useContext(GenerationContext);
  if (!context) throw new Error("useGeneration must be used within GenerationProvider");
  return context;
}

function getPartialFailureMessage(job: JobDetail) {
  const failed = job.failedTasks;
  const completed = job.completedTasks;
  if (job.retryableFailedTasks === 0) return `已生成 ${completed} 张，${failed} 张未成功。请重新生成整份报告。`;
  return `已生成 ${completed} 张，${failed} 张未成功。请重新生成整份报告。`;
}

function isTerminalJob(job: JobDetail) {
  return isCompletedJob(job) || job.status === "closed" || (job.failedTasks > 0 && !job.tasks.some((task) => task.status === "pending" || task.status === "processing" || task.status === "retrying" || task.status === "blocked"));
}

function isCompletedJob(job: JobDetail) {
  return job.status === "completed";
}
