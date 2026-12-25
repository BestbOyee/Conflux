import type {
  AgentCommandPort,
} from "@/types/agents";
import type { DemandAllocationPolicy, DemandPriority, NetworkNodeRef } from "@/types/network";
import type { SimulationEvent } from "@/types/simulation";
import type { SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import type { SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";

export function makeTestPort(engine: SpaceSimulationEngine, prefix = "test"): AgentCommandPort {
  let counter = 0;
  const nextId = (): string => {
    counter += 1;
    return `${prefix}-evt-${counter}`;
  };
  const dispatch = (event: SimulationEvent): { accepted: boolean; reason?: string; eventId?: string } => {
    const outcome: SimulationEventOutcome = engine.dispatchEvent(event);
    return outcome.accepted ? { accepted: true, eventId: event.id } : { accepted: false, reason: outcome.reason };
  };
  const at = (): number => engine.getState().simulationTimeSeconds;
  return {
    getSimulationState: () => engine.getState(),
    setDemand(node: NetworkNodeRef, demandMbps: number, options?: { priority?: DemandPriority }) {
      const state = engine.getState();
      const priority = options?.priority ?? "general";
      return dispatch(
        state.operations !== null && state.operations !== undefined
          ? createSimulationEvent(
              "OPERATIONS_DEMAND_CHANGED",
              { node, priority, demandMbps },
              { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: "Test demand change." },
            )
          : createSimulationEvent(
              "DEMAND_CHANGED",
              { node, demandMbps },
              { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: "Test demand change." },
            ),
      );
    },
    setAllocationPolicy(policy: DemandAllocationPolicy) {
      const state = engine.getState();
      if (state.operations === null || state.operations === undefined) {
        return { accepted: false, reason: "Operations layer is not active." };
      }
      return dispatch(
        createSimulationEvent(
          "OPERATIONS_POLICY_CHANGED",
          { policy },
          { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: "Test allocation policy change." },
        ),
      );
    },
    disableSatellite(satelliteId: string, reason: string) {
      return dispatch(
        createSimulationEvent(
          "SATELLITE_DISABLED",
          { satelliteId, reason },
          { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: reason },
        ),
      );
    },
    enableSatellite(satelliteId: string) {
      return dispatch(
        createSimulationEvent(
          "SATELLITE_ENABLED",
          { satelliteId },
          { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: "Test satellite enabled." },
        ),
      );
    },
    restoreSatellitePower(satelliteId: string) {
      return dispatch(
        createSimulationEvent(
          "POWER_RESTORED",
          { satelliteId },
          { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: "Test power restored." },
        ),
      );
    },
    disableGroundStation(stationId: string, reason: string) {
      return dispatch(
        createSimulationEvent(
          "GROUND_STATION_DISABLED",
          { groundStationId: stationId, reason },
          { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: reason },
        ),
      );
    },
    enableGroundStation(stationId: string) {
      return dispatch(
        createSimulationEvent(
          "GROUND_STATION_ENABLED",
          { groundStationId: stationId },
          { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: "Test station enabled." },
        ),
      );
    },
    restoreCommunicationLink(linkId: string) {
      return dispatch(
        createSimulationEvent(
          "COMMUNICATION_RESTORED",
          { linkId },
          { id: nextId(), occurredAtSimSeconds: at(), source: "user", description: "Test link restored." },
        ),
      );
    },
    scheduleMaintenance() {
      return { accepted: false, reason: "Test port does not schedule maintenance." };
    },
  };
}

export function startTestOperations(engine: SpaceSimulationEngine, duration = 600): void {
  const state = engine.getState();
  const outcome = engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_STARTED",
      {
        runId: "test-operations",
        label: "Test operations",
        durationSimSeconds: duration,
        budgetTotalUnits: 10_000,
        telemetryIntervalSeconds: 10,
        interSatelliteLinksEnabled: false,
        allocationPolicy: "priority",
        challengeId: null,
      },
      { id: "test-ops-start", occurredAtSimSeconds: state.simulationTimeSeconds, source: "scenario", description: "Test operations start." },
    ),
  );
  if (!outcome.accepted) throw new Error(`Operations start failed: ${outcome.reason}`);
}
