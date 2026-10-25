"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createGenerationOrder, fetchCurrentJob, fetchJob, GenerationClientError, invalidateJob, retryTask, runJobOnce } from "./job-client";
import type { CreatedOrder, GenerationState, JobDetail } from "./types";
import { isCompletedJob, isTerminalJob } from "./job-state";
import type { StylingGender } from "@/lib/domain/styling-gender";

type StartGenerationResult = "started" | "recharge_required" | "auth_required" | "error";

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
  startGeneration: (files: File[], stylingGender: StylingGender) => Promise<StartGenerationResult>;
  retryFailedTask: (taskId: string) => Promise<void>;
  refreshJob: (jobId?: string) => Promise<JobDetail>;
  loadCurrentJob: () => Promise<JobDetail | null>;
  invalidateActiveJob: () => Promise<void>;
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
  const activeJobIdRef = useRef<string | null>(null);
  const activeJobTerminalRef = useRef(true);
  const invalidatedJobIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(false);
  const pollingSessionRef = useRef<number | null>(null);
  const submittingRef = useRef(false);
  const draftingRef = useRef(false);

  const activeJob = job ?? order?.job ?? null;
  const isClientDriving = generationState === "running" || generationState === "waiting_inflight" || generationState === "submitting";
  const isGeneratingJob = Boolean(activeJob && !isTerminalJob(activeJob));
  const isJobLocked = loading || Boolean(activeJob && !isTerminalJob(activeJob));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationSessionRef.current += 1;
    };
  }, []);

  useEffect(() => {
    activeJobIdRef.current = activeJob?.id ?? null;
    activeJobTerminalRef.current = activeJob ? isTerminalJob(activeJob) : true;
  }, [activeJob]);

  async function startGeneration(files: File[], stylingGender: StylingGender): Promise<StartGenerationResult> {
    if (files.length !== 2) {
      setMessage("必须上传两张照片：大头照和全身照各一张。");
      return "error";
    }
    if (submittingRef.current || (activeJob && !isTerminalJob(activeJob))) return "error";
    generationSessionRef.current += 1;
    submittingRef.current = true;
    draftingRef.current = false;
    setLoading(true);
    setGenerationState("submitting");
    setShowRechargeLink(false);
    setMessage("正在上传照片并创建生成任务...");
    try {
      const data = await createGenerationOrder(files, stylingGender);
      setOrder(data);
      setJob(data.job);
      activeJobIdRef.current = data.job.id;
      activeJobTerminalRef.current = isTerminalJob(data.job);
      invalidatedJobIdsRef.current.delete(data.job.id);
      setMessage("正在连续生成 5 张报告图。任务会在云端持续处理，您可随时关闭页面或退出登录，稍后回来查看结果。遇到服务繁忙时系统会自动重试。");
      setLoading(false);
      void runJobPollingLoop(data.job.id);
      return "started";
    } catch (error) {
      let result: StartGenerationResult = "error";
      if (error instanceof GenerationClientError) {
        if (error.status === 401) {
          router.push("/login?next=/upload");
          result = "auth_required";
        } else if (error.status === 402 || error.code === "INSUFFICIENT_GENERATION_PACKAGE") {
          setShowRechargeLink(true);
          result = "recharge_required";
        }
      }
      setMessage(error instanceof Error ? error.message : "创建生成任务失败");
      setGenerationState("error");
      setLoading(false);
      return result;
    } finally {
      submittingRef.current = false;
    }
  }

  async function runJobPollingLoop(jobId: string) {
    const sessionId = generationSessionRef.current + 1;
    generationSessionRef.current = sessionId;
    pollingSessionRef.current = sessionId;
    setGenerationState("running");

    try {
      while (mountedRef.current && generationSessionRef.current === sessionId) {
        const current = await fetchJob(jobId);
        if (!isCurrentGenerationSession(sessionId)) return;
        setJob(current);

        if (isTerminalJob(current)) {
          finishByJob(current);
          return;
        }

        if (current.runState.hasInFlightTask) {
          setGenerationState("waiting_inflight");
          await waitForNextPoll(current);
          continue;
        }

        if (current.runState.canContinue) {
          setGenerationState("running");
          const run = await runJobOnce(jobId);
          if (!isCurrentGenerationSession(sessionId)) return;
          setJob(run.job);
          if (run.run.status === "completed" || isTerminalJob(run.job)) {
            finishByJob(run.job);
            return;
          }
          if (run.job.runState.canContinue && !run.job.runState.hasInFlightTask) {
            continue;
          }
          await waitForNextPoll(run.job);
          continue;
        }

        setGenerationState("running");
        await waitForNextPoll(current);
      }
    } catch (error) {
      if (!isCurrentGenerationSession(sessionId)) return;
      setGenerationState("error");
      setMessage(error instanceof Error ? error.message : "刷新生成进度失败");
    } finally {
      if (pollingSessionRef.current === sessionId) pollingSessionRef.current = null;
    }
  }

  function isCurrentGenerationSession(sessionId: number) {
    return mountedRef.current && generationSessionRef.current === sessionId;
  }

  function waitForNextRun(ms: number) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  function waitForNextPoll(current: JobDetail) {
    if (current.runState.nextRunAt) {
      const delay = new Date(current.runState.nextRunAt).getTime() - Date.now();
      return waitForNextRun(Math.max(1000, Math.min(15000, delay)));
    }
    return waitForNextRun(current.runState.hasInFlightTask ? 2500 : 4000);
  }

  function finishByJob(nextJob: JobDetail) {
    setJob(nextJob);
    setGenerationState(isCompletedJob(nextJob) ? "completed" : "partial_failed");
    setMessage(isCompletedJob(nextJob) ? "5 张报告图已全部生成完成，图片将保留 24 小时，请及时下载。" : getPartialFailureMessage(nextJob));
  }

  async function retryFailedTask(taskId: string) {
    setShowRechargeLink(false);
    setMessage("已提交重试，正在重新生成该张报告图...");
    try {
      const nextJob = await retryTask(taskId);
      setOrder(null);
      setJob(nextJob);
      activeJobIdRef.current = nextJob.id;
      activeJobTerminalRef.current = isTerminalJob(nextJob);
      invalidatedJobIdsRef.current.delete(nextJob.id);
      if (isTerminalJob(nextJob)) {
        finishByJob(nextJob);
      } else {
        void runJobPollingLoop(nextJob.id);
      }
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
      setMessage(error instanceof Error ? error.message : "重试失败");
      setGenerationState(activeJob && isTerminalJob(activeJob) ? "partial_failed" : "error");
      if (activeJob?.id) void refreshJob(activeJob.id).catch(() => undefined);
    }
  }

  async function refreshJob(jobId = activeJob?.id) {
    if (!jobId) throw new Error("缺少生成任务 ID");
    const nextJob = await fetchJob(jobId);
    setJob(nextJob);
    return nextJob;
  }

  async function loadCurrentJob() {
    if (submittingRef.current) return null;
    const sessionId = generationSessionRef.current;
    const currentJob = await fetchCurrentJob();
    if (!isCurrentGenerationSession(sessionId) || submittingRef.current) return null;
    if (!currentJob) return null;
    if (draftingRef.current && isTerminalJob(currentJob)) return currentJob;
    if (activeJobIdRef.current === currentJob.id) {
      setJob(currentJob);
      if (isTerminalJob(currentJob)) {
        generationSessionRef.current += 1;
        finishByJob(currentJob);
      } else if (pollingSessionRef.current !== generationSessionRef.current) {
        void runJobPollingLoop(currentJob.id);
      }
      return currentJob;
    }
    draftingRef.current = false;
    hydrateJob(currentJob);
    return currentJob;
  }

  function hydrateJob(nextJob: JobDetail) {
    generationSessionRef.current += 1;
    setOrder(null);
    setJob(nextJob);
    activeJobIdRef.current = nextJob.id;
    activeJobTerminalRef.current = isTerminalJob(nextJob);
    invalidatedJobIdsRef.current.delete(nextJob.id);

    if (isTerminalJob(nextJob)) {
      finishByJob(nextJob);
      return;
    }

    setGenerationState("running");
    setMessage("报告任务正在云端继续生成。您可关闭页面或退出登录，稍后回来查看已生成图片和处理进度。");
    void runJobPollingLoop(nextJob.id);
  }

  async function invalidateActiveJob() {
    const jobId = activeJobIdRef.current;
    if (!jobId || activeJobTerminalRef.current || invalidatedJobIdsRef.current.has(jobId)) return;
    invalidatedJobIdsRef.current.add(jobId);
    await invalidateJob(jobId);
  }

  async function stopForLogout() {
    generationSessionRef.current += 1;
    clearGenerationState();
  }

  function clearGenerationState() {
    generationSessionRef.current += 1;
    activeJobIdRef.current = null;
    activeJobTerminalRef.current = true;
    draftingRef.current = false;
    setOrder(null);
    setJob(null);
    setShowRechargeLink(false);
    setLoading(false);
    setGenerationState("idle");
  }

  function resetGenerationState() {
    clearGenerationState();
    draftingRef.current = true;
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
    retryFailedTask,
    refreshJob,
    loadCurrentJob,
    invalidateActiveJob,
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
  if (job.retryableFailedTasks && job.retryableFailedTasks > 0) return `已生成 ${completed} 张，${failed} 张暂未成功。可点击失败卡片立即重试，或稍后再查看。`;
  return `已生成 ${completed} 张，${failed} 张暂时无法生成，已保留已完成图片和未使用权益。`;
}
