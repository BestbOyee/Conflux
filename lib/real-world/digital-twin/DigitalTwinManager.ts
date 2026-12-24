/**
 * Digital Twin Manager.
 *
 * Owns an isolated SimulationClock + SpaceSimulationEngine +
 * SimulationOrchestrator created from real orbital geometry. It does not use
 * the global simulation store, does not mutate the real-world catalog, and
 * never writes to saved designs or other saved scenarios.
 *
 * The twin simulates hypothetical communication capabilities, ground stations
 * and disruptions. It is not a claim that CONFLUX replicates real satellite
 * operations or measures real networks.
 */

import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { SimulationClock } from "@/lib/simulation/core/SimulationClock";
import { SimulationOrchestrator } from "@/lib/simulation/core/SimulationOrchestrator";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import type { SimulationState } from "@/types/simulation";
import type {
  DigitalTwinAssumptions,
  DigitalTwinConfig,
  DigitalTwinMaterializedSatellite,
  DigitalTwinSnapshot,
  RealSatelliteRecord,
} from "@/types/realWorld";
import { planDigitalTwin, type DigitalTwinPlan } from "./DigitalTwinFactory";

export const DIGITAL_TWIN_ISOLATION_NOTE =
  "Isolated simulation: Digital Twin Mode never modifies the real-world catalog, source orbital records, saved designs, other saved scenarios or the default CONFLUX simulation. It runs the existing CONFLUX engine on a separate state initialized from real orbital geometry with hypothetical assumptions.";

export const DIGITAL_TWIN_DEFAULT_CONFIG: Omit<DigitalTwinConfig, "realSatelliteIds"> = {
  name: "Digital Twin",
  groundStations: [],
  assumptions: {
    communicationCapacityMbps: 500,
    communicationRangeKm: 3_000,
    powerCapacityWh: 400,
    powerConsumptionWatts: 120,
    powerGenerationWatts: 180,
    operationalPowerThresholdWh: 60,
    stationCapacityMbps: 800,
    stationRangeKm: 3_000,
    stationMinimumElevationDeg: 10,
    interSatelliteLinksEnabled: true,
    satelliteStatus: "operational",
  },
  epochUnixSeconds: Math.floor(Date.now() / 1_000),
  fixedStepSeconds: 1,
};

export interface DigitalTwinActionResult {
  accepted: boolean;
  reason: string | null;
  snapshot: DigitalTwinSnapshot;
}

export class DigitalTwinManager {
  private readonly recordsById: Map<string, RealSatelliteRecord>;
  private plan: DigitalTwinPlan | null = null;
  private config: DigitalTwinConfig | null = null;
  private clock: SimulationClock | null = null;
  private engine: SpaceSimulationEngine | null = null;
  private orchestrator: SimulationOrchestrator | null = null;
  private materialized: DigitalTwinMaterializedSatellite[] = [];
  private createdAtIso = "";
  private activity = {
    disableCount: 0,
    restoreCount: 0,
    stationDisableCount: 0,
    stepsRun: 0,
  };
  private eventCounter = 0;

  constructor(records: readonly RealSatelliteRecord[]) {
    this.recordsById = new Map(records.map((record) => [record.id, record]));
  }

  get loaded(): boolean {
    return this.orchestrator !== null;
  }

  get currentConfig(): DigitalTwinConfig | null {
    return this.config === null ? null : { ...this.config, realSatelliteIds: [...this.config.realSatelliteIds] };
  }

  get materializedSatellites(): readonly DigitalTwinMaterializedSatellite[] {
    return this.materialized;
  }

