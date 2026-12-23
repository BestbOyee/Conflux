"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChartNoAxesCombined,
  CheckCircle2,
  Circle,
  Clock3,
  Flag,
  Settings2,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import {
  buildScenarioPhaseComparison,
  buildScenarioResults,
  evaluateScenarioObjectives,
  type ScenarioResultsSummary,
} from "@/lib/scenarios/scenarioEvaluation";
import { MAX_GROUND_STATION_CAPACITY_MBPS, MAX_NODE_DEMAND_MBPS } from "@/lib/simulation/shared/constants";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { formatElapsedSeconds } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";
import type { ScenarioDefinition, ScenarioObjective } from "@/types/scenarios";
import type { SimulationState } from "@/types/simulation";
import { CongestionOverview } from "./CongestionOverview";
import { ScenarioTimeline } from "./ScenarioTimeline";

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint";
const INPUT_CLASS =
  "h-7 w-full min-w-0 rounded border border-line bg-void/60 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50";
const BUTTON_CLASS =
  "inline-flex h-7 cursor-pointer items-center justify-center rounded border px-2 text-[10px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40";

const CONCEPT_IDS_BY_SCENARIO: Record<string, string[]> = {
  "advanced-solar-storm": ["space-weather", "redundancy"],
  "advanced-comms-crisis": ["demand-surge", "communication-interference", "bottlenecks"],
  "advanced-congested-orbit": ["orbital-congestion"],
  "advanced-compound-failure": ["demand-surge", "cascading-failures", "bottlenecks"],
};

function formatObjectiveValue(objective: ScenarioObjective, value: number | null): string {
  if (value === null) return "—";
  if (objective.unit === "fraction") return `${(value * 100).toFixed(0)}%`;
  if (objective.unit === "Mbps") return `${value.toFixed(0)} Mbps`;
  if (objective.unit === "density") return `${value.toFixed(3)} /bn km³`;
  if (objective.metric === "minimumSatellitePowerWh") return `${value.toFixed(0)} Wh`;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function objectiveStatusText(
  objective: ScenarioObjective,
  value: number | null,
): string {
  const unit =
    objective.unit === "density"
      ? " /bn km³"
      : objective.unit === "Mbps"
        ? " Mbps"
        : objective.metric === "minimumSatellitePowerWh"
          ? " Wh"
          : "";
  return `Current ${formatObjectiveValue(objective, value)} · target ${objective.operator} ${objective.threshold}${unit}`;
}

function formatMbpsValue(value: number | null | undefined): string {
  return value === null || value === undefined ? "Not measurable" : `${value.toFixed(0)} Mbps`;
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="shrink-0 text-ink-faint">{label}</dt>
      <dd className="text-right font-mono text-[10px] text-ink-muted">{value}</dd>
    </div>
  );
}

