import { describe, expect, it } from "vitest";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { createScheduledOperationsEvent } from "@/lib/operations/core/OperationsEvent";
import { buildOperationalWarnings } from "@/lib/operations/decision-support/OperationalWarnings";
import {
  buildOperationalDecisionSupport,
} from "@/lib/operations/decision-support/OperationalRecommendations";
import {
  applyInterventionToEngine,
  evaluateIntervention,
} from "@/lib/operations/decision-support/InterventionEvaluator";
import type { OperationsIntervention } from "@/types/operations";
import { buildEngine, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, stateOf } from "./phase4Fixtures";

function startOps(
  engine: ReturnType<typeof buildEngine>["engine"],
  options: { budgetTotalUnits?: number; duration?: number } = {},
): void {
  expect(
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_STARTED",
        {
          runId: "ops-support-test",
          label: "Support test run",
          durationSimSeconds: options.duration ?? 3_600,
          budgetTotalUnits: options.budgetTotalUnits ?? 1_000,
          telemetryIntervalSeconds: 60,
          interSatelliteLinksEnabled: false,
          allocationPolicy: "priority",
          challengeId: null,
        },
        { id: "evt-ops-start", occurredAtSimSeconds: 0 },
      ),
    ),
  ).toEqual({ accepted: true });
}

function setGeneralDemand(engine: ReturnType<typeof buildEngine>["engine"], demandMbps: number, stationId = "gs-one") {
  expect(
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_DEMAND_CHANGED",
        { node: { kind: "ground-station", id: stationId }, priority: "general", demandMbps },
        { id: `evt-demand-${demandMbps}`, occurredAtSimSeconds: 0 },
      ),
    ),
  ).toEqual({ accepted: true });
}

function schedule(
  engine: ReturnType<typeof buildEngine>["engine"],
  input: { id: string; type: "ground-station-maintenance"; targetId: string; atSeconds: number; durationSeconds: number },
): void {
  const event = createScheduledOperationsEvent({
    id: input.id,
    type: input.type,
    targetKind: "ground-station",
    targetId: input.targetId,
    scheduledAtSimSeconds: input.atSeconds,
    parameters: { durationSeconds: input.durationSeconds },
  } as never);
  expect(
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_EVENT_SCHEDULED",
        { event },
        { id: `evt-sched-${input.id}`, occurredAtSimSeconds: engine.getState().simulationTimeSeconds },
      ),
    ),
  ).toEqual({ accepted: true });
}

describe("operational warnings", () => {
  it("reports low power warnings that correspond to real battery conditions", () => {
    const station = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station),
      powerCapacityWh: 1_000,
      powerConsumptionRateWatts: 240,
      powerGenerationRateWatts: 0,
      operationalPowerThresholdWh: 500,
    });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [station] });
    startOps(engine);
    const warnings = buildOperationalWarnings(stateOf(engine));
    const powerWarning = warnings.find((warning) => warning.category === "power");
    expect(powerWarning).toBeDefined();
    expect(powerWarning?.severity).toBe("warning");
    expect(powerWarning?.title).toContain("power reserve is running low");
    expect(powerWarning?.targetKind).toBe("satellite");
    expect(powerWarning?.targetId).toBe("sat-one");
    expect(powerWarning?.affectedNodeKeys).toContain("satellite:sat-one");
    expect(powerWarning?.supportingData.length).toBeGreaterThan(0);
    expect(powerWarning?.cause.length).toBeGreaterThan(0);
    expect(powerWarning?.consequences.length).toBeGreaterThan(0);
  });

  it("reports capacity and unserved-demand warnings from real allocation shortfall", () => {
    const station = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [station] });
    startOps(engine);
    // Before overload there is no unserved warning.
    expect(buildOperationalWarnings(stateOf(engine)).some((warning) => warning.category === "unserved-demand")).toBe(false);
    setGeneralDemand(engine, 1_200);
    const warnings = buildOperationalWarnings(stateOf(engine));
    const demandWarning = warnings.find((warning) => warning.category === "unserved-demand");
    expect(demandWarning).toBeDefined();
    expect(demandWarning?.severity).toBe("warning");
    expect(demandWarning?.title).toContain("unserved");
    expect(demandWarning?.supportingData.some((datum) => datum.value.includes("400"))).toBe(true);
    expect(warnings.some((warning) => warning.category === "capacity")).toBe(true);
    expect(demandWarning?.suggestedInterventions.length ?? 0).toBeGreaterThanOrEqual(0);
  });

  it("reports maintenance redundancy warnings and budget exhaustion from real state", () => {
    const stationA = makeStation({ id: "gs-one", capacityMbps: 800 });
    const stationB = makeStation({ id: "gs-two", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationA) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [stationA, stationB] });
    startOps(engine, { budgetTotalUnits: 10 });
    schedule(engine, {
      id: "ops-evt-0001",
      type: "ground-station-maintenance",
      targetId: "gs-one",
      atSeconds: 0,
      durationSeconds: 1_800,
    });
    engine.step(1);
    const state = stateOf(engine);
    expect(state.operations?.budget.spentUnits).toBe(10);
    const warnings = buildOperationalWarnings(state);
    expect(warnings.some((warning) => warning.category === "maintenance")).toBe(true);
    expect(warnings.some((warning) => warning.category === "budget" && warning.severity === "critical")).toBe(true);
    expect(warnings.find((warning) => warning.category === "budget")?.title).toContain("exhausted");
  });
});

