"use client";

import { useEffect, useRef, useState } from "react";
import { getCachedIntelligenceReport } from "@/lib/simulation/intelligence/intelligenceEngine";
import { useSimulationStore } from "@/store/simulationStore";
import type {
  InfrastructureIntelligenceReport,
  IntelligenceAnalysisOptions,
} from "@/types/intelligence";

const TRAILING_THROTTLE_MS = 750;

/**
 * Cached, throttled intelligence report for React consumers.
 *
 * The workspace and the 3D overlay share the pure report cache. Updates are
 * trailing-throttled while the simulation runs so analysis never recomputes at
 * the 10 Hz render cadence. Pass `null` options to disable the subscription
 * entirely (for example when no intelligence overlay layer is enabled).
 */
export function useIntelligenceReport(
  options: IntelligenceAnalysisOptions | null,
): InfrastructureIntelligenceReport | null {
  const [report, setReport] = useState<InfrastructureIntelligenceReport | null>(null);
  const optionsRef = useRef<IntelligenceAnalysisOptions | null>(options);
  const optionsKey = options === null ? "null" : JSON.stringify(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    if (options === null) {
      return;
    }
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastRun = 0;

    const compute = (): void => {
      const store = useSimulationStore.getState();
      const state = store.simulationState;
      const currentOptions = optionsRef.current;
      if (disposed || currentOptions === null) return;
      const scenarioInterSatelliteLinks = store.activeScenario.network?.interSatelliteLinksEnabled;
      lastRun = Date.now();
      const next = getCachedIntelligenceReport(
        {
          satellites: state.satellites,
          groundStations: state.groundStations,
          links: state.links,
          metrics: state.metrics,
          failedLinkIds: state.failedLinkIds,
          demandByNodeKey: state.demandByNodeKey,
          environmentalEffects: state.environmentalEffects,
          epochUnixSeconds: state.epochUnixSeconds,
          simulationTimeSeconds: state.simulationTimeSeconds,
          baselineMetrics: state.baselineMetrics,
        },
        {
          ...currentOptions,
          interSatelliteLinksEnabled:
            currentOptions.interSatelliteLinksEnabled ?? scenarioInterSatelliteLinks ?? false,
          scenarioId: currentOptions.scenarioId ?? store.activeScenarioId,
        },
      );
      setReport(next);
    };

    compute();
    const unsubscribe = useSimulationStore.subscribe((state, previous) => {
      if (
        state.simulationState === previous.simulationState &&
        state.activeScenarioId === previous.activeScenarioId
      ) {
        return;
      }
      const elapsed = Date.now() - lastRun;
      const delay = Math.max(0, TRAILING_THROTTLE_MS - elapsed);
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        compute();
      }, delay);
    });

    return () => {
      disposed = true;
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
    // optionsKey captures the analytical options; optionsRef always has the latest object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey]);

  return options === null ? null : report;
}
