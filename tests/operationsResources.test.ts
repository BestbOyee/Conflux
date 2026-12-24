import { describe, expect, it } from "vitest";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import {
  getPriorityAllocationSummary,
  listLinkAllocationRows,
  listOverloadedLinkRows,
  priorityServedFraction,
} from "@/lib/operations/resources/CommunicationAllocator";
import { buildOperationalResourceSummary } from "@/lib/operations/resources/ResourceManager";
import { buildMaintenancePreview } from "@/lib/operations/maintenance/MaintenanceScheduler";
import type { DemandAllocationPolicy, DemandPriority } from "@/types/network";
import { buildEngine, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, stateOf } from "./phase4Fixtures";

function overheadEngine(stationCapacityMbps = 800, satelliteCount = 1) {
  const station = makeStation({ id: "gs-one", capacityMbps: stationCapacityMbps });
  const satellites = Array.from({ length: satelliteCount }, (_, index) =>
    makeSatelliteDefinition(`sat-${index + 1}`, {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, index * 0.02),
    }),
  );
  const { engine } = buildEngine({ satellites, groundStations: [station] });
  expect(
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_STARTED",
        {
          runId: "ops-resources-test",
          label: "Resources test run",
          durationSimSeconds: 3_600,
          budgetTotalUnits: 1_000,
          telemetryIntervalSeconds: 60,
          interSatelliteLinksEnabled: false,
          allocationPolicy: "priority",
          challengeId: null,
        },
        { id: "evt-ops-start", occurredAtSimSeconds: 0 },
      ),
    ),
  ).toEqual({ accepted: true });
  return engine;
}

function setDemand(
  engine: ReturnType<typeof overheadEngine>,
  priority: DemandPriority,
  demandMbps: number,
  node = { kind: "ground-station" as const, id: "gs-one" },
) {
  return engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_DEMAND_CHANGED",
      { node, priority, demandMbps },
      { id: `evt-demand-${priority}-${demandMbps}`, occurredAtSimSeconds: engine.getState().simulationTimeSeconds },
    ),
  );
}

function setPolicy(engine: ReturnType<typeof overheadEngine>, policy: DemandAllocationPolicy) {
  return engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_POLICY_CHANGED",
      { policy },
      { id: `evt-policy-${policy}`, occurredAtSimSeconds: engine.getState().simulationTimeSeconds },
    ),
  );
}

