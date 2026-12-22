"use client";

import { useSimulation } from "@/hooks/useSimulation";
import { formatElapsedSeconds, formatSpeedMultiplier, formatUtcTimestamp } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useSimulationStore } from "@/store/simulationStore";

/** Compact readout of simulation clock and essential system counts. */
export function SimulationStatus() {
  const { clockState } = useSimulation();
  const { running, timeSeconds, epochUnixSeconds, speedMultiplier, fixedStepSeconds, stepsExecuted } = clockState;
  const satelliteCount = useSimulationStore((state) => state.simulationState.satellites.length);
  const stationCount = useSimulationStore((state) => state.simulationState.groundStations.length);
  const activeLinkCount = useSimulationStore(
    (state) => state.simulationState.links.filter((link) => link.status === "active").length,
  );
  const disruptionCount = useSimulationStore((state) => state.simulationState.activeDisruptions.length);
  const statusLabel = running ? "Running" : timeSeconds > 0 ? "Paused" : "Standby";

  return (
    <div
      className="pointer-events-auto rounded-lg border border-line/80 bg-void/80 px-3 py-2 backdrop-blur-md"
      title={`Fixed ${fixedStepSeconds} s step · ${stepsExecuted.toLocaleString("en-US")} steps executed · elapsed ${formatElapsedSeconds(timeSeconds)}`}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            running ? "bg-signal" : timeSeconds > 0 ? "bg-warn" : "bg-ink-faint",
          )}
        />
        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
          {statusLabel}
        </span>
        <span className="rounded border border-accent/25 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] leading-none text-accent-strong">
          {formatSpeedMultiplier(speedMultiplier)}
        </span>
      </div>

      <div className="mt-1.5 font-mono text-[13px] leading-none tabular-nums tracking-tight text-ink">
        {formatUtcTimestamp(epochUnixSeconds + timeSeconds)}
      </div>

      <div className="mt-2 flex items-center gap-2 text-[10px] leading-none text-ink-faint">
        <span>
          <span className="font-mono text-ink-muted">{satelliteCount}</span> satellites
        </span>
        <span aria-hidden="true">·</span>
        <span className="hidden sm:inline">
          <span className="font-mono text-ink-muted">{stationCount}</span> stations
        </span>
        <span aria-hidden="true" className="hidden sm:inline">
          ·
        </span>
        <span>
          <span className="font-mono text-ink-muted">{activeLinkCount}</span> links
        </span>
        {disruptionCount > 0 ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-warn">{disruptionCount} active</span>
          </>
        ) : null}
      </div>
    </div>
  );
}