function ResultsSummaryContent({ results }: { results: ScenarioResultsSummary }) {
  const initial = results.initialMetrics;
  const final = results.finalMetrics;
  const statusAchieved = results.objectives.status === "achieved";
  const statusFailed = results.objectives.failureTriggered;
  return (
    <div className="space-y-3 text-[10px]" data-explain-id="scenario-results">
      <div
        className={cn(
          "rounded-md border px-2.5 py-2",
          statusFailed
            ? "border-danger/35 bg-danger/[0.06] text-danger"
            : statusAchieved
              ? "border-signal/30 bg-signal/[0.06] text-signal"
              : "border-warn/30 bg-warn/[0.06] text-warn",
        )}
      >
        <div className="font-medium">
          {statusFailed
            ? "Failure condition met"
            : statusAchieved
              ? "Objectives achieved"
              : "Objectives not achieved at completion"}
        </div>
        <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">
          Evaluated at scenario completion ({formatElapsedSeconds(results.completedAtSimSeconds ?? 0)})
          from recorded metrics and objective thresholds. No arbitrary success score is used.
        </p>
      </div>

      <dl className="space-y-1">
        <div className={SECTION_LABEL_CLASS}>Initial system condition</div>
        <MetricRow label="Operational satellites" value={initial ? `${initial.operationalSatellites}/${initial.totalSatellites}` : "—"} />
        <MetricRow label="Operational stations" value={initial ? `${initial.operationalGroundStations}/${initial.totalGroundStations}` : "—"} />
        <MetricRow label="Active links" value={initial ? String(initial.activeLinks) : "—"} />
        <MetricRow label="Ground-connected satellites" value={initial ? String(initial.groundReachableSatellites) : "—"} />
        <MetricRow label="Unserved demand" value={formatMbpsValue(initial?.unservedDemandMbps)} />
      </dl>

      <dl className="space-y-1 border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Major disruptions</div>
        {results.majorDisruptions.length === 0 ? (
          <p className="text-[9px] text-ink-faint">None recorded.</p>
        ) : (
          <ul className="list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
            {results.majorDisruptions.map((entry) => (
              <li key={entry.eventId}>
                {formatElapsedSeconds(entry.atSimSeconds)} — {entry.description}
              </li>
            ))}
          </ul>
        )}
      </dl>

      {results.userInterventions.length > 0 ? (
        <dl className="space-y-1 border-t border-line/60 pt-2">
          <div className={SECTION_LABEL_CLASS}>User interventions</div>
          <ul className="list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
            {results.userInterventions.map((entry) => (
              <li key={entry.eventId}>
                {formatElapsedSeconds(entry.atSimSeconds)} — {entry.description}
              </li>
            ))}
          </ul>
        </dl>
      ) : null}

      <dl className="space-y-1 border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Lowest observed performance</div>
        <MetricRow label="Lowest ground-connected satellites" value={results.lowestObserved.lowestGroundReachableSatellites === null ? "—" : String(results.lowestObserved.lowestGroundReachableSatellites)} />
        <MetricRow label="Lowest operational satellites" value={results.lowestObserved.lowestOperationalSatellites === null ? "—" : String(results.lowestObserved.lowestOperationalSatellites)} />
        <MetricRow label="Lowest active links" value={results.lowestObserved.lowestActiveLinks === null ? "—" : String(results.lowestObserved.lowestActiveLinks)} />
        <MetricRow label="Highest unserved demand" value={formatMbpsValue(results.lowestObserved.highestUnservedDemandMbps)} />
        <MetricRow label="Highest overloaded links" value={String(results.lowestObserved.highestOverloadedLinkCount)} />
        <MetricRow label="Highest connected components" value={String(results.lowestObserved.highestConnectedComponents)} />
      </dl>

      <dl className="space-y-1 border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Final system condition</div>
        <MetricRow label="Operational satellites" value={final ? `${final.operationalSatellites}/${final.totalSatellites}` : "—"} />
        <MetricRow label="Operational stations" value={final ? `${final.operationalGroundStations}/${final.totalGroundStations}` : "—"} />
        <MetricRow label="Active links" value={final ? String(final.activeLinks) : "—"} />
        <MetricRow label="Ground-connected satellites" value={final ? String(final.groundReachableSatellites) : "—"} />
        <MetricRow label="Unserved demand" value={formatMbpsValue(results.unservedDemand.finalMbps)} />
      </dl>

      <dl className="space-y-1 border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Unserved communication demand</div>
        <MetricRow label="Baseline" value={formatMbpsValue(results.unservedDemand.baselineMbps)} />
        <MetricRow label="Highest observed" value={formatMbpsValue(results.unservedDemand.highestObservedMbps)} />
        <MetricRow label="Final" value={formatMbpsValue(results.unservedDemand.finalMbps)} />
      </dl>

      <dl className="space-y-1 border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Disconnected infrastructure</div>
        <MetricRow label="Satellites without ground connection" value={String(results.disconnectedInfrastructure.satellitesWithoutGroundConnection)} />
        <MetricRow label="Isolated nodes" value={String(results.disconnectedInfrastructure.isolatedNodes)} />
        <MetricRow label="Connected components" value={String(results.disconnectedInfrastructure.connectedComponents)} />
      </dl>

      <dl className="space-y-1 border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Recovery performance</div>
        <MetricRow label="Latest scenario disruption" value={results.recovery.lastDisruptionAtSimSeconds === null ? "None" : formatElapsedSeconds(results.recovery.lastDisruptionAtSimSeconds)} />
        <MetricRow label="Returned to baseline" value={results.recovery.recoveredAtSimSeconds === null ? "Not recorded" : formatElapsedSeconds(results.recovery.recoveredAtSimSeconds)} />
        <MetricRow label="Recovery duration" value={results.recovery.recoverySeconds === null ? "—" : `${results.recovery.recoverySeconds.toFixed(0)} s`} />
      </dl>

      <dl className="space-y-1 border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Important bottlenecks</div>
        {results.importantBottlenecks === null ? (
          <p className="text-[9px] text-ink-faint">Not measurable.</p>
        ) : (
          <>
            {results.importantBottlenecks.criticalNodes.length === 0 ? (
              <p className="text-[9px] text-ink-faint">No critical node ranking available.</p>
            ) : (
              results.importantBottlenecks.criticalNodes.map((entry) => (
                <MetricRow
                  key={entry.key}
                  label={entry.name}
                  value={`criticality ${entry.criticalityScore.toFixed(2)}`}
                />
              ))
            )}
            {results.importantBottlenecks.overloadedLinks.map((entry) => (
              <MetricRow
                key={entry.linkId}
                label={entry.label}
                value={`unserved ${entry.unservedDemandMbps.toFixed(0)} Mbps`}
              />
            ))}
          </>
        )}
      </dl>

      <div className="border-t border-line/60 pt-2">
        <div className={SECTION_LABEL_CLASS}>Criteria used</div>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-faint">
          {results.objectives.criteriaExplanation.map((criterion) => (
            <li key={criterion}>{criterion}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ScenarioResultsSection({
  state,
  scenario,
}: {
  state: SimulationState;
  scenario: ScenarioDefinition;
}) {
  const [results] = useState<ScenarioResultsSummary | null>(() => buildScenarioResults(state, scenario));
  if (results === null) return null;
  const metCount = results.objectives.objectives.filter((entry) => entry.met === true).length;
  return (
    <Collapsible
      title="Results summary"
      description={`${metCount}/${results.objectives.objectives.length} objectives met · final and observed conditions`}
      defaultOpen
      className="rounded-md border border-line/70 bg-void/25 p-2.5"
    >
      <ResultsSummaryContent results={results} />
    </Collapsible>
  );
}

/**
 * Phase 7 scenario panel for advanced multi-stage scenarios. Content is driven
 * by the active scenario definition and live engine state; no scenario logic
 * is hardcoded here. Interventions call real store actions so they are
 * recorded as typed user events.
 */
export function ScenarioPanel() {
  const router = useRouter();
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const state = useSimulationStore((state) => state.simulationState);
  const enableSatellite = useSimulationStore((state) => state.enableSatellite);
  const restoreSatellitePower = useSimulationStore((state) => state.restoreSatellitePower);
  const enableGroundStation = useSimulationStore((state) => state.enableGroundStation);
  const updateGroundStation = useSimulationStore((state) => state.updateGroundStation);
  const setDemand = useSimulationStore((state) => state.setDemand);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setAnalyticsTab = useAnalyticsStore((state) => state.setActiveTab);
  const notify = useFeedbackStore((state) => state.notify);

  const [capacityStationId, setCapacityStationId] = useState("");
  const [capacityInput, setCapacityInput] = useState("");
  const [demandNodeKey, setDemandNodeKey] = useState("");
  const [demandInput, setDemandInput] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; message: string } | null>(null);

  const advanced = activeScenario.advancedScenario;
  const run = state.scenarioRun;
  if (advanced === undefined || run === null) {
    return null;
  }

  const evaluation = evaluateScenarioObjectives(state, advanced);
  const metCount = evaluation.objectives.filter((entry) => entry.met === true).length;
  const offlineSatellites = state.satellites.filter((satellite) => satellite.status === "offline");
  const offlineStations = state.groundStations.filter((station) => station.status === "offline");
  const hasOfflineInfrastructure = offlineSatellites.length > 0 || offlineStations.length > 0;
  const phaseComparison = buildScenarioPhaseComparison({
    baselineMetrics: state.baselineMetrics,
    metrics: state.metrics,
    scenarioRun: run,
  });

  const activeStation =
    state.groundStations.find((station) => station.id === capacityStationId) ??
    state.groundStations[0];
  const parsedCapacity = capacityInput.trim() === "" ? Number.NaN : Number(capacityInput);
  const capacityValid =
    activeStation !== undefined &&
    Number.isFinite(parsedCapacity) &&
    parsedCapacity > 0 &&
    parsedCapacity <= MAX_GROUND_STATION_CAPACITY_MBPS;

  const demandOptions = [
    ...state.satellites.map((satellite) => ({
      key: nodeKey({ kind: "satellite", id: satellite.id }),
      label: `${satellite.name} · satellite`,
    })),
    ...state.groundStations.map((station) => ({
      key: nodeKey({ kind: "ground-station", id: station.id }),
      label: `${station.name} · ground station`,
    })),
  ];
  const activeDemandKey = demandOptions.some((option) => option.key === demandNodeKey)
    ? demandNodeKey
    : (demandOptions[0]?.key ?? "");
  const parsedDemand = demandInput.trim() === "" ? Number.NaN : Number(demandInput);
  const demandValid =
    activeDemandKey !== "" &&
    Number.isFinite(parsedDemand) &&
    parsedDemand >= 0 &&
    parsedDemand <= MAX_NODE_DEMAND_MBPS;

  const report = (outcome: SimulationEventOutcome, success: string): void => {
    if (outcome.accepted) {
      setFeedback({ tone: "ok", message: success });
      notify({ kind: "success", message: success, detail: "Recorded as a user intervention event." });
    } else {
      setFeedback({ tone: "error", message: `Rejected: ${outcome.reason}` });
      notify({ kind: "error", message: "Intervention rejected.", detail: outcome.reason });
    }
  };

  const restoreSatellite = (satelliteId: string): void => {
    const satellite = state.satellites.find((entry) => entry.id === satelliteId);
    if (satellite === undefined) return;
    const powerDepleted =
      state.activeDisruptions.some(
        (entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id,
      ) || satellite.currentPowerWh <= satellite.operationalPowerThresholdWh;
    report(
      powerDepleted ? restoreSatellitePower(satellite.id) : enableSatellite(satellite.id),
      powerDepleted ? `${satellite.name} power restored.` : `${satellite.name} restored.`,
    );
  };

  const statusLabel =
    evaluation.status === "achieved"
      ? "Objectives achieved"
      : evaluation.status === "failed"
        ? "Failure condition met"
        : evaluation.status === "not-achieved"
          ? "Objectives not achieved"
          : "In progress";
  const statusClass =
    evaluation.status === "achieved"
      ? "border-signal/30 bg-signal/10 text-signal"
      : evaluation.status === "failed"
        ? "border-danger/35 bg-danger/10 text-danger"
        : evaluation.status === "not-achieved"
          ? "border-warn/35 bg-warn/10 text-warn"
          : "border-line bg-panel/40 text-ink-muted";

  const conceptIds = CONCEPT_IDS_BY_SCENARIO[activeScenario.id] ?? [];

  const openCompare = (): void => {
    setAnalyticsTab("compare");
    setWorkspaceMode("analysis");
    router.push("/analytics");
  };

  return (
    <section
      className="border-b border-line px-4 py-3"
      aria-label="Advanced scenario"
      data-explain-id="scenario-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Flag aria-hidden="true" className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
          <h3 className={SECTION_LABEL_CLASS}>Scenario</h3>
          <ExplanationButton explanationId="advanced-scenarios" />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[9px] text-ink-muted">
            {advanced.difficulty}
          </span>
          <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[9px]", statusClass)}>
            {statusLabel}
          </span>
        </div>
      </div>

      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">{advanced.whatIsHappening}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[9px] text-ink-faint">
        <span className="inline-flex items-center gap-1">
          <Clock3 aria-hidden="true" className="h-3 w-3" />
          {formatElapsedSeconds(state.simulationTimeSeconds)} / {formatElapsedSeconds(advanced.durationSimSeconds)}
        </span>
        <span>· ~{advanced.estimatedMinutes} min</span>
        {run.completed ? <span className="text-signal">· completed</span> : null}
      </div>

      <div className="mt-2.5 space-y-2">
        <Collapsible
          title="Objectives & progress"
          description={`${metCount}/${evaluation.objectives.length} objective${evaluation.objectives.length === 1 ? "" : "s"} currently met`}
          defaultOpen
          className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2"
        >
          <ul className="space-y-1.5">
            {evaluation.objectives.map((entry) => (
              <li key={entry.objective.id} className="flex items-start gap-1.5">
                {entry.met === true ? (
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-signal" />
                ) : (
                  <Circle aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-ink-faint" />
                )}
                <div className="min-w-0">
                  <div className={cn("text-[10px] font-medium leading-snug", entry.met === true ? "text-ink" : "text-ink-muted")}>
                    {entry.objective.label}
                  </div>
                  <div className="mt-0.5 text-[9px] leading-snug text-ink-faint">
                    {objectiveStatusText(entry.objective, entry.currentValue)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {evaluation.failureConditions.length > 0 ? (
            <div className="mt-2 border-t border-line/60 pt-1.5">
              {evaluation.failureTriggered ? (
                <div className="flex items-start gap-1.5 text-[10px] text-danger">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>
                    Failure condition met:{" "}
                    {evaluation.failureConditions
                      .filter((entry) => entry.met === true)
                      .map((entry) => entry.objective.label)
                      .join("; ")}
                  </span>
                </div>
              ) : null}
              <div className="text-[9px] leading-relaxed text-ink-faint">
                Failure checks:{" "}
                {evaluation.failureConditions
                  .map((entry) => `${entry.objective.label} (${entry.objective.metric} ${entry.objective.operator} ${entry.objective.threshold})`)
                  .join(" · ")}
              </div>
            </div>
          ) : null}
          <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
            {run.completed
              ? "Scenario complete. Objectives use the thresholds shown above; there is no arbitrary score."
              : `Objectives are evaluated at completion (${formatElapsedSeconds(advanced.durationSimSeconds)}). Current values update live.`}
          </p>
        </Collapsible>

        <Collapsible
          title="Event timeline"
          description="Scheduled events, active disruptions, recoveries, interventions"
          defaultOpen
          className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2"
        >
          <ScenarioTimeline />
        </Collapsible>

        {run.completed ? (
          <ScenarioResultsSection
            key={`${run.completedAtSimSeconds}-${state.eventHistory.length}`}
            state={state}
            scenario={activeScenario}
          />
        ) : null}

        <Collapsible
          key={hasOfflineInfrastructure ? "intervene-offline" : "intervene-clear"}
          title="Intervene"
          description={
            hasOfflineInfrastructure
              ? `${offlineSatellites.length + offlineStations.length} offline component(s) can be restored`
              : "Restore infrastructure, change capacity or demand, or redesign"
          }
          defaultOpen={hasOfflineInfrastructure}
          className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2"
        >
          <div className="space-y-2.5">
            <div>
              <div className={SECTION_LABEL_CLASS}>Offline infrastructure</div>
              {!hasOfflineInfrastructure ? (
                <p className="mt-1 text-[9px] text-ink-faint">No offline satellites or stations.</p>
              ) : (
                <div className="mt-1 space-y-1">
                  {offlineSatellites.map((satellite) => (
                    <div key={satellite.id} className="flex items-center justify-between gap-2 rounded border border-line/60 bg-panel/25 px-2 py-1">
                      <span className="min-w-0 truncate text-[10px] text-ink-muted">
                        {satellite.name} · {satellite.currentPowerWh <= satellite.operationalPowerThresholdWh ? "power depleted" : "offline"}
                      </span>
                      <button
                        type="button"
                        onClick={() => restoreSatellite(satellite.id)}
                        className={cn(BUTTON_CLASS, "shrink-0 border-signal/35 bg-signal/10 text-signal hover:bg-signal/15")}
                      >
                        {satellite.currentPowerWh <= satellite.operationalPowerThresholdWh ? "Restore power" : "Restore"}
                      </button>
                    </div>
                  ))}
                  {offlineStations.map((station) => (
                    <div key={station.id} className="flex items-center justify-between gap-2 rounded border border-line/60 bg-panel/25 px-2 py-1">
                      <span className="min-w-0 truncate text-[10px] text-ink-muted">
                        {station.name} · offline
                      </span>
                      <button
                        type="button"
                        onClick={() => report(enableGroundStation(station.id), `${station.name} restored.`)}
                        className={cn(BUTTON_CLASS, "shrink-0 border-signal/35 bg-signal/10 text-signal hover:bg-signal/15")}
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-line/60 pt-2">
              <div className={SECTION_LABEL_CLASS}>Increase station capacity</div>
              <div className="mt-1 flex items-center gap-1.5">
                <select
                  aria-label="Intervention station"
                  value={activeStation?.id ?? ""}
                  onChange={(event) => setCapacityStationId(event.target.value)}
                  className={INPUT_CLASS}
                  disabled={state.groundStations.length === 0}
                >
                  {state.groundStations.map((station) => (
                    <option key={station.id} value={station.id}>
                      {station.name} · {station.communicationCapacityMbps} Mbps
                    </option>
                  ))}
                </select>
                <input
                  aria-label="New station capacity Mbps"
                  type="number"
                  min={1}
                  max={MAX_GROUND_STATION_CAPACITY_MBPS}
                  step="50"
                  value={capacityInput}
                  onChange={(event) => setCapacityInput(event.target.value)}
                  placeholder="Mbps"
                  className={INPUT_CLASS}
                />
                <button
                  type="button"
                  disabled={!capacityValid}
                  onClick={() => {
                    if (activeStation === undefined || !capacityValid) return;
                    report(
                      updateGroundStation(activeStation.id, { communicationCapacityMbps: parsedCapacity }),
                      `${activeStation.name} capacity set to ${parsedCapacity} Mbps.`,
                    );
                    setCapacityInput("");
                  }}
                  className={cn(BUTTON_CLASS, "shrink-0 border-line text-ink-muted hover:border-line-strong hover:text-ink")}
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="border-t border-line/60 pt-2">
              <div className={SECTION_LABEL_CLASS}>Adjust communication demand</div>
              <div className="mt-1 flex items-center gap-1.5">
                <select
                  aria-label="Intervention demand target"
                  value={activeDemandKey}
                  onChange={(event) => setDemandNodeKey(event.target.value)}
                  className={INPUT_CLASS}
                  disabled={demandOptions.length === 0}
                >
                  {demandOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Intervention demand Mbps"
                  type="number"
                  min={0}
                  max={MAX_NODE_DEMAND_MBPS}
                  step="10"
                  value={demandInput}
                  onChange={(event) => setDemandInput(event.target.value)}
                  placeholder="Mbps"
                  className={INPUT_CLASS}
                />
                <button
                  type="button"
                  disabled={!demandValid}
                  onClick={() => {
                    if (!demandValid) return;
                    const separator = activeDemandKey.indexOf(":");
                    const kind = activeDemandKey.slice(0, separator);
                    const id = activeDemandKey.slice(separator + 1);
                    if ((kind !== "satellite" && kind !== "ground-station") || id.length === 0) return;
                    report(
                      setDemand({ kind, id }, parsedDemand),
                      `Demand on ${id} set to ${parsedDemand} Mbps.`,
                    );
                    setDemandInput("");
                  }}
                  className={cn(BUTTON_CLASS, "shrink-0 border-line text-ink-muted hover:border-line-strong hover:text-ink")}
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2">
              <button
                type="button"
                onClick={() => setInspectorTab("manage")}
                className={cn(BUTTON_CLASS, "border-line text-ink-muted hover:border-line-strong hover:text-ink")}
              >
                <Settings2 aria-hidden="true" className="mr-1 h-3 w-3" />
                Add / edit infrastructure
              </button>
              <button
                type="button"
                onClick={() => {
                  setInspectorTab("inspect");
                  selectEntity(null);
                }}
                className={cn(BUTTON_CLASS, "border-line text-ink-muted hover:border-line-strong hover:text-ink")}
              >
                <Wrench aria-hidden="true" className="mr-1 h-3 w-3" />
                Inspect / edit orbits
              </button>
            </div>
            <p className="text-[9px] leading-relaxed text-ink-faint">
              All interventions use normal application actions and are recorded as user events
              separate from scenario events.
            </p>
          </div>
        </Collapsible>

        {phaseComparison !== null ? (
          <Collapsible
            title="Performance comparison"
            description="Initial vs observed extreme vs final (conditions differ)"
            className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[280px] border-collapse text-left text-[9px]">
                <thead className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">
                  <tr className="border-b border-line/70">
                    <th className="py-1 pr-1 font-medium">Metric</th>
                    <th className="py-1 pr-1 text-right font-medium">Initial</th>
                    <th className="py-1 pr-1 text-right font-medium">Extreme</th>
                    <th className="py-1 text-right font-medium">Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {phaseComparison.rows.map((row) => (
                    <tr key={row.key}>
                      <td className="py-1 pr-1 text-ink-muted">
                        {row.label}
                        <span className="ml-1 text-ink-faint">({row.extremeLabel})</span>
                      </td>
                      <td className="py-1 pr-1 text-right font-mono tabular-nums text-ink-faint">{row.initial}</td>
                      <td className="py-1 pr-1 text-right font-mono tabular-nums text-warn">{row.observedExtreme ?? "—"}</td>
                      <td className="py-1 text-right font-mono tabular-nums text-ink">{row.final}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
              {phaseComparison.explanation}
            </p>
            <button
              type="button"
              onClick={openCompare}
              className="cf-btn mt-2 h-7 w-full text-[10px]"
            >
              <ChartNoAxesCombined aria-hidden="true" className="mr-1 h-3 w-3" />
              Open scenario comparison in Analysis
              <ArrowRight aria-hidden="true" className="ml-1 h-3 w-3" />
            </button>
          </Collapsible>
        ) : null}

        {advanced.congestion !== undefined ? (
          <Collapsible
            title="Orbital congestion"
            description="Shell density, plane occupancy, thresholds, orbital regions"
            defaultOpen
            className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2"
          >
            <CongestionOverview />
          </Collapsible>
        ) : null}

        <Collapsible
          title="Scenario brief & assumptions"
          description="Why it matters, what to investigate, hints, and model limits"
          className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2"
        >
          <div className="space-y-2 text-[10px] leading-relaxed text-ink-muted">
            <p>
              <span className="font-medium text-ink">Why it matters: </span>
              {advanced.whyItMatters}
            </p>
            <p>
              <span className="font-medium text-ink">What to investigate: </span>
              {advanced.investigationPrompt}
            </p>
            <p>
              <span className="font-medium text-ink">What success looks like: </span>
              {advanced.successDescription}
            </p>
            {advanced.hints !== undefined && advanced.hints.length > 0 ? (
              <div>
                <div className={SECTION_LABEL_CLASS}>Hints</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9px] text-ink-faint">
                  {advanced.hints.map((hint) => (
                    <li key={hint}>{hint}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <div className={SECTION_LABEL_CLASS}>Model assumptions & limitations</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9px] text-ink-faint">
                {advanced.modelAssumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </div>
            {advanced.interventionsAllowed !== undefined ? (
              <div>
                <div className={SECTION_LABEL_CLASS}>Interventions allowed</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9px] text-ink-faint">
                  {advanced.interventionsAllowed.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {conceptIds.length > 0 ? (
              <div>
                <div className={SECTION_LABEL_CLASS}>Related concepts</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {conceptIds.map((conceptId) => (
                    <ExplanationButton key={conceptId} explanationId={conceptId} mode="chip" />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </Collapsible>

        {feedback !== null ? (
          <p
            role={feedback.tone === "error" ? "alert" : "status"}
            className={cn(
              "rounded border px-2 py-1.5 text-[10px] leading-relaxed",
              feedback.tone === "error"
                ? "border-danger/35 bg-danger/10 text-danger"
                : "border-signal/30 bg-signal/10 text-signal",
            )}
          >
            {feedback.message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
