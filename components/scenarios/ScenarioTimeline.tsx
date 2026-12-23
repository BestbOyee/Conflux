"use client";

import { useMemo } from "react";
import { Clock3 } from "lucide-react";
import { describeEnvironmentalEffect } from "@/lib/simulation/environment/effects";
import {
  resolveScheduledEventDueTime,
  scenarioScheduleEventId,
} from "@/lib/simulation/environment/scenarioRun";
import { formatElapsedSeconds } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useSimulationStore } from "@/store/simulationStore";
import type { ScenarioEventDescriptor } from "@/types/simulation";

type EntryTone = "start" | "environment" | "disruption" | "recovery" | "intervention" | "completion" | "pending";

interface TimelineEntry {
  id: string;
  timeValue: number | null;
  timeLabel: string;
  title: string;
  detail?: string;
  tone: EntryTone;
  sourceLabel: string;
}

const TONE_STYLES: Record<EntryTone, string> = {
  start: "border-line-strong bg-white/[0.04] text-ink-muted",
  environment: "border-warn/30 bg-warn/[0.06] text-warn",
  disruption: "border-danger/30 bg-danger/[0.06] text-danger",
  recovery: "border-signal/30 bg-signal/[0.06] text-signal",
  intervention: "border-accent/30 bg-accent/[0.08] text-accent-strong",
  completion: "border-accent/40 bg-accent/10 text-accent-strong",
  pending: "border-line/60 bg-panel/25 text-ink-faint",
};

function triggerText(
  entry: { atSimSeconds?: number; afterEventId?: string; delaySeconds?: number; dependsOnEventIds?: string[] },
  scheduleLabels: ReadonlyMap<string, string>,
): string {
  if (entry.atSimSeconds !== undefined) {
    return `At ${formatElapsedSeconds(entry.atSimSeconds)}`;
  }
  if (entry.afterEventId !== undefined) {
    const parent = scheduleLabels.get(entry.afterEventId) ?? entry.afterEventId;
    return `After ${parent}${entry.delaySeconds !== undefined ? ` + ${formatElapsedSeconds(entry.delaySeconds)}` : ""}`;
  }
  return "Waiting on dependency";
}

function descriptorDescription(descriptor: ScenarioEventDescriptor): string | undefined {
  return descriptor.description;
}

/**
 * Event history timeline for the active advanced scenario. It shows scheduled
 * events, active effects, automatic recoveries, user interventions, and
 * completion in simulated time. It is not a scrubber: CONFLUX does not
 * reconstruct past states, so only recorded events and the live state appear.
 */
