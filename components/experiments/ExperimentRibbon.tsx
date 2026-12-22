"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronRight, FlaskConical } from "lucide-react";
import { evaluateExperimentProgress } from "@/lib/scenarios/experimentProgress";
import { getPrimaryTrackForScenario } from "@/lib/scenarios/guidedExperiments";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

/**
 * Compact active-experiment strip above the viewport. Shows the current guided
 * track, live progress for the simulate-and-observe experiments, and a link to
 * the full guide. Hidden for the baseline sandbox and working scenarios.
 */
export function ExperimentRibbon() {
  const router = useRouter();
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const simulationState = useSimulationStore((state) => state.simulationState);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setSelectedGuidedTrackId = useInterfaceStore((state) => state.setSelectedGuidedTrackId);
  const setAnalyticsTab = useAnalyticsStore((state) => state.setActiveTab);

  const track = useMemo(
    () => getPrimaryTrackForScenario(activeScenario.id),
    [activeScenario.id],
  );
  const progress = useMemo(
    () => evaluateExperimentProgress(activeScenario.id, simulationState),
    [activeScenario.id, simulationState],
  );

  if (track === null || activeScenario.id === "global-ground-network") {
    return null;
  }

  const nextStep = progress.steps.find((step) => !step.complete);

  const openGuide = (): void => {
    setSelectedGuidedTrackId(track.id);
    setWorkspaceMode("experiments");
    router.push("/experiments");
  };

  return (
    <div
      className="flex shrink-0 items-center gap-2 border-b border-line bg-panel/70 px-3 py-1.5 text-[10px] sm:px-4"
      aria-label="Active guided experiment"
    >
      <FlaskConical aria-hidden="true" className="h-3 w-3 shrink-0 text-accent" />
      <span className="min-w-0 truncate font-medium text-ink">{track.title}</span>
      {progress.totalCount > 0 ? (
        <>
          <span className="shrink-0 font-mono text-[9px] text-accent-strong">
            {progress.completedCount}/{progress.totalCount}
          </span>
          {progress.complete ? (
            <span className="flex shrink-0 items-center gap-1 text-[9px] text-signal">
              <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
              Steps complete
            </span>
          ) : nextStep !== undefined ? (
            <span className="hidden min-w-0 truncate text-[9px] text-ink-faint md:inline">
              Next: {nextStep.label}
            </span>
          ) : null}
        </>
      ) : (
        <span className="hidden min-w-0 truncate text-[9px] text-ink-faint md:inline">
          Guided design and optimization track
        </span>
      )}
      <button
        type="button"
        onClick={openGuide}
        className="cf-btn ml-auto h-6 shrink-0 px-2 text-[9px]"
      >
        Guide
        <ChevronRight aria-hidden="true" className="h-3 w-3" />
      </button>
      {activeScenario.id === "experiment-resilient-constellation" ? (
        <button
          type="button"
          onClick={() => {
            setAnalyticsTab("optimize");
            setWorkspaceMode("optimization");
            router.push("/analytics");
          }}
          className="cf-btn cf-btn-primary h-6 shrink-0 px-2 text-[9px]"
        >
          Optimize
        </button>
      ) : null}
    </div>
  );
}
