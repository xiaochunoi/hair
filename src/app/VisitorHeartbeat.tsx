"use client";

import { useEffect, useRef } from "react";

const heartbeatIntervalMs = 60 * 1000;

export default function VisitorHeartbeat() {
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const sendHeartbeat = () => {
      if (document.visibilityState !== "visible") return;
      void fetch("/api/analytics/heartbeat", { method: "POST", credentials: "same-origin", keepalive: true }).catch(() => undefined);
    };

    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, heartbeatIntervalMs);
    document.addEventListener("visibilitychange", sendHeartbeat);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", sendHeartbeat);
    };
  }, []);

  return null;
}