describe("priority demand allocation", () => {
  it("serves emergency demand first under strict priority and reports overload and unserved demand", () => {
    const engine = overheadEngine(800);
    expect(setDemand(engine, "emergency", 500)).toEqual({ accepted: true });
    expect(setDemand(engine, "general", 600)).toEqual({ accepted: true });
    const state = stateOf(engine);
    const summary = getPriorityAllocationSummary(state);
    expect(summary.servedByPriorityMbps.emergency).toBeCloseTo(500, 3);
    expect(summary.unservedByPriorityMbps.emergency).toBeCloseTo(0, 3);
    expect(summary.servedByPriorityMbps.general).toBeCloseTo(300, 3);
    expect(summary.unservedByPriorityMbps.general).toBeCloseTo(300, 3);
    expect(summary.servedTotalMbps).toBeCloseTo(800, 3);
    expect(summary.unservedTotalMbps).toBeCloseTo(300, 3);
    expect(summary.servedFraction).toBeCloseTo(800 / 1100, 4);
    expect(priorityServedFraction(summary, "emergency")).toBeCloseTo(1, 4);
    expect(priorityServedFraction(summary, "general")).toBeCloseTo(0.5, 4);
    expect(state.metrics?.totalAllocatedDemandMbps).toBeCloseTo(800, 3);
    expect(state.metrics?.unservedDemandMbps).toBeCloseTo(300, 3);
    expect(state.metrics?.overloadedLinkCount).toBeGreaterThan(0);
    expect(listOverloadedLinkRows(state).length).toBeGreaterThan(0);
    expect(listLinkAllocationRows(state)[0]?.overloaded).toBe(true);
    expect(listLinkAllocationRows(state)[0]?.unservedDemandMbps).toBeGreaterThan(0);
  });

  it("splits capacity proportionally by offered class demand", () => {
    const engine = overheadEngine(800);
    setDemand(engine, "emergency", 500);
    setDemand(engine, "general", 600);
    expect(setPolicy(engine, "proportional")).toEqual({ accepted: true });
    const summary = getPriorityAllocationSummary(stateOf(engine));
    expect(summary.servedByPriorityMbps.emergency).toBeCloseTo((800 * 500) / 1100, 2);
    expect(summary.servedByPriorityMbps.general).toBeCloseTo((800 * 600) / 1100, 2);
    expect(summary.unservedByPriorityMbps.emergency).toBeCloseTo(500 - (800 * 500) / 1100, 2);
    expect(summary.unservedByPriorityMbps.general).toBeCloseTo(600 - (800 * 600) / 1100, 2);
    expect(summary.servedTotalMbps).toBeCloseTo(800, 2);
  });

  it("throughput-first can trade later-link emergency capacity for earlier-link general traffic", () => {
    const engine = overheadEngine(800, 2);
    setDemand(engine, "emergency", 300);
    setDemand(engine, "general", 300);
    const prioritySummary = getPriorityAllocationSummary(stateOf(engine));
    expect(prioritySummary.servedByPriorityMbps.emergency).toBeCloseTo(600, 2);
    expect(prioritySummary.servedTotalMbps).toBeCloseTo(800, 2);

    expect(setPolicy(engine, "throughput")).toEqual({ accepted: true });
    const state = stateOf(engine);
    const throughputSummary = getPriorityAllocationSummary(state);
    expect(throughputSummary.servedTotalMbps).toBeCloseTo(800, 2);
    expect(throughputSummary.servedByPriorityMbps.emergency).toBeCloseTo(500, 2);
    expect(throughputSummary.servedByPriorityMbps.general).toBeCloseTo(300, 2);
    const rows = listLinkAllocationRows(state);
    expect(rows).toHaveLength(2);
    const firstAllocated = rows
      .map((row) => ({ id: row.linkId, allocated: row.allocatedDemandMbps }))
      .sort((a, b) => a.id.localeCompare(b.id));
    expect(firstAllocated[0]?.allocated).toBeCloseTo(600, 2);
    expect(firstAllocated[1]?.allocated).toBeCloseTo(200, 2);
  });

  it("recalculates measurable network performance when demand is reduced or reallocated", () => {
    const engine = overheadEngine(800);
    setDemand(engine, "emergency", 200);
    setDemand(engine, "general", 900);
    const before = stateOf(engine);
    expect(before.metrics?.unservedDemandMbps ?? 0).toBeGreaterThan(0);
    expect(before.metrics?.overloadedLinkCount ?? 0).toBeGreaterThan(0);

    // Reallocate 500 Mbps from general to emergency demand; emergency stays served, general shortfall changes.
    expect(setDemand(engine, "general", 400)).toEqual({ accepted: true });
    const after = stateOf(engine);
    expect(after.metrics?.unservedDemandMbps ?? 0).toBeLessThan(before.metrics?.unservedDemandMbps ?? 0);
    expect(after.metrics?.totalAllocatedDemandMbps).toBeCloseTo(600, 3);
    expect(getPriorityAllocationSummary(after).servedByPriorityMbps.emergency).toBeCloseTo(200, 3);
    expect(getPriorityAllocationSummary(after).servedByPriorityMbps.general).toBeCloseTo(400, 3);
  });

  it("rejects invalid demand and policy changes without mutating state", () => {
    const engine = overheadEngine(800);
    const before = stateOf(engine);
    const invalidDemand = setDemand(engine, "general", 5_000_000);
    expect(invalidDemand.accepted).toBe(false);
    const negative = setDemand(engine, "general", -10);
    expect(negative.accepted).toBe(false);
    const badPolicy = engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_POLICY_CHANGED",
        { policy: "not-a-policy" as DemandAllocationPolicy },
        { id: "evt-policy-bad", occurredAtSimSeconds: 0 },
      ),
    );
    expect(badPolicy.accepted).toBe(false);
    const after = stateOf(engine);
    expect(after.operations?.allocationPolicy).toBe(before.operations?.allocationPolicy);
    expect(after.operations?.demandByNodeKeyByPriority).toEqual(before.operations?.demandByNodeKeyByPriority);
  });
});