export function ScenarioTimeline() {
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const simulationState = useSimulationStore((state) => state.simulationState);
  const run = simulationState.scenarioRun;
  const advanced = activeScenario.advancedScenario;

  const entries = useMemo<TimelineEntry[]>(() => {
    if (run === null || advanced === undefined) return [];
    const historyById = new Map(simulationState.eventHistory.map((record) => [record.id, record]));
    const scheduleLabels = new Map(run.schedule.map((entry) => [entry.id, entry.label]));
    const items: TimelineEntry[] = [];

    items.push({
      id: "scenario-start",
      timeValue: 0,
      timeLabel: formatElapsedSeconds(0),
      title: "Scenario start",
      detail: activeScenario.description,
      tone: "start",
      sourceLabel: "Start",
    });

    const scheduledEventIds = new Set<string>();
    for (const entry of run.schedule) {
      const eventId = scenarioScheduleEventId(run.scenarioId, entry.id);
      scheduledEventIds.add(eventId);
      const record = historyById.get(eventId);
      const skipped = run.skippedScheduleIds.includes(entry.id);
      const dueTime = resolveScheduledEventDueTime(
        run.scenarioId,
        entry,
        run.schedule,
        simulationState.eventHistory,
      );
      if (record !== undefined) {
        items.push({
          id: eventId,
          timeValue: record.occurredAtSimSeconds,
          timeLabel: formatElapsedSeconds(record.occurredAtSimSeconds),
          title: entry.label,
          detail: entry.explanation ?? record.description,
          tone:
            entry.kind === "environment"
              ? "environment"
              : entry.kind === "recovery"
                ? "recovery"
                : entry.kind === "intervention"
                  ? "intervention"
                  : entry.kind === "checkpoint"
                    ? "start"
                    : "disruption",
          sourceLabel: "Scenario",
        });
      } else if (skipped) {
        items.push({
          id: eventId,
          timeValue: null,
          timeLabel: "Skipped",
          title: entry.label,
          detail: "Not fired because a required earlier event did not complete.",
          tone: "pending",
          sourceLabel: "Skipped",
        });
      } else {
        items.push({
          id: eventId,
          timeValue: dueTime,
          timeLabel: dueTime === null ? triggerText(entry, scheduleLabels) : formatElapsedSeconds(dueTime),
          title: entry.label,
          detail: entry.explanation ?? descriptorDescription(entry.event),
          tone: "pending",
          sourceLabel: "Scheduled",
        });
      }
    }

    for (const record of simulationState.eventHistory) {
      if (scheduledEventIds.has(record.id)) continue;
      if (record.eventType === "SCENARIO_COMPLETED") {
        items.push({
          id: record.id,
          timeValue: record.occurredAtSimSeconds,
          timeLabel: formatElapsedSeconds(record.occurredAtSimSeconds),
          title: "Scenario completed",
          detail: record.description,
          tone: "completion",
          sourceLabel: "Complete",
        });
      } else if (record.source === "user") {
        items.push({
          id: record.id,
          timeValue: record.occurredAtSimSeconds,
          timeLabel: formatElapsedSeconds(record.occurredAtSimSeconds),
          title: record.description,
          detail: `${record.eventType} · user intervention`,
          tone: "intervention",
          sourceLabel: "User",
        });
      } else if (record.eventType.endsWith("_ENDED")) {
        items.push({
          id: record.id,
          timeValue: record.occurredAtSimSeconds,
          timeLabel: formatElapsedSeconds(record.occurredAtSimSeconds),
          title: record.description,
          detail: record.directEffects[0],
          tone: "recovery",
          sourceLabel: "Auto",
        });
      } else {
        items.push({
          id: record.id,
          timeValue: record.occurredAtSimSeconds,
          timeLabel: formatElapsedSeconds(record.occurredAtSimSeconds),
          title: record.description,
          detail: record.eventType,
          tone: record.source === "automatic" ? "recovery" : "disruption",
          sourceLabel: record.source === "automatic" ? "Auto" : "Scenario",
        });
      }
    }

    if (run.recoveredToBaselineAtSimSeconds !== null) {
      items.push({
        id: "scenario-recovered",
        timeValue: run.recoveredToBaselineAtSimSeconds,
        timeLabel: formatElapsedSeconds(run.recoveredToBaselineAtSimSeconds),
        title: "Metrics returned to baseline",
        detail: "Operational nodes and unserved demand returned to their baseline values after the latest disruption.",
        tone: "recovery",
        sourceLabel: "Recovery",
      });
    }

    return items.sort((left, right) => {
      const leftTime = left.timeValue ?? Number.POSITIVE_INFINITY;
      const rightTime = right.timeValue ?? Number.POSITIVE_INFINITY;
      if (leftTime !== rightTime) return leftTime - rightTime;
      return left.id.localeCompare(right.id);
    });
  }, [activeScenario.description, advanced, run, simulationState.eventHistory]);

  if (run === null || advanced === undefined) return null;

  const activeEffects = simulationState.environmentalEffects;

  return (
    <div className="space-y-2.5" data-explain-id="scenario-timeline">
      {activeEffects.length > 0 ? (
        <div className="rounded-md border border-warn/30 bg-warn/[0.05] px-2.5 py-2">
          <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-warn">Active now</div>
          <ul className="mt-1 space-y-1">
            {activeEffects.map((effect) => (
              <li key={effect.id} className="text-[10px] leading-relaxed text-ink-muted">
                {describeEnvironmentalEffect(effect)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 text-[9px] text-ink-faint">
        <span className="inline-flex items-center gap-1">
          <Clock3 aria-hidden="true" className="h-3 w-3" />
          {formatElapsedSeconds(simulationState.simulationTimeSeconds)} / {formatElapsedSeconds(advanced.durationSimSeconds)}
        </span>
        <span>
          {run.firedScheduleIds.length}/{run.schedule.length} scheduled events fired
        </span>
      </div>

      <ol aria-label="Scenario event timeline" className="cf-scroll-region max-h-56 space-y-1 overflow-y-auto pr-1">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-start gap-2">
            <span className="w-[68px] shrink-0 pt-1 font-mono text-[9px] tabular-nums text-ink-faint">
              {entry.timeLabel}
            </span>
            <div className={cn("min-w-0 flex-1 rounded border px-2 py-1.5", TONE_STYLES[entry.tone])}>
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] font-medium leading-snug">{entry.title}</span>
                <span className="shrink-0 rounded border border-current/25 px-1 py-0.5 font-mono text-[8px] uppercase tracking-[0.05em] opacity-80">
                  {entry.sourceLabel}
                </span>
              </div>
              {entry.detail !== undefined ? (
                <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">{entry.detail}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <p className="text-[9px] leading-relaxed text-ink-faint">
        Event history on simulated time. The engine does not reconstruct past states, so this is
        not a scrubber.
      </p>
    </div>
  );
}