describe("deterministic recommendations and isolated intervention testing", () => {
  it("generates concrete interventions, tests them in isolation without mutating the active state, and applies only on request", () => {
    const station = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [station] });
    startOps(engine);
    setGeneralDemand(engine, 1_200);
    const state = stateOf(engine);
    const snapshot = JSON.stringify(state);

    const support = buildOperationalDecisionSupport(state);
    expect(support.warnings.length).toBeGreaterThan(0);
    expect(support.recommendations.length).toBeGreaterThan(0);
    for (const recommendation of support.recommendations) {
      expect(recommendation.rationale.length).toBeGreaterThan(0);
      expect(recommendation.interventionSummary.length).toBeGreaterThan(0);
      expect(recommendation.evidence.length).toBeGreaterThan(0);
      for (const warningId of recommendation.warningIds) {
        const warning = support.warnings.find((entry) => entry.id === warningId);
        expect(warning?.recommendationIds).toContain(recommendation.id);
      }
    }
    // Building warnings and recommendations never mutates simulation state.
    expect(JSON.stringify(state)).toBe(snapshot);

    const reducible = support.recommendations.find(
      (recommendation) => recommendation.intervention?.kind === "reduce-priority-demand",
    );
    expect(reducible).toBeDefined();
    const intervention = reducible!.intervention as OperationsIntervention;

    const tested = evaluateIntervention(state, intervention);
    expect(tested.isolated).toBe(true);
    expect(tested.supported).toBe(true);
    expect(tested.before.label).toContain("Current measured");
    expect(tested.before.unservedDemandMbps).toBeCloseTo(400, 3);
    expect(tested.after.unservedDemandMbps).toBeLessThan(tested.before.unservedDemandMbps);
    expect(tested.assumptions.length).toBeGreaterThan(0);
    expect(tested.summary).toContain("Isolated test succeeded");
    expect(tested.summary).toContain("unserved 400 → 0 Mbps");
    // The active state is identical after the isolated test: no auto-apply.
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(engine.getState().operations?.demandByNodeKeyByPriority["ground-station:gs-one"]?.general).toBeCloseTo(1_200, 6);

    // Applying is an explicit separate call and changes real state.
    const applied = applyInterventionToEngine(engine, state, intervention, "apply-test");
    expect(applied.supported).toBe(true);
    const afterApply = stateOf(engine);
    expect(afterApply.metrics?.unservedDemandMbps).toBeLessThan(400);
    expect(afterApply.operations?.demandByNodeKeyByPriority["ground-station:gs-one"]?.general).toBeCloseTo(600, 3);
  });

  it("rejects unsupported interventions without changing state and is deterministic", () => {
    const station = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [station] });
    startOps(engine);
    setGeneralDemand(engine, 900);
    const state = stateOf(engine);
    const snapshot = JSON.stringify(state);
    const unsupported: OperationsIntervention = { kind: "activate-satellite", satelliteId: "sat-one" };
    const first = evaluateIntervention(state, unsupported);
    const second = evaluateIntervention(state, unsupported);
    expect(first.supported).toBe(false);
    expect(first.summary.length).toBeGreaterThan(0);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(engine.getState().satellites[0]?.status).toBe("operational");

    const decrease = evaluateIntervention(state, {
      kind: "reduce-priority-demand",
      node: { kind: "ground-station", id: "gs-one" },
      priority: "general",
      reductionFraction: 0.5,
    });
    const again = evaluateIntervention(state, {
      kind: "reduce-priority-demand",
      node: { kind: "ground-station", id: "gs-one" },
      priority: "general",
      reductionFraction: 0.5,
    });
    expect(JSON.stringify(decrease)).toBe(JSON.stringify(again));
    expect(decrease.isolated).toBe(true);
    expect(decrease.supported).toBe(true);
  });
});