  /** Build and load a fresh isolated simulation from real orbital records. */
  load(config: DigitalTwinConfig, nowUnixSeconds: number = Math.floor(Date.now() / 1_000)): DigitalTwinSnapshot {
    const plan = planDigitalTwin(config, this.recordsById);
    const simulationConfig = createSimulationConfig({
      scenarioId: `digital-twin:${config.name}`,
      epochUnixSeconds: config.epochUnixSeconds,
      fixedStepSeconds: Math.max(1, Math.min(10, config.fixedStepSeconds)),
      initialSpeedMultiplier: 1,
    });
    const initialState: SimulationState = createSpaceInitialState(
      {
        id: `digital-twin:${config.name}`,
        satellites: plan.satellites,
        groundStations: plan.groundStations,
        demandByNodeKey: {},
        failedLinkIds: [],
        scenarioRun: null,
        operationsSetup: null,
      },
      simulationConfig,
    );
    const engine = new SpaceSimulationEngine({
      interSatelliteLinksEnabled: config.assumptions.interSatelliteLinksEnabled,
      networkUpdateIntervalSeconds: 1,
    });
    const clock = new SimulationClock({
      epochUnixSeconds: config.epochUnixSeconds,
      fixedStepSeconds: simulationConfig.fixedStepSeconds,
      speedMultiplier: 1,
      maxRealDeltaSeconds: simulationConfig.maxRealDeltaSeconds,
      maxStepsPerAdvance: simulationConfig.maxStepsPerAdvance,
    });
    const orchestrator = new SimulationOrchestrator({
      clock,
      engine,
      initialState,
    });

    this.plan = plan;
    this.config = {
      ...config,
      realSatelliteIds: [...config.realSatelliteIds],
      groundStations: config.groundStations.map((station) => ({ ...station })),
      assumptions: { ...config.assumptions },
    };
    this.engine = engine;
    this.clock = clock;
    this.orchestrator = orchestrator;
    this.materialized = plan.materializedSatellites;
    this.createdAtIso = new Date(nowUnixSeconds * 1_000).toISOString();
    this.activity = { disableCount: 0, restoreCount: 0, stationDisableCount: 0, stepsRun: 0 };
    this.eventCounter = 0;
    return this.getSnapshot();
  }

  private requireLoaded(): {
    clock: SimulationClock;
    engine: SpaceSimulationEngine;
    orchestrator: SimulationOrchestrator;
  } {
    if (this.clock === null || this.engine === null || this.orchestrator === null || this.config === null) {
      throw new Error("Digital Twin Mode has not been loaded. Select real satellites and load a Digital Twin first.");
    }
    return { clock: this.clock, engine: this.engine, orchestrator: this.orchestrator };
  }

  private nextEventId(prefix: string): string {
    this.eventCounter += 1;
    return `twin-${prefix}-${this.eventCounter.toString().padStart(4, "0")}`;
  }

  private buildSnapshot(): DigitalTwinSnapshot {
    const { clock, orchestrator } = this.requireLoaded();
    const state = orchestrator.getState();
    return {
      name: this.config!.name,
      createdAtIso: this.createdAtIso,
      simulationTimeSeconds: clock.timeSeconds,
      unixSeconds: clock.unixSeconds,
      clockRunning: clock.running,
      speedMultiplier: clock.speedMultiplier,
      state: state as SimulationState,
      assumptions: { ...this.config!.assumptions } as DigitalTwinAssumptions,
      satellites: this.materialized.map((satellite) => ({
        ...satellite,
        circularOrbit: { ...satellite.circularOrbit },
        assumptions: { ...satellite.assumptions },
        notes: [...satellite.notes],
      })),
      groundStationIds: state.groundStations.map((station) => station.id),
      activity: { ...this.activity },
      isolationNote: DIGITAL_TWIN_ISOLATION_NOTE,
    };
  }

  getSnapshot(): DigitalTwinSnapshot {
    return this.buildSnapshot();
  }

  run(realDeltaSeconds: number): { stepsExecuted: number; snapshot: DigitalTwinSnapshot } {
    const { orchestrator } = this.requireLoaded();
    const result = orchestrator.advance(realDeltaSeconds);
    this.activity.stepsRun += result.stepsExecuted;
    return { stepsExecuted: result.stepsExecuted, snapshot: this.buildSnapshot() };
  }

  stepOnce(): { stepsExecuted: number; snapshot: DigitalTwinSnapshot } {
    const { orchestrator } = this.requireLoaded();
    const before = orchestrator.getState().simulationTimeSeconds;
    orchestrator.stepOnce();
    const after = orchestrator.getState().simulationTimeSeconds;
    const stepsExecuted = after > before ? 1 : 0;
    this.activity.stepsRun += stepsExecuted;
    return { stepsExecuted, snapshot: this.buildSnapshot() };
  }

  start(): DigitalTwinSnapshot {
    this.requireLoaded().clock.start();
    return this.buildSnapshot();
  }

  pause(): DigitalTwinSnapshot {
    this.requireLoaded().clock.pause();
    return this.buildSnapshot();
  }

  toggleClock(): DigitalTwinSnapshot {
    const { clock } = this.requireLoaded();
    if (clock.running) clock.pause();
    else clock.start();
    return this.buildSnapshot();
  }

  setSpeed(multiplier: number): DigitalTwinSnapshot {
    this.requireLoaded().clock.setSpeed(multiplier);
    return this.buildSnapshot();
  }

