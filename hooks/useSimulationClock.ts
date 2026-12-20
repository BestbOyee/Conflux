"use client";

import { useEffect } from "react";
import type { SimulationClockSnapshot } from "@/lib/simulation/core/SimulationClock";
import { useSimulationStore } from "@/store/simulationStore";

/**
 * Subscribe to the throttled simulation clock snapshot (10 Hz while running).
 * Use this for time readouts. For per-frame 3D motion, read the clock directly.
 */
export function useSimulationClock(): SimulationClockSnapshot {
  return useSimulationStore((state) => state.clockState);
}

/**
 * Drive the simulation clock from requestAnimationFrame.
 * Mount once in the application shell. The hook converts real frame deltas
 * into fixed simulation steps; all timing rules live in SimulationClock.
 */
export function useSimulationClockDriver(): void {
  const advance = useSimulationStore((state) => state.advance);

  useEffect(() => {
    let frameId = 0;
    let lastTimestampMs: number | null = null;

    const tick = (timestampMs: number): void => {
      if (lastTimestampMs !== null) {
        const realDeltaSeconds = Math.max(0, (timestampMs - lastTimestampMs) / 1000);
        advance(realDeltaSeconds);
      }
      lastTimestampMs = timestampMs;
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [advance]);
}
