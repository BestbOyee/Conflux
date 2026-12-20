"use client";

import { useSimulationStore } from "@/store/simulationStore";

/**
 * Convenience hook for components that need the throttled clock snapshot, the
 * latest simulation state, and the control actions. For narrow components,
 * select individual fields from the store to limit re-renders.
 */
export function useSimulation() {
  const clockState = useSimulationStore((state) => state.clockState);
  const simulationState = useSimulationStore((state) => state.simulationState);
  const start = useSimulationStore((state) => state.start);
  const pause = useSimulationStore((state) => state.pause);
  const toggleRunning = useSimulationStore((state) => state.toggleRunning);
  const reset = useSimulationStore((state) => state.reset);
  const setSpeed = useSimulationStore((state) => state.setSpeed);
  const step = useSimulationStore((state) => state.step);

  return { clockState, simulationState, start, pause, toggleRunning, reset, setSpeed, step };
}
