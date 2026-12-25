"use client";

import { useMemo } from "react";
import { useSimulationStore } from "@/store/simulationStore";
import { getScenarioDurationSimSeconds } from "@/lib/scenarios/scenarioRegistry";
import { formatElapsedSeconds, formatTimelineValue } from "@/lib/format/time";
import type { SimulationEventSource } from "@/types/simulation";
import { cn } from "@/lib/utils/cn";

const TICK_SEGMENTS = 5;
const MIN_SPAN_SECONDS = 60;
/** Open-ended sandboxes expose at least a five-minute scrub range. */
const MIN_SCRUB_HORIZON_SECONDS = 300;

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
export function computeTimelineScale(horizonSeconds: number): {
  intervalSeconds: number;
  endSeconds: number;
} {
  const span = Math.max(horizonSeconds, MIN_SPAN_SECONDS);
  let intervalSeconds: number = TICK_INTERVALS_SECONDS[TICK_INTERVALS_SECONDS.length - 1] ?? 2_592_000;
  for (const candidate of TICK_INTERVALS_SECONDS) {
    if (span / candidate <= TICK_SEGMENTS) {
      intervalSeconds = candidate;
      break;
    }
  }
  const segmentCount = Math.max(1, Math.ceil(span / intervalSeconds - 1e-9));
  return { intervalSeconds, endSeconds: intervalSeconds * segmentCount };
}

/**
 * Compact live session timeline with event markers and a scrubber.
 * Scrubbing seeks the simulation clock and engine to the nearest fixed step;
 * links, outages, positions, metrics, and history update at that timestamp.
 */
export function SimulationTimeline() {
  const timeSeconds = useSimulationStore((state) => state.clockState.timeSeconds);
  const fixedStepSeconds = useSimulationStore((state) => state.clockState.fixedStepSeconds);
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const eventHistory = useSimulationStore((state) => state.simulationState.eventHistory);
  const seekTo = useSimulationStore((state) => state.seekTo);

  const scenarioDuration = getScenarioDurationSimSeconds(activeScenario);
  const horizonSeconds = Math.max(MIN_SCRUB_HORIZON_SECONDS, scenarioDuration ?? 0, timeSeconds);
  const { intervalSeconds, endSeconds } = useMemo(
    () => computeTimelineScale(horizonSeconds),
    [horizonSeconds],
  );
  const segmentCount = Math.max(1, Math.round(endSeconds / intervalSeconds));
  const ticks = useMemo(
    () => Array.from({ length: segmentCount + 1 }, (_, index) => index * intervalSeconds),
    [intervalSeconds, segmentCount],
  );

  const playheadPercent = Math.min(100, Math.max(0, (timeSeconds / endSeconds) * 100));
  const markers = useMemo(
    () =>
      eventHistory.map((record) => ({
        id: record.id,
        label: `${formatElapsedSeconds(record.occurredAtSimSeconds)} · ${record.description}`,
        source: record.source,
        leftPercent: Math.min(100, Math.max(0, (record.occurredAtSimSeconds / endSeconds) * 100)),
      })),
    [eventHistory, endSeconds],
  );

  return (
    <div
      className="border-t border-line/70 px-3 py-2 sm:px-4"
      data-explain-id="timeline"
    >
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
          Timeline
        </span>
        <span className="font-mono text-[11px] leading-none tabular-nums text-ink-muted">
          {formatElapsedSeconds(timeSeconds)}
        </span>
        <span className="ml-auto text-[10px] text-ink-faint">
          {markers.length} {markers.length === 1 ? "event" : "events"}
        </span>
      </div>

      <div className="relative mt-1.5 h-7 select-none rounded-sm focus-within:ring-1 focus-within:ring-accent/70 focus-within:ring-offset-2 focus-within:ring-offset-abyss">
        <div aria-hidden="true" className="absolute inset-x-0 top-2 h-px bg-line" />

        {ticks.map((tick, index) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute top-0 h-full"
            style={{ left: `${(index / segmentCount) * 100}%` }}
          >
            <span
              className={cn(
                "absolute top-[5px] h-2 w-px bg-line-strong",
                index === segmentCount && "-translate-x-full",
              )}
            />
            <span
              className={cn(
                "absolute top-4 whitespace-nowrap font-mono text-[9px] leading-none tabular-nums text-ink-faint",
                index % 2 === 0 ? "inline" : "hidden sm:inline",
                index === segmentCount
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
          className="absolute top-1 h-3 w-px bg-accent"
          style={{ left: `${playheadPercent}%` }}
        >
          <span className="absolute -left-[2.5px] -top-0.5 h-1.5 w-1.5 rotate-45 rounded-[1px] bg-accent" />
        </div>

        <input
          type="range"
          min={0}
          max={endSeconds}
          step={fixedStepSeconds}
          value={Math.min(timeSeconds, endSeconds)}
          onChange={(event) => seekTo(Number(event.currentTarget.value))}
          aria-label="Scrub simulation timeline"
          aria-valuetext={`T plus ${formatElapsedSeconds(timeSeconds)}`}
          title="Drag or use arrow keys to scrub simulation time"
          className="absolute inset-0 z-10 h-full w-full cursor-ew-resize appearance-none bg-transparent opacity-0"
        />
      </div>
    </div>
  );
}
