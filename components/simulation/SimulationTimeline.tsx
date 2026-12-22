"use client";

import { useMemo } from "react";
import { useSimulationStore } from "@/store/simulationStore";
import { formatElapsedSeconds, formatTimelineValue } from "@/lib/format/time";
import type { SimulationEventSource } from "@/types/simulation";
import { cn } from "@/lib/utils/cn";

const TICK_SEGMENTS = 5;
const MIN_SPAN_SECONDS = 60;

const TICK_INTERVALS_SECONDS = [
  5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800,
  1_209_600, 2_592_000,
] as const;

const MARKER_COLORS: Record<SimulationEventSource, string> = {
  user: "#38bdf8",
  scenario: "#fbbf24",
  automatic: "#f87171",
};

/**
 * Pick a readable tick interval and window end for the elapsed time.
 * The window always shows T+0 at the left and rescales as time grows.
 */
export function computeTimelineScale(elapsedSeconds: number): {
  intervalSeconds: number;
  endSeconds: number;
} {
  const span = Math.max(elapsedSeconds, MIN_SPAN_SECONDS);
  let intervalSeconds: number = TICK_INTERVALS_SECONDS[TICK_INTERVALS_SECONDS.length - 1] ?? 2_592_000;
  for (const candidate of TICK_INTERVALS_SECONDS) {
    if (span / candidate <= TICK_SEGMENTS - 0.5) {
      intervalSeconds = candidate;
      break;
    }
  }
  return { intervalSeconds, endSeconds: intervalSeconds * TICK_SEGMENTS };
}

/**
 * Live session timeline: a rescaled ruler from T+0 to the current simulation
 * time with non-interactive event markers from the deterministic event
 * history. Historical scrubbing is intentionally not offered because the
 * engine does not reconstruct past states. Reset the run to observe it again.
 */
export function SimulationTimeline() {
  const timeSeconds = useSimulationStore((state) => state.clockState.timeSeconds);
  const fixedStepSeconds = useSimulationStore((state) => state.clockState.fixedStepSeconds);
  const eventHistory = useSimulationStore((state) => state.simulationState.eventHistory);

  const { intervalSeconds, endSeconds } = useMemo(() => computeTimelineScale(timeSeconds), [timeSeconds]);
  const ticks = useMemo(
    () => Array.from({ length: TICK_SEGMENTS + 1 }, (_, index) => index * intervalSeconds),
    [intervalSeconds],
  );

  const playheadPercent = Math.min(100, Math.max(0, (timeSeconds / endSeconds) * 100));
  const markers = useMemo(
    () =>
      eventHistory.map((record) => ({
        id: record.id,
        description: record.description,
        source: record.source,
        label: `${formatElapsedSeconds(record.occurredAtSimSeconds)} · ${record.description}`,
        leftPercent: Math.min(100, Math.max(0, (record.occurredAtSimSeconds / endSeconds) * 100)),
      })),
    [eventHistory, endSeconds],
  );

  return (
    <div
      className="border-t border-line/70 px-3 py-2.5 sm:px-4"
      data-explain-id="timeline"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Timeline
          </span>
          <span className="font-mono text-[11px] leading-none tabular-nums text-ink-muted">
            {formatElapsedSeconds(timeSeconds)}
          </span>
          <span className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            live · {markers.length} {markers.length === 1 ? "event" : "events"}
          </span>
        </div>
        <span className="hidden font-mono text-[10px] uppercase tracking-wider text-ink-faint sm:inline">
          Fixed step · {fixedStepSeconds} s · no historical scrubbing
        </span>
      </div>

      <div
        role="img"
        aria-label={`Live timeline at ${formatElapsedSeconds(timeSeconds)} with ${markers.length} recorded event markers. Events apply once at their simulation time; earlier states are not reconstructed.`}
        className="relative mt-2 h-8 select-none"
      >
        <div aria-hidden="true" className="absolute inset-x-0 top-2 h-px bg-line" />

        {ticks.map((tick, index) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute top-0 h-full"
            style={{ left: `${(index / TICK_SEGMENTS) * 100}%` }}
          >
            <span
              className={cn(
                "absolute top-[5px] h-2 w-px bg-line-strong",
                index === TICK_SEGMENTS && "-translate-x-full",
              )}
            />
            <span
              className={cn(
                "absolute top-4 whitespace-nowrap font-mono text-[9px] leading-none tabular-nums text-ink-faint",
                index === TICK_SEGMENTS
                  ? "-translate-x-full"
                  : index === 0
                    ? "translate-x-0"
                    : "-translate-x-1/2",
              )}
            >
              {formatTimelineValue(tick)}
            </span>
          </div>
        ))}

        {markers.map((marker) => (
          <span
            key={marker.id}
            aria-hidden="true"
            title={marker.label}
            className="absolute top-[2px] h-2.5 w-[3px] -translate-x-1/2 rounded-[1px]"
            style={{ left: `${marker.leftPercent}%`, backgroundColor: MARKER_COLORS[marker.source] }}
          />
        ))}

        <div
          aria-hidden="true"
          className="absolute top-1 h-3 w-px bg-accent transition-[left] duration-100 ease-linear motion-reduce:transition-none"
          style={{ left: `${playheadPercent}%` }}
        >
          <span className="absolute -left-[2.5px] -top-0.5 h-1.5 w-1.5 rotate-45 rounded-[1px] bg-accent shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
        </div>
      </div>
    </div>
  );
}
