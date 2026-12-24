/**
 * Operations Control actions. All operational changes go through typed
 * simulation events on the active SpaceSimulationEngine; this store contains no
 * physics, graph, or allocation logic.
 */

import { create } from "zustand";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { useSimulationStore } from "@/store/simulationStore";
import {
  OPERATIONS_DEFAULT_BUDGET_UNITS,
  OPERATIONS_DEFAULT_DURATION_SECONDS,
  OPERATIONS_DEFAULT_TELEMETRY_INTERVAL_SECONDS,
} from "@/lib/operations/core/OperationsConfig";
import {
  createScheduledOperationsEvent,
  nextOperationsEventId,
} from "@/lib/operations/core/OperationsEvent";
import { parseScheduledOperationsEvent } from "@/lib/operations/core/OperationsEventScheduler";
import {
  applyInterventionToEngine,
  evaluateIntervention,
  type InterventionExecutionResult,
} from "@/lib/operations/decision-support/InterventionEvaluator";
import type {
  OperationsEventParameters,
  OperationsEventTargetKind,
  OperationsEventType,
  OperationsIntervention,
  OperationsMission,
  OperationsScheduledEvent,
  TestedInterventionOutcome,
} from "@/types/operations";
import type { DemandAllocationPolicy, DemandPriority, NetworkNodeRef } from "@/types/network";
import type { SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";

export interface OperationsActionResult {
  accepted: boolean;
  reason?: string;
  eventId?: string;
}

export interface ScheduleOperationsEventInput {
  type: OperationsEventType;
  targetKind: OperationsEventTargetKind;
  targetId: string;
  scheduledAtSimSeconds: number;
  parameters: OperationsEventParameters;
  label?: string;
}

function nextActionEventId(state: { eventHistory: readonly { id: string }[] }): string {
  let index = state.eventHistory.length + 1;
  let candidate = `ops-action-${index.toString().padStart(4, "0")}`;
  while (state.eventHistory.some((record) => record.id === candidate)) {
    index += 1;
    candidate = `ops-action-${index.toString().padStart(4, "0")}`;
  }
  return candidate;
}

function fromSimulationOutcome(outcome: SimulationEventOutcome, eventId?: string): OperationsActionResult {
  if (!outcome.accepted) {
    return { accepted: false, reason: outcome.reason };
  }
  return { accepted: true, eventId };
}

export interface OperationsStore {
  /** Tested intervention outcomes retained for the current state/session. */
  testedOutcomes: Record<string, TestedInterventionOutcome>;
  ensureOperationsRun(): OperationsActionResult;
  scheduleEvent(input: ScheduleOperationsEventInput): OperationsActionResult;
  cancelEvent(eventId: string): OperationsActionResult;
  setAllocationPolicy(policy: DemandAllocationPolicy): OperationsActionResult;
  setDemand(node: NetworkNodeRef, priority: DemandPriority, demandMbps: number): OperationsActionResult;
  setDuration(durationSimSeconds: number): OperationsActionResult;
  createMission(mission: OperationsMission): OperationsActionResult;
  updateMission(mission: OperationsMission): OperationsActionResult;
  removeMission(missionId: string): OperationsActionResult;
  testIntervention(intervention: OperationsIntervention): TestedInterventionOutcome;
  applyIntervention(intervention: OperationsIntervention): InterventionExecutionResult;
  recordTestedOutcome(outcome: TestedInterventionOutcome): void;
}

export const useOperationsStore = create<OperationsStore>()((set) => ({
  testedOutcomes: {},

  ensureOperationsRun() {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    if (state.operations !== null && state.operations !== undefined) {
      return { accepted: true, eventId: state.operations.id };
    }
    const now = state.simulationTimeSeconds;
    const durationSimSeconds = now + OPERATIONS_DEFAULT_DURATION_SECONDS;
    const scenarioId = simulation.activeScenarioId;
    const runId = `ops-${scenarioId}-${Math.round(now)}`;
    const event = createSimulationEvent(
      "OPERATIONS_STARTED",
      {
        runId,
        label: `${simulation.activeScenario.name} Operations`,
        durationSimSeconds,
        budgetTotalUnits: OPERATIONS_DEFAULT_BUDGET_UNITS,
        telemetryIntervalSeconds: OPERATIONS_DEFAULT_TELEMETRY_INTERVAL_SECONDS,
        interSatelliteLinksEnabled: simulation.activeScenario.network?.interSatelliteLinksEnabled ?? false,
        allocationPolicy: "priority",
        challengeId: simulation.activeScenario.operationsChallengeId ?? null,
      },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: now,
        source: "user",
        description: "Operations layer started.",
      },
    );
    const outcome = simulation.dispatchEvent(event);
    if (!outcome.accepted) return fromSimulationOutcome(outcome, event.id);
    // Sandbox default: when an operations run starts without scenario demand
    // profiles, seed a transparent general-communications baseline on stations
    // so demand served, unserved demand, and capacity warnings are meaningful.
    const started = useSimulationStore.getState().simulationState;
    const hasScenarioDemand = Object.keys(simulation.activeScenario.initialDemandByNodeKey ?? {}).length > 0;
    if (!hasScenarioDemand && Object.keys(started.operations?.demandByNodeKeyByPriority ?? {}).length === 0) {
      for (const station of started.groundStations.slice().sort((a, b) => a.id.localeCompare(b.id))) {
        const current = useSimulationStore.getState();
        if (current.simulationState.operations === null) break;
        const demandEvent = createSimulationEvent(
          "OPERATIONS_DEMAND_CHANGED",
          { node: { kind: "ground-station", id: station.id }, priority: "general", demandMbps: 300 },
          {
            id: nextActionEventId(current.simulationState),
            occurredAtSimSeconds: current.simulationState.simulationTimeSeconds,
            source: "scenario",
            description: `Default sandbox general demand: ${station.name} 300 Mbps.`,
          },
        );
        current.dispatchEvent(demandEvent);
      }
    }
    return { accepted: true, eventId: started.operations?.id ?? event.id };
  },

  scheduleEvent(input) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const operations = state.operations ?? null;
    if (operations === null) {
      return { accepted: false, reason: "The operations layer is not active." };
    }
    const id = nextOperationsEventId([
      ...operations.schedule.map((entry) => entry.id),
      ...state.eventHistory.map((entry) => entry.id),
    ]);
    const candidate = createScheduledOperationsEvent({
      id,
      type: input.type,
      label: input.label,
      targetKind: input.targetKind,
      targetId: input.targetId,
      scheduledAtSimSeconds: input.scheduledAtSimSeconds,
      source: "user",
      generatedByEventId: null,
      parameters: input.parameters as never,
    } as never) as OperationsScheduledEvent;
    const parsed = parseScheduledOperationsEvent(candidate, {
      requireGeneratedAllowed: true,
      checkedAtSimSeconds: state.simulationTimeSeconds,
    });
    if (!parsed.valid) {
      return { accepted: false, reason: parsed.reason };
    }
    const simulationEvent = createSimulationEvent(
      "OPERATIONS_EVENT_SCHEDULED",
      { event: parsed.event },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Scheduled ${parsed.event.label} at T+${parsed.event.scheduledAtSimSeconds.toFixed(0)} s.`,
      },
    );
    const outcome = simulation.dispatchEvent(simulationEvent);
    if (!outcome.accepted) {
      return { accepted: false, reason: outcome.reason, eventId: parsed.event.id };
    }
    const after = useSimulationStore.getState().simulationState.operations?.schedule.find(
      (entry) => entry.id === parsed.event.id,
    );
    if (after?.status === "failed") {
      return {
        accepted: false,
        reason: after.failureReason ?? "The scheduled event failed live validation when it executed.",
        eventId: parsed.event.id,
      };
    }
    return { accepted: true, eventId: parsed.event.id };
  },

  cancelEvent(eventId) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const event = createSimulationEvent(
      "OPERATIONS_EVENT_CANCELLED",
      { eventId },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Cancel scheduled operations event ${eventId}.`,
      },
    );
    return fromSimulationOutcome(simulation.dispatchEvent(event), event.id);
  },

  setAllocationPolicy(policy) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const event = createSimulationEvent(
      "OPERATIONS_POLICY_CHANGED",
      { policy },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Set allocation policy to ${policy}.`,
      },
    );
    return fromSimulationOutcome(simulation.dispatchEvent(event), event.id);
  },

  setDemand(node, priority, demandMbps) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const event = createSimulationEvent(
      "OPERATIONS_DEMAND_CHANGED",
      { node, priority, demandMbps },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Set ${priority} demand on ${node.kind}:${node.id} to ${demandMbps.toFixed(0)} Mbps.`,
      },
    );
    return fromSimulationOutcome(simulation.dispatchEvent(event), event.id);
  },

  setDuration(durationSimSeconds) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const event = createSimulationEvent(
      "OPERATIONS_DURATION_SET",
      { durationSimSeconds },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Set operational period end to T+${durationSimSeconds.toFixed(0)} s.`,
      },
    );
    return fromSimulationOutcome(simulation.dispatchEvent(event), event.id);
  },

  createMission(mission) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const event = createSimulationEvent(
      "OPERATIONS_MISSION_SET",
      { mission },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Create mission ${mission.name}.`,
      },
    );
    return fromSimulationOutcome(simulation.dispatchEvent(event), event.id);
  },

  updateMission(mission) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const event = createSimulationEvent(
      "OPERATIONS_MISSION_SET",
      { mission },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Update mission ${mission.name}.`,
      },
    );
    return fromSimulationOutcome(simulation.dispatchEvent(event), event.id);
  },

  removeMission(missionId) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const event = createSimulationEvent(
      "OPERATIONS_MISSION_REMOVED",
      { missionId },
      {
        id: nextActionEventId(state),
        occurredAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        description: `Remove mission ${missionId}.`,
      },
    );
    return fromSimulationOutcome(simulation.dispatchEvent(event), event.id);
  },

  testIntervention(intervention) {
    const outcome = evaluateIntervention(
      useSimulationStore.getState().simulationState,
      intervention,
    );
    set((state) => ({
      testedOutcomes: {
        ...state.testedOutcomes,
        [JSON.stringify(intervention)]: outcome,
      },
    }));
    return outcome;
  },

  applyIntervention(intervention) {
    const simulation = useSimulationStore.getState();
    const state = simulation.simulationState;
    const base = `apply-${state.eventHistory.length + 1}-${intervention.kind}`;
    const result = applyInterventionToEngine(
      simulation.orchestrator.engine,
      state,
      intervention,
      base,
    );
    if (result.supported) {
      simulation.syncFromEngine();
    }
    return result;
  },

  recordTestedOutcome(outcome) {
    set((state) => ({
      testedOutcomes: {
        ...state.testedOutcomes,
        [`manual-${JSON.stringify(outcome.intervention)}`]: outcome,
      },
    }));
  },
}));
