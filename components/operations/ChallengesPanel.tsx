"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Play, XCircle } from "lucide-react";
import {
  OPERATIONS_CHALLENGE_DEFINITIONS,
  evaluateOperationsChallenge,
} from "@/lib/operations/challenges/operationsChallenges";
import { formatTimelineValue } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationsChallengeDefinition } from "@/types/operations";
import { EmptyNote, SectionCard, StatusBadge, formatPercent, simClock } from "./ui";

function criterionValue(value: number | null, unit: string): string {
  if (value === null) return "unavailable";
  if (unit === "fraction") return formatPercent(value, 1);
  if (unit === "Mbps") return `${value.toFixed(0)} Mbps`;
  return `${value.toFixed(2)} ${unit}`;
}

export function ChallengesPanel() {
  const state = useSimulationStore((s) => s.simulationState);
  const loadScenario = useSimulationStore((s) => s.loadScenario);
  const selectEntity = useInterfaceStore((s) => s.selectEntity);
  const notify = useFeedbackStore((s) => s.notify);

  const [openId, setOpenId] = useState<string | null>(null);
  const [showHints, setShowHints] = useState<string | null>(null);
  const [pendingLoad, setPendingLoad] = useState<OperationsChallengeDefinition | null>(null);

  const operations = state.operations ?? null;
  const activeChallengeId = operations?.challengeId ?? null;
  const evaluation = useMemo(
    () => (activeChallengeId === null ? null : evaluateOperationsChallenge(state, activeChallengeId)),
    [state, activeChallengeId],
  );

  const handleLoad = (definition: OperationsChallengeDefinition): void => {
    loadScenario(definition.scenarioId);
    selectEntity(null);
    setPendingLoad(null);
    setOpenId(definition.id);
    notify({
      kind: "info",
      message: `Loaded: ${definition.title}`,
      detail: "Initial scenario conditions restored. Operations events and telemetry restart from T+00:00:00.",
    });
  };

  const severityRank = (definition: OperationsChallengeDefinition): boolean =>
    definition.id === activeChallengeId;

  const sorted = [...OPERATIONS_CHALLENGE_DEFINITIONS].sort(
    (left, right) => Number(severityRank(right)) - Number(severityRank(left)),
  );

  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        title="Operations challenges"
        subtitle="Four guided operational challenges using the real simulation engine, network calculations, and telemetry evaluation."
        right={
          operations !== null ? (
            <span className="cf-badge">
              {operations.completed ? "run finished" : `ends ${formatTimelineValue(Math.max(0, operations.durationSimSeconds - state.simulationTimeSeconds))}`}
            </span>
          ) : null
        }
      >
        {activeChallengeId === null ? (
          <EmptyNote>
            No operations challenge is active in the current scenario. Load a challenge below; it restores the
            challenge baseline, starts an operations run with its scheduled scenario events, and keeps all existing
            experiments and saved designs untouched.
          </EmptyNote>
        ) : evaluation !== null ? (
          <div className="rounded-md border border-accent/35 bg-accent/[0.05] p-2.5 text-[10px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="cf-badge cf-badge-selected">Active challenge</span>
              <span className="font-medium text-ink">{evaluation.title}</span>
              <StatusBadge status={evaluation.completed ? "completed" : evaluation.finished ? "failed" : "active"} />
              <span className="ml-auto font-mono text-[9px] tabular-nums text-ink-faint">
                {evaluation.metCount}/{evaluation.totalCount} criteria · evaluated {simClock(evaluation.evaluatedAtSimSeconds)}
              </span>
            </div>
            <p className="mt-1.5 leading-relaxed text-ink-muted">{evaluation.summary}</p>
            <ul className="mt-2 flex flex-col gap-1">
              {evaluation.criteria.map((criterion) => (
                <li
                  key={criterion.criterionId}
                  className={cn(
                    "rounded border px-2 py-1.5",
                    criterion.met
                      ? "border-signal/30 bg-signal/[0.04]"
                      : evaluation.finished
                        ? "border-danger/30 bg-danger/[0.04]"
                        : "border-line/70 bg-void/20",
                  )}
                >
                  <div className="flex items-start gap-1.5">
                    {criterion.met ? (
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-signal" />
                    ) : (
                      <XCircle aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-ink-faint" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-ink">{criterion.label}</span>
                        <span className="cf-badge cf-badge-inactive">{criterion.met ? "met" : evaluation.finished ? "not met" : "in progress"}</span>
                      </div>
                      <div className="mt-0.5 text-[9px] text-ink-muted">{criterion.explanation}</div>
                      <div className="mt-0.5 font-mono text-[9px] text-ink-faint">
                        observed {criterionValue(criterion.observedValue, criterion.unit)} · criterion {criterion.operator}{" "}
                        {criterionValue(criterion.threshold, criterion.unit)}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {evaluation.finished ? (
              <div className="mt-2 rounded border border-line bg-void/30 p-2 leading-relaxed text-ink-muted">
                <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                  Post-challenge explanation
                </div>
                <p className="mt-1">{evaluation.debrief}</p>
              </div>
            ) : (
              <p className="mt-2 text-[9px] text-ink-faint">
                Criteria are final when the operational period ends and the clock auto-pauses. Progress above is
                evaluated from recorded telemetry at the current simulated time.
              </p>
            )}
          </div>
        ) : null}
      </SectionCard>

      {sorted.map((definition) => {
        const isActive = definition.id === activeChallengeId;
        const expanded = openId === definition.id || isActive;
        return (
          <SectionCard
            key={definition.id}
            title={definition.title}
            subtitle={definition.tagline}
            right={
              <div className="flex items-center gap-1.5">
                <span className="cf-badge cf-badge-inactive">{definition.difficulty}</span>
                <span className="cf-badge">{definition.estimatedMinutes} min</span>
                {isActive ? <StatusBadge status="active" /> : null}
              </div>
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOpenId(expanded && openId === definition.id ? null : definition.id)}
                className="cf-btn h-7 text-[10px]"
                aria-expanded={expanded}
              >
                {expanded ? <ChevronUp aria-hidden="true" className="h-3 w-3" /> : <ChevronDown aria-hidden="true" className="h-3 w-3" />}
                {expanded ? "Hide brief" : "Show brief"}
              </button>
              {!isActive ? (
                <button
                  type="button"
                  onClick={() => setPendingLoad(definition)}
                  className="cf-btn cf-btn-primary h-7 text-[10px]"
                >
                  <Play aria-hidden="true" className="h-3 w-3" />
                  Load challenge
                </button>
              ) : (
                <span className="text-[9px] text-ink-faint">Active in the current operations run.</span>
              )}
              <span className="font-mono text-[9px] text-ink-faint">scenario {definition.scenarioId}</span>
            </div>

            {expanded ? (
              <div className="mt-2.5 flex flex-col gap-2 text-[10px]">
                <div className="rounded border border-line/70 bg-void/25 p-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Objective</div>
                  <p className="mt-1 leading-relaxed text-ink">{definition.objective}</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded border border-line/70 bg-void/25 p-2">
                    <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Initial conditions</div>
                    <ul className="mt-1 list-disc pl-4 leading-relaxed text-ink-muted">
                      {definition.initialConditions.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded border border-line/70 bg-void/25 p-2">
                    <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Constraints</div>
                    <ul className="mt-1 list-disc pl-4 leading-relaxed text-ink-muted">
                      {definition.constraints.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="rounded border border-line/70 bg-void/25 p-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Completion criteria</div>
                  <ul className="mt-1 flex flex-col gap-1">
                    {definition.criteria.map((criterion) => (
                      <li key={criterion.id} className="flex flex-wrap items-baseline gap-1.5">
                        <span className="text-ink">{criterion.label}</span>
                        <span className="font-mono text-[9px] text-accent-strong">
                          {criterion.operator} {criterionValue(criterion.threshold, criterion.unit)}
                        </span>
                        <span className="text-[9px] text-ink-faint">{criterion.description}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setShowHints(showHints === definition.id ? null : definition.id)}
                    className="cf-btn h-7 text-[10px]"
                  >
                    {showHints === definition.id ? "Hide hints" : "Show hints"}
                  </button>
                  {showHints === definition.id ? (
                    <ul className="mt-1.5 list-disc rounded border border-line/70 bg-void/20 py-2 pl-6 pr-2 leading-relaxed text-ink-muted">
                      {definition.hints.map((hint) => (
                        <li key={hint}>{hint}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <div className="text-[9px] text-ink-faint">{definition.completionDescription}</div>
              </div>
            ) : null}
          </SectionCard>
        );
      })}

      <ConfirmDialog
        open={pendingLoad !== null}
        title={pendingLoad === null ? "Load challenge?" : `Load "${pendingLoad.title}"?`}
        description="This restores the challenge's initial infrastructure, clock, event history, operations schedule, telemetry, and missions. Any unsaved operational changes in the current run are discarded. Existing saved designs and Academy progress are not changed."
        confirmLabel="Load challenge"
        onConfirm={() => {
          if (pendingLoad !== null) handleLoad(pendingLoad);
        }}
        onCancel={() => setPendingLoad(null)}
      />
    </div>
  );
}
