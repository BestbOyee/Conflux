"use client";

import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { SIMULATION_SPEED_OPTIONS } from "@/lib/simulation/shared/constants";
import { formatSpeedMultiplier } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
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

/** Transport controls and time-acceleration presets for the simulation clock. */
export function SimulationControls() {
  const running = useSimulationStore((state) => state.clockState.running);
  const speed = useSimulationStore((state) => state.clockState.speedMultiplier);
  const start = useSimulationStore((state) => state.start);
  const pause = useSimulationStore((state) => state.pause);
  const reset = useSimulationStore((state) => state.reset);
  const step = useSimulationStore((state) => state.step);
  const setSpeed = useSimulationStore((state) => state.setSpeed);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3 py-2.5 sm:px-4">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={running ? pause : start}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-accent/35 bg-accent/15 px-3 text-[12px] font-medium text-accent-strong transition-colors hover:bg-accent/20"
        >
          {running ? (
            <Pause aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
          ) : (
            <Play aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
          )}
          {running ? "Pause" : "Start"}
        </button>
        <IconButton label="Advance one fixed step" onClick={step}>
          <StepForward aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
        </IconButton>
        <IconButton label="Reset simulation to T+00:00:00" onClick={reset}>
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
        </IconButton>
      </div>

      <div aria-hidden="true" className="hidden h-6 w-px bg-line sm:block" />

      <div className="flex items-center gap-2">
        <span id="time-acceleration-label" className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          Rate
        </span>
        <div
          role="group"
          aria-labelledby="time-acceleration-label"
          className="inline-flex items-center rounded-md border border-line bg-void/40 p-0.5"
        >
          {SIMULATION_SPEED_OPTIONS.map((option) => {
            const isActive = speed === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setSpeed(option)}
                aria-pressed={isActive}
                title={`Run at ${formatSpeedMultiplier(option)} real time`}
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
      </div>

      <p className="ml-auto hidden text-[10px] leading-relaxed text-ink-faint xl:block">
        Fixed 1 s integration step · results do not depend on frame rate
      </p>
    </div>
  );
}
