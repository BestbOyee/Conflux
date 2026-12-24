"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Plus, Trash2, XCircle } from "lucide-react";
import type { CoverageRegionId } from "@/types/analysis";
import {
  MISSION_CATEGORY_LABELS,
  MISSION_METRIC_METADATA,
  describeCondition,
  validateMissionDefinition,
} from "@/lib/operations/missions/Mission";
import { MISSION_TEMPLATES, createMissionFromTemplate, getMissionTemplate } from "@/lib/operations/missions/MissionTemplates";
import { evaluateAllMissions } from "@/lib/operations/missions/MissionEvaluator";
import { formatTimelineValue } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type { DemandPriority } from "@/types/network";
import type { MissionEvaluation, OperationsMission } from "@/types/operations";
import { EmptyNote, InlineNotice, SectionCard, StatusBadge, formatPercent, simClock } from "./ui";

const REGION_OPTIONS: CoverageRegionId[] = [
  "global",
  "north-america",
  "south-america",
  "europe",
  "africa",
  "asia",
  "oceania",
  "polar",
];

const PRIORITY_OPTIONS: DemandPriority[] = [
  "emergency",
  "critical-infrastructure",
  "navigation-timing",
  "scientific",
  "general",
];

function regionLabel(region: CoverageRegionId | null): string {
  if (region === null) return "None (global / no specific region)";
  return region
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatMetricValue(value: number | null, unit: string): string {
  if (value === null) return "unavailable";
  if (unit === "fraction") return formatPercent(value, 1);
  if (unit === "Mbps") return `${value.toFixed(0)} Mbps`;
  return `${value.toFixed(2)} ${unit}`;
}

export function MissionPanel() {
  const state = useSimulationStore((s) => s.simulationState);
  const createMission = useOperationsStore((s) => s.createMission);
  const removeMission = useOperationsStore((s) => s.removeMission);
  const selectEntity = useInterfaceStore((s) => s.selectEntity);
  const notify = useFeedbackStore((s) => s.notify);

  const operations = state.operations ?? null;
  const now = state.simulationTimeSeconds;
  const templates = MISSION_TEMPLATES;
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const template = getMissionTemplate(templateId) ?? templates[0] ?? null;
  const [name, setName] = useState(template?.name ?? "Operational mission");
  const [startOffsetHours, setStartOffsetHours] = useState("0");
  const [durationHours, setDurationHours] = useState(String((template?.durationSimSeconds ?? 6 * 3_600) / 3_600));
  const [region, setRegion] = useState<string>(template?.targetRegion ?? "global");
  const [capacityMbps, setCapacityMbps] = useState(String(template?.requiredCommunicationCapacityMbps ?? 100));
  const [priority, setPriority] = useState<DemandPriority>(template?.priority ?? "general");
  const [budgetUnits, setBudgetUnits] = useState(String(template?.resourceBudgetUnits ?? 500));
  const [assignedIds, setAssignedIds] = useState<string[]>([]);
  const [expandedMissionId, setExpandedMissionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handleTemplateChange = (nextId: string): void => {
    const next = getMissionTemplate(nextId);
    if (next === null) return;
    setTemplateId(nextId);
    setName(next.name);
    setDurationHours(String(next.durationSimSeconds / 3_600));
    setRegion(next.targetRegion ?? "global");
    setCapacityMbps(String(next.requiredCommunicationCapacityMbps));
    setPriority(next.priority);
    setBudgetUnits(String(next.resourceBudgetUnits));
    setAssignedIds([]);
    setFeedback(null);
  };

  const handleCreate = (): void => {
    if (operations === null) {
      setFeedback({ ok: false, message: "Start an operations run before creating a mission." });
      return;
    }
    if (template === null) {
      setFeedback({ ok: false, message: "Choose a mission template." });
      return;
    }
    if (name.trim().length === 0) {
      setFeedback({ ok: false, message: "Mission name is required." });
      return;
    }
    const duration = Number(durationHours) * 3_600;
    if (!Number.isFinite(duration) || duration <= 0) {
      setFeedback({ ok: false, message: "Mission duration must be greater than zero hours." });
      return;
    }
    const startAt = now + Math.max(0, Number(startOffsetHours) || 0) * 3_600;
    const baseId = `mission-${template.id.replace(/^template-/, "")}-${operations.missions.length + 1}`;
    let missionId = baseId;
    let suffix = 2;
    while (operations.missions.some((mission) => mission.id === missionId)) {
      missionId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    const mission = createMissionFromTemplate(template.id, {
      missionId,
      startAtSimSeconds: startAt,
      durationSimSeconds: duration,
      name: name.trim(),
      targetRegion: region === "global" || region === "none" ? (template.targetRegion === null ? null : "global") : (region as CoverageRegionId),
      requiredCommunicationCapacityMbps: Math.max(0, Number(capacityMbps) || 0),
      priority,
      resourceBudgetUnits: Math.max(0, Number(budgetUnits) || 0),
      assignedSatelliteIds: assignedIds,
      createdBy: "template",
    });
    if (mission === null) {
      setFeedback({ ok: false, message: "Mission template could not be applied." });
      return;
    }
    const validation = validateMissionDefinition(mission);
    if (!validation.valid) {
      setFeedback({ ok: false, message: validation.reason ?? "Mission configuration is invalid." });
      return;
    }
    const result = createMission(mission);
    if (!result.accepted) {
      setFeedback({ ok: false, message: result.reason ?? "Mission could not be created." });
      notify({ kind: "warning", message: "Mission rejected", detail: result.reason });
      return;
    }
    setFeedback({ ok: true, message: `Mission "${mission.name}" created. Select Evaluate to read live results.` });
    setExpandedMissionId(mission.id);
    useTutorialStore.getState().recordAction("create-mission");
    notify({
      kind: "success",
      message: "Mission created",
      detail: `${mission.name} · ${formatTimelineValue(duration)} · priority ${priority}.`,
    });
  };

  const handleRemove = (mission: OperationsMission): void => {
    const result = removeMission(mission.id);
    if (!result.accepted) {
      notify({ kind: "warning", message: "Could not remove mission", detail: result.reason });
      return;
    }
    if (expandedMissionId === mission.id) setExpandedMissionId(null);
    notify({ kind: "info", message: "Mission removed", detail: mission.name });
  };

  const handleEvaluate = (mission: OperationsMission): void => {
    setExpandedMissionId(mission.id);
    useTutorialStore.getState().recordAction("evaluate-mission");
  };

  const evaluated = useMemo(() => {
    const evaluations = evaluateAllMissions(state);
    return new Map<string, MissionEvaluation>(evaluations.map((evaluation) => [evaluation.missionId, evaluation]));
  }, [state]);

  const missions = operations?.missions ?? [];

  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        title="Mission Planner"
        subtitle="Define measurable objectives; success is calculated from simulation telemetry and current state, never from a completion click."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Template
            <select
              value={template?.id ?? ""}
              onChange={(event) => handleTemplateChange(event.target.value)}
              className="cf-input h-8 w-full text-[11px]"
            >
              {templates.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.letter}. {entry.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Mission name
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="cf-input h-8 w-full text-[11px]"
              maxLength={80}
            />
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Start in (simulated hours from now)
            <input
              type="number"
              min={0}
              step={0.25}
              value={startOffsetHours}
              onChange={(event) => setStartOffsetHours(event.target.value)}
              className="cf-input h-8 w-full text-[11px]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Duration (simulated hours)
            <input
              type="number"
              min={0.25}
              max={720}
              step={0.25}
              value={durationHours}
              onChange={(event) => setDurationHours(event.target.value)}
              className="cf-input h-8 w-full text-[11px]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Target region
            <select
              value={region}
              onChange={(event) => setRegion(event.target.value)}
              className="cf-input h-8 w-full text-[11px]"
            >
              <option value="global">Global</option>
              {REGION_OPTIONS.filter((entry) => entry !== "global").map((entry) => (
                <option key={entry} value={entry}>
                  {regionLabel(entry)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Priority
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value as DemandPriority)}
              className="cf-input h-8 w-full text-[11px]"
            >
              {PRIORITY_OPTIONS.map((entry) => (
                <option key={entry} value={entry}>
                  {entry.replace(/-/g, " ")}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvanced((value) => !value)}
          className="mt-2 inline-flex cursor-pointer items-center gap-1 text-[10px] text-ink-muted hover:text-ink"
          aria-expanded={showAdvanced}
        >
          {showAdvanced ? <ChevronUp aria-hidden="true" className="h-3 w-3" /> : <ChevronDown aria-hidden="true" className="h-3 w-3" />}
          Advanced configuration (capacity, budget, assigned satellites)
        </button>
        {showAdvanced ? (
          <div className="mt-2 grid gap-2 rounded-md border border-line bg-void/25 p-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
              Required communication capacity (Mbps)
              <input
                type="number"
                min={0}
                value={capacityMbps}
                onChange={(event) => setCapacityMbps(event.target.value)}
                className="cf-input h-8 w-full text-[11px]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
              Resource budget (illustrative units)
              <input
                type="number"
                min={0}
                value={budgetUnits}
                onChange={(event) => setBudgetUnits(event.target.value)}
                className="cf-input h-8 w-full text-[11px]"
              />
            </label>
            <div className="text-[10px] sm:col-span-2">
              <div className="mb-1 text-ink-faint">Assigned satellites (optional)</div>
              <div className="grid max-h-32 grid-cols-2 gap-1 overflow-y-auto pr-1 sm:grid-cols-3">
                {state.satellites.map((satellite) => {
                  const checked = assignedIds.includes(satellite.id);
                  return (
                    <label key={satellite.id} className="flex cursor-pointer items-center gap-1.5 rounded border border-line/70 px-1.5 py-1 text-[10px] text-ink-muted">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          setAssignedIds((current) =>
                            event.target.checked
                              ? [...new Set([...current, satellite.id])]
                              : current.filter((id) => id !== satellite.id),
                          )
                        }
                      />
                      <span className="truncate">{satellite.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {template !== null ? (
          <details className="mt-2 rounded-md border border-line bg-void/20 px-2.5 py-2 text-[10px]">
            <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
              Objectives, requirements, and conditions · {MISSION_CATEGORY_LABELS[template.category]}
            </summary>
            <div className="mt-2 flex flex-col gap-1.5 leading-relaxed text-ink-muted">
              <p>{template.description}</p>
              <ul className="list-disc pl-4">
                {template.objectives.map((objective) => (
                  <li key={objective}>{objective}</li>
                ))}
              </ul>
              <p>
                Requirements: {template.requiredOperationalSatellites} operational satellite(s),{" "}
                {template.requiredOperationalGroundStations} operational station(s),{" "}
                {template.requiredCommunicationCapacityMbps} Mbps required capacity,{" "}
                {regionLabel(template.targetRegion)}.
              </p>
              <div>
                <span className="font-semibold">Success conditions:</span>
                <ul className="list-disc pl-4">
                  {template.successConditions.map((condition) => (
                    <li key={condition.id}>{describeCondition(condition)}</li>
                  ))}
                </ul>
              </div>
              <div>
                <span className="font-semibold">Failure conditions:</span>
                <ul className="list-disc pl-4">
                  {template.failureConditions.map((condition) => (
                    <li key={condition.id}>{describeCondition(condition)}</li>
                  ))}
                </ul>
              </div>
              <ul className="list-disc pl-4 text-[9px] text-ink-faint">
                {template.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          </details>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleCreate} className="cf-btn cf-btn-primary h-8 text-[11px]">
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            Create mission
          </button>
          <span className="text-[9px] text-ink-faint">
            Mission rules validate name, duration, region, capacity, budget, and conditions before the engine accepts them.
          </span>
        </div>
        {feedback !== null ? (
          <div className="mt-2">
            <InlineNotice tone={feedback.ok ? "good" : "danger"}>{feedback.message}</InlineNotice>
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Active missions"
        subtitle={`${missions.length} mission(s) configured in this operations run. Status comes from real evaluation.`}
      >
        {missions.length === 0 ? (
          <EmptyNote>
            No missions yet. Choose a template above and create one. Mission evaluation starts after the mission window
            opens (or uses the live snapshot when the window includes the current simulated time).
          </EmptyNote>
        ) : (
          <ul className="flex flex-col gap-2">
            {missions.map((mission) => {
              const evaluation = evaluated.get(mission.id) ?? null;
              const expanded = expandedMissionId === mission.id;
              return (
                <li key={mission.id} className="rounded-md border border-line bg-void/25 p-2.5 text-[10px]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-ink">{mission.name}</span>
                        <span className="cf-badge cf-badge-inactive">{MISSION_CATEGORY_LABELS[mission.category]}</span>
                        <span className="cf-badge">{mission.priority}</span>
                        {evaluation !== null ? <StatusBadge status={evaluation.status} /> : null}
                      </div>
                      <p className="mt-1 text-ink-muted">
                        Window {simClock(mission.startAtSimSeconds)} → {simClock(mission.startAtSimSeconds + mission.durationSimSeconds)} ·{" "}
                        {regionLabel(mission.targetRegion)} · {mission.requiredCommunicationCapacityMbps} Mbps required ·
                        budget {mission.resourceBudgetUnits} units
                      </p>
                      <p className="mt-0.5 text-[9px] text-ink-faint">
                        id {mission.id} · {mission.assignedSatelliteIds.length} assigned satellite(s) · created by {mission.createdBy}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleEvaluate(mission)}
                        className="cf-btn cf-btn-primary h-7 text-[10px]"
                      >
                        {expanded ? "Re-evaluate" : "Evaluate"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          selectEntity(
                            mission.assignedSatelliteIds.length > 0
                              ? { kind: "satellite", id: mission.assignedSatelliteIds[0]! }
                              : null,
                          )
                        }
                        className="cf-btn h-7 text-[10px]"
                        title="Select an assigned satellite in the shared 3D viewport"
                        disabled={mission.assignedSatelliteIds.length === 0}
                      >
                        Focus asset
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(mission)}
                        aria-label={`Remove mission ${mission.name}`}
                        className="cf-btn h-7 px-2 text-[10px] text-ink-muted hover:border-danger/40 hover:text-danger"
                      >
                        <Trash2 aria-hidden="true" className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-[9px] text-ink-muted hover:text-ink">
                      Mission objectives and success / failure conditions
                    </summary>
                    <div className="mt-1.5 flex flex-col gap-1.5 text-ink-muted">
                      <ul className="list-disc pl-4">
                        {mission.objectives.map((objective) => (
                          <li key={objective}>{objective}</li>
                        ))}
                      </ul>
                      <div>
                        <span className="font-semibold">Success:</span>{" "}
                        {mission.successConditions
                          .map((condition) => `${MISSION_METRIC_METADATA[condition.metric].label} ${condition.operator} ${condition.threshold}`)
                          .join("; ")}
                      </div>
                      <div>
                        <span className="font-semibold">Failure:</span>{" "}
                        {mission.failureConditions.length === 0
                          ? "none"
                          : mission.failureConditions
                              .map((condition) => `${MISSION_METRIC_METADATA[condition.metric].label} ${condition.operator} ${condition.threshold}`)
                              .join("; ")}
                      </div>
                    </div>
                  </details>

                  {expanded ? (
                    evaluation === null ? (
                      <div className="mt-2">
                        <EmptyNote>Mission evaluation could not be computed.</EmptyNote>
                      </div>
                    ) : (
                      <div className="mt-2 rounded-md border border-line bg-panel/40 p-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-ink">Evaluation</span>
                          <StatusBadge status={evaluation.status} />
                          <span className="ml-auto font-mono text-[9px] tabular-nums text-ink-faint">
                            evaluated at {simClock(evaluation.evaluatedAtSimSeconds)}
                          </span>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-ink-muted">{evaluation.summary}</p>
                        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                          <MetricLine label="Objective completion" value={evaluation.objectiveCompletionFraction === null ? "not started" : formatPercent(evaluation.objectiveCompletionFraction)} />
                          <MetricLine label="Geographic coverage" value={formatMetricValue(evaluation.metrics.coverageFraction, "fraction")} />
                          <MetricLine label="Communication demand served" value={formatMetricValue(evaluation.metrics.demandServedFraction, "fraction")} />
                          <MetricLine label="Mission uptime" value={formatMetricValue(evaluation.metrics.missionUptimeFraction, "fraction")} />
                          <MetricLine label="Network availability" value={formatMetricValue(evaluation.metrics.networkAvailabilityFraction, "fraction")} />
                          <MetricLine label="Infrastructure availability" value={formatMetricValue(evaluation.metrics.infrastructureAvailabilityFraction, "fraction")} />
                          <MetricLine label="Minimum satellite power" value={formatMetricValue(evaluation.metrics.minimumSatellitePowerFraction, "fraction")} />
                          <MetricLine label="Average unserved demand" value={formatMetricValue(evaluation.metrics.averageUnservedDemandMbps, "Mbps")} />
                          <MetricLine label="Resource usage" value={`${evaluation.metrics.resourceUsageUnits.toFixed(0)} units`} />
                          <MetricLine label="Failed scheduled events" value={String(evaluation.metrics.failedScheduledEventCount)} />
                          <MetricLine label="Operational assets" value={`${evaluation.metrics.operationalSatelliteCount} sats · ${evaluation.metrics.operationalGroundStationCount} stations`} />
                          <MetricLine label="Telemetry samples in window" value={`${evaluation.windowSampleCount}${evaluation.usedLiveState ? " · live snapshot" : ""}`} />
                        </div>

                        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                          <div>
                            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Success conditions</div>
                            <ul className="mt-1 flex flex-col gap-1">
                              {evaluation.successConditions.map((condition) => (
                                <ConditionRow key={condition.conditionId} condition={condition} />
                              ))}
                            </ul>
                          </div>
                          <div>
                            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Failure conditions</div>
                            {evaluation.failureConditions.length === 0 ? (
                              <p className="mt-1 text-[10px] text-ink-faint">No failure conditions defined.</p>
                            ) : (
                              <ul className="mt-1 flex flex-col gap-1">
                                {evaluation.failureConditions.map((condition) => (
                                  <ConditionRow key={condition.conditionId} condition={condition} invert />
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                        {evaluation.unmetSuccessConditionIds.length > 0 ? (
                          <div className="mt-2">
                            <InlineNotice tone="warn">
                              Unmet success conditions: {evaluation.unmetSuccessConditionIds.join(", ")}. Measured values are
                              from the mission window telemetry.
                            </InlineNotice>
                          </div>
                        ) : null}
                        {evaluation.triggeredFailureConditionIds.length > 0 ? (
                          <div className="mt-2">
                            <InlineNotice tone="danger">
                              Triggered failure conditions: {evaluation.triggeredFailureConditionIds.join(", ")}.
                            </InlineNotice>
                          </div>
                        ) : null}
                        <details className="mt-2">
                          <summary className="cursor-pointer text-[9px] text-ink-muted hover:text-ink">Evaluation method and limitations</summary>
                          <ul className="mt-1 list-disc pl-4 text-[9px] leading-relaxed text-ink-faint">
                            {evaluation.limitations.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </details>
                      </div>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

function MetricLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 rounded border border-line/70 bg-void/20 px-2 py-1">
      <span className="text-ink-faint">{label}</span>
      <span className="font-mono text-[10px] tabular-nums text-ink">{value}</span>
    </div>
  );
}

function ConditionRow({
  condition,
  invert = false,
}: {
  condition: MissionEvaluation["successConditions"][number];
  invert?: boolean;
}) {
  const met = condition.met;
  const good = invert ? met !== true : met === true;
  const bad = invert ? met === true : met === false;
  return (
    <li className={cn("rounded border px-2 py-1.5", good ? "border-signal/30 bg-signal/[0.04]" : bad ? "border-danger/30 bg-danger/[0.04]" : "border-line/70 bg-void/20")}>
      <div className="flex items-start gap-1.5">
        {good ? (
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-signal" />
        ) : bad ? (
          <XCircle aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-danger" />
        ) : (
          <span aria-hidden="true" className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-faint" />
        )}
        <div className="min-w-0">
          <div className="text-ink">{condition.label}</div>
          <div className="text-[9px] text-ink-faint">
            {condition.operator === "<" || condition.operator === "<=" ? "observed " : "observed "}
            {formatMetricValue(condition.observedValue, condition.unit)} · threshold {condition.operator}{" "}
            {formatMetricValue(condition.threshold, condition.unit)} · {met === null ? "not yet measurable" : met ? (invert ? "triggered" : "met") : invert ? "not triggered" : "not met"}
          </div>
        </div>
      </div>
    </li>
  );
}
