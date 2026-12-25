"use client";

import { useState } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { SIMULATION_SPEED_OPTIONS } from "@/lib/simulation/shared/constants";
import { pickDefaultEntitySelection } from "@/lib/simulation/selection/defaultEntity";
import { formatSpeedDescription, formatSpeedMultiplier } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

interface IconButtonProps {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}

function IconButton({ label, onClick, children }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
    >
      {children}
    </button>
  );
}

/**
 * Compact transport controls and time-rate presets for the simulation clock.
 * Reset asks for confirmation because it clears events and infrastructure edits.
 */
export function SimulationControls() {
  const running = useSimulationStore((state) => state.clockState.running);
  const speed = useSimulationStore((state) => state.clockState.speedMultiplier);
  const start = useSimulationStore((state) => state.start);
  const pause = useSimulationStore((state) => state.pause);
  const reset = useSimulationStore((state) => state.reset);
  const step = useSimulationStore((state) => state.step);
  const setSpeed = useSimulationStore((state) => state.setSpeed);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const clearAnalysisVisuals = useInterfaceStore((state) => state.clearAnalysisVisuals);
  const notify = useFeedbackStore((state) => state.notify);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleReset = (): void => {
    reset();
    const simulationState = useSimulationStore.getState().simulationState;
    selectEntity(
      pickDefaultEntitySelection(
        simulationState.satellites,
        simulationState.groundStations,
        simulationState.links,
      ),
    );
    clearAnalysisVisuals();
    setConfirmReset(false);
    notify({
      kind: "info",
      message: "Simulation reset to T+00:00:00.",
      detail: "Initial scenario infrastructure restored and event history cleared.",
    });
  };

  return (
    <>
      <div
        data-tutorial-id="simulation-controls"
        data-explain-id="simulation-controls"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={running ? pause : start}
            aria-label={running ? "Pause simulation" : "Play simulation"}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/15 px-3.5 text-[12px] font-semibold text-accent-strong transition-colors hover:bg-accent/20"
          >
            {running ? (
              <Pause aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Play aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
            )}
            {running ? "Pause" : "Play"}
          </button>
          <IconButton label="Advance one fixed simulation step" onClick={step}>
            <StepForward aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
          <IconButton
            label="Reset simulation to T+00:00:00 (asks to confirm)"
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
        </div>

        <div aria-hidden="true" className="hidden h-6 w-px bg-line sm:block" />

        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span
            id="time-acceleration-label"
            className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint"
          >
            Time rate
          </span>
          <div
            role="group"
            aria-labelledby="time-acceleration-label"
            className="inline-flex items-center rounded-md border border-line bg-void/40 p-0.5"
          >
            {SIMULATION_SPEED_OPTIONS.map((option) => {
              const isActive = speed === option;
              const description = formatSpeedDescription(option);
              return (
                <button
                  key={option}
                  type="button"
                  data-tutorial-param={isActive ? undefined : "time-rate"}
                  onClick={() => setSpeed(option)}
                  aria-pressed={isActive}
                  aria-label={`${formatSpeedMultiplier(option)} speed: ${description}`}
                  title={`${formatSpeedMultiplier(option)} = ${description}`}
                  className={cn(
                    "h-8 cursor-pointer rounded px-2 font-mono text-[11px] leading-none tabular-nums transition-colors",
                    isActive
                      ? "bg-accent/15 text-accent-strong"
                      : "text-ink-faint hover:text-ink",
                  )}
                >
                  {formatSpeedMultiplier(option)}
                </button>
              );
            })}
          </div>
        </div>

      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset simulation?"
        description="This restores the active scenario's initial infrastructure, clears all events and active disruptions, and sets simulated time to T+00:00:00. It cannot be undone."
        confirmLabel="Reset simulation"
        onConfirm={handleReset}
        onCancel={() => setConfirmReset(false)}
      />
    </>
  );
}
