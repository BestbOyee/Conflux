"use client";

import { useEffect } from "react";
import { useAutonomyStore } from "@/store/autonomyStore";

/**
 * Global runtime ticker. Agent decisions run on simulation time at the
 * configured decision interval, not on every React render or animation frame.
 */
export function AutonomyRuntimeTicker() {
  useEffect(() => {
    const timer = window.setInterval(() => {
      const store = useAutonomyStore.getState();
      if (store.snapshot !== null) {
        store.tickFromSimulation();
      }
    }, 400);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
