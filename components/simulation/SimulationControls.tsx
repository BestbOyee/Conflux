"use client";

import { useState } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { SIMULATION_SPEED_OPTIONS } from "@/lib/simulation/shared/constants";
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
      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line bg-void/40 text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
    >
      {children}
    </button>
  );
}

/**
 * Transport controls and labelled time-acceleration presets for the simulation
 * clock. Reset is confirmed because it clears events and infrastructure edits.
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
    selectEntity(null);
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
        className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3 py-2.5 sm:px-4"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={running ? pause : start}
            aria-label={running ? "Pause simulation" : "Play simulation"}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-accent/35 bg-accent/15 px-3 text-[12px] font-medium text-accent-strong transition-colors hover:bg-accent/20"
          >
            {running ? (
              <Pause aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
            ) : (
              <Play aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
            )}
            {running ? "Pause" : "Play"}
          </button>
          <IconButton label="Advance one fixed simulation step" onClick={step}>
            <StepForward aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          </IconButton>
          <IconButton
            label="Reset simulation to T+00:00:00 (asks to confirm)"
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          </IconButton>
        </div>

        <div aria-hidden="true" className="hidden h-6 w-px bg-line sm:block" />

        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span
            id="time-acceleration-label"
            className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint"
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
                    "h-7 cursor-pointer rounded px-2 font-mono text-[11px] leading-none tabular-nums transition-colors",
                    isActive
                      ? "bg-accent/15 text-accent-strong shadow-[inset_0_0_0_1px_rgba(56,189,248,0.25)]"
                      : "text-ink-faint hover:text-ink",
                  )}
                >
                  {formatSpeedMultiplier(option)}
                </button>
              );
            })}
          </div>
          <span className="text-[10px] leading-tight text-ink-faint">
            {formatSpeedMultiplier(speed)} = {formatSpeedDescription(speed)}
          </span>
        </div>

        <p className="ml-auto hidden text-[10px] leading-relaxed text-ink-faint xl:block">
          Fixed 1 s step · history cannot be scrubbed
        </p>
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