describe("operational resource budget and maintenance preview", () => {
  it("reports all six transparent resource categories with documented units", () => {
    const engine = overheadEngine(800);
    setDemand(engine, "general", 500);
    const summary = buildOperationalResourceSummary(stateOf(engine));
    expect(summary.categories.map((category) => category.id)).toEqual([
      "power",
      "capacity",
      "satellites",
      "station-availability",
      "budget",
      "maintenance-capacity",
    ]);
    expect(summary.costs.maintenancePerStartedHourUnits).toBe(20);
    expect(summary.costs.repositioningUnits).toBe(60);
    expect(summary.costs.maxConcurrentMaintenance).toBe(2);
    expect(summary.unitNotes.join(" ")).toContain("Mbps");
    expect(summary.categories.find((category) => category.id === "budget")?.value).toContain("units");
  });

  it("previews immediate maintenance with isolated tested consequences and meaningful alternatives", () => {
    const station = makeStation({ id: "gs-one", name: "Station One", capacityMbps: 800 });
    const stationB = makeStation({ id: "gs-two", name: "Station Two", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [station, stationB] });
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_STARTED",
        {
          runId: "ops-maintenance-preview",
          label: "Preview test",
          durationSimSeconds: 48 * 3_600,
          budgetTotalUnits: 1_000,
          telemetryIntervalSeconds: 60,
          interSatelliteLinksEnabled: false,
          allocationPolicy: "priority",
          challengeId: null,
        },
        { id: "evt-ops-start", occurredAtSimSeconds: 0 },
      ),
    );
    setDemand(engine, "general", 700);
    const state = stateOf(engine);
    const stateBefore = JSON.stringify(state);

    const preview = buildMaintenancePreview(state, {
      targetKind: "ground-station",
      targetId: "gs-one",
      durationSeconds: 3_600,
    });
    expect(preview.feasible).toBe(true);
    expect(preview.startsImmediately).toBe(true);
    expect(preview.costUnits).toBe(20);
    expect(preview.dependencies?.connectedSatelliteNames).toHaveLength(1);
    expect(preview.testedOutcome).not.toBeNull();
    expect(preview.testedOutcome?.isolated).toBe(true);
    expect(preview.testedOutcome?.supported).toBe(true);
    expect(preview.testedOutcome?.before.demandServedFraction).toBeGreaterThan(
      preview.testedOutcome?.after.demandServedFraction ?? 0,
    );
    expect(preview.alternatives.map((alternative) => alternative.kind)).toEqual(
      expect.arrayContaining(["reschedule", "use-another-station", "accept-degradation"]),
    );
    expect(preview.alternatives.some((alternative) => alternative.intervention !== undefined)).toBe(true);
    // Preview and isolated test must not mutate the active state.
    expect(JSON.stringify(state)).toBe(stateBefore);

    const future = buildMaintenancePreview(state, {
      targetKind: "ground-station",
      targetId: "gs-one",
      durationSeconds: 3_600,
      startAtSimSeconds: 7_200,
    });
    expect(future.feasible).toBe(true);
    expect(future.startsImmediately).toBe(false);
    expect(future.testedOutcome).toBeNull();
    expect(future.notes.join(" ")).toContain("future window");

    const tooExpensive = buildMaintenancePreview(state, {
      targetKind: "ground-station",
      targetId: "gs-one",
      durationSeconds: 3 * 86_400,
    });
    expect(tooExpensive.feasible).toBe(false);
    expect(tooExpensive.reason).not.toBeNull();
  });

  it("fails maintenance with insufficient budget instead of silently clamping costs", () => {
    const station = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [station] });
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_STARTED",
        {
          runId: "ops-budget-test",
          label: "Budget test",
          durationSimSeconds: 3_600,
          budgetTotalUnits: 5,
          telemetryIntervalSeconds: 60,
          interSatelliteLinksEnabled: false,
          allocationPolicy: "priority",
          challengeId: null,
        },
        { id: "evt-ops-start", occurredAtSimSeconds: 0 },
      ),
    );
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_EVENT_SCHEDULED",
        {
          event: {
            id: "ops-evt-0001",
            type: "ground-station-maintenance",
            label: "Ground-station maintenance",
            targetKind: "ground-station",
            targetId: "gs-one",
            scheduledAtSimSeconds: 0,
            source: "user",
            generatedByEventId: null,
            parameters: { durationSeconds: 3_600 },
            status: "scheduled",
            validation: { valid: true, reason: null, checkedAtSimSeconds: 0 },
            executedAtSimSeconds: null,
            result: null,
            failureReason: null,
            cancelledAtSimSeconds: null,
          },
        },
        { id: "evt-schedule", occurredAtSimSeconds: 0 },
      ),
    );
    engine.step(1);
    const entry = stateOf(engine).operations?.schedule.find((item) => item.id === "ops-evt-0001");
    expect(entry?.status).toBe("failed");
    expect(entry?.failureReason).toContain("Insufficient operational budget");
    expect(stateOf(engine).operations?.budget.spentUnits).toBe(0);
    expect(stateOf(engine).groundStations[0]?.status).toBe("operational");
  });
});
