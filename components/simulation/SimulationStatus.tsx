"use client";

import { useSimulation } from "@/hooks/useSimulation";
import { formatElapsedSeconds, formatSpeedMultiplier, formatUtcTimestamp } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";

/** Compact readout of simulation status, simulated UTC time, and time model. */
export function SimulationStatus() {
  const { clockState } = useSimulation();
  const { running, timeSeconds, epochUnixSeconds, speedMultiplier, fixedStepSeconds, stepsExecuted } = clockState;
  const statusLabel = running ? "Running" : timeSeconds > 0 ? "Paused" : "Standby";

  return (
    <div className="pointer-events-auto rounded-lg border border-line/80 bg-void/70 px-3 py-2.5 shadow-lg shadow-black/30 backdrop-blur-md">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="relative flex h-2 w-2">
          {running ? (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-signal opacity-50" />
          ) : null}
          <span
            className={cn(
              "relative inline-flex h-2 w-2 rounded-full",
              running ? "bg-signal" : timeSeconds > 0 ? "bg-warn" : "bg-ink-faint",
            )}
          />
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted">{statusLabel}</span>
        <span className="ml-1 rounded border border-accent/25 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] leading-none text-accent-strong">
          {formatSpeedMultiplier(speedMultiplier)}
        </span>
      </div>

      <div className="mt-2 font-mono text-[13px] leading-none tabular-nums tracking-tight text-ink">
        {formatUtcTimestamp(epochUnixSeconds + timeSeconds)}
      </div>

      <div className="mt-2 flex items-center gap-2 font-mono text-[10px] uppercase leading-none tracking-wider text-ink-faint">
        <span className="tabular-nums">{formatElapsedSeconds(timeSeconds)}</span>
        <span aria-hidden="true" className="text-line-strong">
          /
        </span>
        <span>Step {fixedStepSeconds} s</span>
        <span aria-hidden="true" className="text-line-strong">
          /
        </span>
        <span className="tabular-nums">{stepsExecuted.toLocaleString("en-US")} steps</span>
      </div>
    </div>
  );
}