  /** Reset the isolated twin to its initial state. No other state is touched. */
  reset(): DigitalTwinSnapshot {
    const { clock, orchestrator } = this.requireLoaded();
    orchestrator.reset();
    clock.pause();
    clock.setSpeed(1);
    this.activity = { disableCount: 0, restoreCount: 0, stationDisableCount: 0, stepsRun: 0 };
    this.eventCounter = 0;
    return this.buildSnapshot();
  }

  disableSatellite(satelliteId: string, reason = "Twin experiment: satellite disabled by user (ASSUMED disruption)."): DigitalTwinActionResult {
    const { clock, engine } = this.requireLoaded();
    const event = createSimulationEvent(
      "SATELLITE_DISABLED",
      { satelliteId, reason },
      {
        id: this.nextEventId("disable-sat"),
        occurredAtSimSeconds: clock.timeSeconds,
        source: "user",
        description: reason,
      },
    );
    const outcome = engine.dispatchEvent(event);
    if (outcome.accepted) this.activity.disableCount += 1;
    return {
      accepted: outcome.accepted,
      reason: outcome.accepted ? null : outcome.reason,
      snapshot: this.buildSnapshot(),
    };
  }

  restoreSatellite(satelliteId: string): DigitalTwinActionResult {
    const { clock, engine } = this.requireLoaded();
    const event = createSimulationEvent(
      "SATELLITE_ENABLED",
      { satelliteId },
      {
        id: this.nextEventId("restore-sat"),
        occurredAtSimSeconds: clock.timeSeconds,
        source: "user",
        description: "Twin experiment: satellite restored by user.",
      },
    );
    const outcome = engine.dispatchEvent(event);
    if (outcome.accepted) this.activity.restoreCount += 1;
    return {
      accepted: outcome.accepted,
      reason: outcome.accepted ? null : outcome.reason,
      snapshot: this.buildSnapshot(),
    };
  }

  disableGroundStation(stationId: string, reason = "Twin experiment: ground station disabled by user (ASSUMED disruption)."): DigitalTwinActionResult {
    const { clock, engine } = this.requireLoaded();
    const event = createSimulationEvent(
      "GROUND_STATION_DISABLED",
      { groundStationId: stationId, reason },
      {
        id: this.nextEventId("disable-gs"),
        occurredAtSimSeconds: clock.timeSeconds,
        source: "user",
        description: reason,
      },
    );
    const outcome = engine.dispatchEvent(event);
    if (outcome.accepted) this.activity.stationDisableCount += 1;
    return {
      accepted: outcome.accepted,
      reason: outcome.accepted ? null : outcome.reason,
      snapshot: this.buildSnapshot(),
    };
  }

  enableGroundStation(stationId: string): DigitalTwinActionResult {
    const { clock, engine } = this.requireLoaded();
    const event = createSimulationEvent(
      "GROUND_STATION_ENABLED",
      { groundStationId: stationId },
      {
        id: this.nextEventId("enable-gs"),
        occurredAtSimSeconds: clock.timeSeconds,
        source: "user",
        description: "Twin experiment: ground station restored by user.",
      },
    );
    const outcome = engine.dispatchEvent(event);
    return {
      accepted: outcome.accepted,
      reason: outcome.accepted ? null : outcome.reason,
      snapshot: this.buildSnapshot(),
    };
  }

  /** Current network metric summary for the twin (simulated, ASSUMED capabilities). */
  metricsSummary(): {
    activeLinks: number;
    operationalSatellites: number;
    visibleStationLinks: number;
    connectedComponents: number;
    unservedDemandMbps: number;
    label: "SIMULATED";
  } {
    const { orchestrator } = this.requireLoaded();
    const state = orchestrator.getState();
    const metrics = state.metrics;
    return {
      activeLinks: metrics?.activeLinks ?? 0,
      operationalSatellites: metrics?.operationalSatellites ?? state.satellites.filter((satellite) => satellite.status !== "offline").length,
      visibleStationLinks: metrics?.satelliteGroundLinks ?? 0,
      connectedComponents: metrics?.connectedComponents ?? 0,
      unservedDemandMbps: metrics?.unservedDemandMbps ?? 0,
      label: "SIMULATED",
    };
  }

  dispose(): void {
    this.plan = null;
    this.clock = null;
    this.engine = null;
    this.orchestrator = null;
    this.materialized = [];
    this.config = null;
    this.activity = { disableCount: 0, restoreCount: 0, stationDisableCount: 0, stepsRun: 0 };
    this.eventCounter = 0;
  }
}
