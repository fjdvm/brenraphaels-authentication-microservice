"use client";

import { useEffect, useState } from "react";

/**
 * Seconds left before a form refused by an attempt limit may be sent again. Counts down
 * once a second from the action's `retryAfterSeconds` and restarts on each new reply.
 * The timer never touches the network, so it is not polling.
 */
export function useRetryCountdown(state: { retryAfterSeconds?: number }): number {
  const [left, setLeft] = useState(state.retryAfterSeconds ?? 0);
  const [seen, setSeen] = useState(state);

  // A new reply from the action restarts the count (adjusting state during render).
  if (seen !== state) {
    setSeen(state);
    setLeft(state.retryAfterSeconds ?? 0);
  }

  // One timeout per second (ADR-0005 allows no repeating interval, even a network-free one).
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  return left;
}

/** "m:ss", e.g. 14:59 or 0:05. */
export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}
