/**
 * Phase 14 autonomy workspace store.
 *
 * The store wraps the pure AgentRuntime and submits approved actions through
 * existing simulation and operations store actions. Agent logic stays in
 * lib/agents/**; this file only handles orchestration, UI state, and commands.
 */

import { create } from "zustand";
import type {
  ActionRisk,
  Agent,
  AgentCapability,
  AgentCommandPort,
  AgentExperimentId,
  AgentObjective,
  AgentPolicyConfig,
  AgentPolicyType,
  AgentObservation,
  AgentRuntimeSnapshot,
  AgentSchedulingConfig,
  AgentType,
  AutonomyActivity,
  AutonomyLevel,
  PolicyComparisonResult,
} from "@/types/agents";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { DemandAllocationPolicy, DemandPriority, NetworkNodeRef } from "@/types/network";
import {
  AGENT_OBJECTIVES,
  AGENT_TYPE_LABELS,
  createAgent,
  defaultAgentsForSimulationState,
  uniqueAgentId,
} from "@/lib/agents/core/AgentCatalog";
import { AgentRuntime } from "@/lib/agents/core/AgentRuntime";
import { createDefaultMissionTasks } from "@/lib/agents/tasks/DefaultTasks";
import { createAgentTask } from "@/lib/agents/tasks/TaskManager";
import {
  clonePolicy,
  createDefaultPolicy,
  POLICY_PRESET_METADATA,
  validatePolicyConfig,
  type PolicyPresetId,
} from "@/lib/agents/policies/PolicyConfiguration";
import {
  autonomyStrategyComparisonConfigs,
  defaultPolicyComparisonConfigs,
  runPolicyComparison,
} from "@/lib/agents/evaluation/PolicyComparison";
import { createEmptyAutonomyActivity } from "@/lib/agents/experiments/autonomyExperiments";
import { computeOrbitalDensity } from "@/lib/sustainability/environment/OrbitalDensity";
import { useSimulationStore } from "@/store/simulationStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useRealWorldStore } from "@/store/realWorldStore";
import { useSustainabilityStore } from "@/store/sustainabilityStore";

export type AutonomyWorkspaceTab = "network" | "configuration" | "missions" | "decisions" | "laboratory";

export interface CreateAutonomyAgentInput {
  name: string;
  type: AgentType;
  assignmentId: string | null;
  policyType: AgentPolicyType;
  policyPreset: PolicyPresetId;
  autonomyLevel: AutonomyLevel;
  objectiveLabel: string;
  objectiveDescription: string;
  communicationPeers: string[];
}

export interface CreateAutonomyTaskInput {
  name: string;
  description: string;
  capability: AgentCapability;
  priority: number;
  deadlineOffsetSeconds: number | null;
  resourceRequirementUnits: number;
  dependencyTaskIds: string[];
}

export interface PolicyUpdatePatch {
  type?: AgentPolicyType;
  preset?: PolicyPresetId;
  weights?: Partial<Agent["policy"]["weights"]>;
  thresholds?: Partial<Agent["policy"]["thresholds"]>;
  riskTolerance?: number;
  cooperationWeight?: number;
  adaptationEnabled?: boolean;
}

export interface AutonomyStore {
  activeTab: AutonomyWorkspaceTab;
  initialized: boolean;
  initializedScenarioId: string | null;
  snapshot: AgentRuntimeSnapshot | null;
  selectedAgentId: string | null;
  selectedDecisionId: string | null;
  policyComparison: PolicyComparisonResult | null;
  strategyComparison: PolicyComparisonResult | null;
  demandSurgeApplied: boolean;
  tutorialOpen: boolean;
  activity: AutonomyActivity;
  notice: string | null;
  error: string | null;

  initializeRuntime(options?: { force?: boolean }): void;
  resetRuntime(): void;
  tickFromSimulation(options?: { force?: boolean }): void;
  startSimulation(): void;
  applyExperimentSetup(experimentId: AgentExperimentId): void;
  ensureActiveMode(): void;
  initializeTwinRuntime(): void;
  stepTwinExperiment(): void;
  runPolicyComparison(): void;
  runStrategyComparison(): void;

  setActiveTab(tab: AutonomyWorkspaceTab): void;
  selectAgent(agentId: string | null): void;
  selectDecision(decisionId: string | null): void;
  openTutorial(): void;
  closeTutorial(): void;
  resetActivity(): void;
  clearNotice(): void;

  createAgent(input: CreateAutonomyAgentInput): { ok: boolean; reason?: string };
  addTask(input: CreateAutonomyTaskInput): { ok: boolean; reason?: string };
  updatePolicy(agentId: string, patch: PolicyUpdatePatch): { ok: boolean; reason?: string };
  updateConstraints(agentId: string, patch: Partial<Agent["constraints"]>): { ok: boolean; reason?: string };
  updateObjectives(agentId: string, objectiveLabel: string, objectiveDescription: string): { ok: boolean; reason?: string };
  updatePeers(agentId: string, peers: string[]): { ok: boolean; reason?: string };
  updateAutonomyLevel(agentId: string, level: AutonomyLevel): { ok: boolean; reason?: string };
  setAgentPaused(agentId: string, paused: boolean): void;
  pauseAll(): void;
  resumeAll(): void;
  setAutonomyEnabled(enabled: boolean): void;
  setApprovalRequirement(risk: ActionRisk, required: boolean): { ok: boolean; reason?: string };
  resetAdaptation(agentId: string): void;
  approveDecision(decisionId: string, note: string | null): { ok: boolean; reason?: string };
  rejectDecision(decisionId: string, note: string | null): { ok: boolean; reason?: string };
  overrideDecision(decisionId: string, note: string | null): { ok: boolean; reason?: string };
}

let runtime: AgentRuntime | null = null;
let initializedScenarioId: string | null = null;
let mode: AgentRuntimeSnapshot["mode"] = "active-simulation";
let lastDisruptionSignature = "";
let inspectedDecisionIds = new Set<string>();

function nowSimSeconds(): number {
  if (mode === "isolated-digital-twin") {
    return useRealWorldStore.getState().twinSnapshot?.state.simulationTimeSeconds ?? 0;
  }
  return useSimulationStore.getState().simulationState.simulationTimeSeconds;
}

function currentState() {
  if (mode === "isolated-digital-twin") {
    return useRealWorldStore.getState().twinSnapshot?.state ?? null;
  }
  return useSimulationStore.getState().simulationState;
}

function currentUnixSeconds(): number | undefined {
  if (mode === "isolated-digital-twin") {
    const snapshot = useRealWorldStore.getState().twinSnapshot;
    return snapshot === null ? undefined : snapshot.state.epochUnixSeconds + snapshot.state.simulationTimeSeconds;
  }
  const state = useSimulationStore.getState().simulationState;
  return state.epochUnixSeconds + state.simulationTimeSeconds;
}

function portResultFromSimulation(outcome: { accepted: boolean; reason?: string }): { accepted: boolean; reason?: string; eventId?: string } {
  if (!outcome.accepted) return { accepted: false, reason: outcome.reason };
  const latest = useSimulationStore.getState().simulationState.eventHistory.at(-1);
  return { accepted: true, eventId: latest?.id };
}

function createActivePort(): AgentCommandPort {
  return {
    getSimulationState: () => useSimulationStore.getState().simulationState,
    setDemand(node: NetworkNodeRef, demandMbps: number, options?: { priority?: DemandPriority }) {
      const state = useSimulationStore.getState().simulationState;
      if (options?.priority !== undefined && state.operations !== null && state.operations !== undefined) {
        const result = useOperationsStore.getState().setDemand(node, options.priority, demandMbps);
        return { accepted: result.accepted, reason: result.reason, eventId: result.eventId };
      }
      return portResultFromSimulation(useSimulationStore.getState().setDemand(node, demandMbps));
    },
    setAllocationPolicy(policy: DemandAllocationPolicy) {
      const result = useOperationsStore.getState().setAllocationPolicy(policy);
      return { accepted: result.accepted, reason: result.reason };
    },
    disableSatellite(satelliteId: string, reason: string) {
      return portResultFromSimulation(useSimulationStore.getState().disableSatellite(satelliteId, reason));
    },
    enableSatellite(satelliteId: string) {
      return portResultFromSimulation(useSimulationStore.getState().enableSatellite(satelliteId));
    },
    restoreSatellitePower(satelliteId: string) {
      return portResultFromSimulation(useSimulationStore.getState().restoreSatellitePower(satelliteId));
    },
    disableGroundStation(stationId: string, reason: string) {
      return portResultFromSimulation(useSimulationStore.getState().disableGroundStation(stationId, reason));
    },
    enableGroundStation(stationId: string) {
      return portResultFromSimulation(useSimulationStore.getState().enableGroundStation(stationId));
    },
    restoreCommunicationLink(linkId: string) {
      return portResultFromSimulation(useSimulationStore.getState().restoreCommunicationLink(linkId));
    },
    scheduleMaintenance(targetKind: "satellite" | "ground-station", targetId: string, durationSeconds: number) {
      const state = useSimulationStore.getState().simulationState;
      if (state.operations === null || state.operations === undefined) {
        return { accepted: false, reason: "The operations layer is not active." };
      }
      const result = useOperationsStore.getState().scheduleEvent({
        type: targetKind === "satellite" ? "satellite-maintenance" : "ground-station-maintenance",
        targetKind,
        targetId,
        scheduledAtSimSeconds: state.simulationTimeSeconds,
        parameters: { durationSeconds },
        label: "Agent-requested maintenance",
      });
      return { accepted: result.accepted, reason: result.reason };
    },
  };
}

function createTwinPort(): AgentCommandPort {
  return {
    getSimulationState: () => {
      const snapshot = useRealWorldStore.getState().twinSnapshot;
      if (snapshot === null) throw new RangeError("No isolated Digital Twin snapshot is loaded.");
      return snapshot.state;
    },
    setDemand(node: NetworkNodeRef, demandMbps: number, options?: { priority?: DemandPriority }) {
      void node;
      void demandMbps;
      void options;
      return {
        accepted: false,
        reason: "Digital Twin Mode exposes no demand control; the agent action is rejected without modifying sourced records.",
      };
    },
    setAllocationPolicy(policy: DemandAllocationPolicy) {
      void policy;
      return { accepted: false, reason: "Allocation policies are not exposed in isolated Digital Twin Mode." };
    },
    disableSatellite(satelliteId: string, reason: string) {
      void reason;
      const before = useRealWorldStore.getState().twinSnapshot;
      if (before === null) return { accepted: false, reason: "No isolated Digital Twin snapshot is loaded." };
      useRealWorldStore.getState().twinDisableSatellite(satelliteId);
      const after = useRealWorldStore.getState().twinSnapshot;
      const target = after?.state.satellites.find((satellite) => satellite.id === satelliteId);
      return target?.status === "offline"
        ? { accepted: true }
        : { accepted: false, reason: "The isolated twin rejected satellite disable." };
    },
    enableSatellite(satelliteId: string) {
      return this.restoreSatellitePower(satelliteId);
    },
    restoreSatellitePower(satelliteId: string) {
      const before = useRealWorldStore.getState().twinSnapshot;
      if (before === null) return { accepted: false, reason: "No isolated Digital Twin snapshot is loaded." };
      useRealWorldStore.getState().twinRestoreSatellite(satelliteId);
      const after = useRealWorldStore.getState().twinSnapshot;
      const previous = before.state.satellites.find((satellite) => satellite.id === satelliteId);
      const target = after?.state.satellites.find((satellite) => satellite.id === satelliteId);
      const changed = target !== undefined && previous !== undefined && (target.status !== "offline" || previous.status === "offline");
      return changed
        ? { accepted: true }
        : { accepted: false, reason: "The isolated twin did not change the satellite state." };
    },
    disableGroundStation(stationId: string, reason: string) {
      void reason;
      if (useRealWorldStore.getState().twinSnapshot === null) {
        return { accepted: false, reason: "No isolated Digital Twin snapshot is loaded." };
      }
      useRealWorldStore.getState().twinDisableStation(stationId);
      const after = useRealWorldStore.getState().twinSnapshot;
      const target = after?.state.groundStations.find((station) => station.id === stationId);
      return target?.status === "offline"
        ? { accepted: true }
        : { accepted: false, reason: "The isolated twin rejected ground-station disable." };
    },
    enableGroundStation(stationId: string) {
      const before = useRealWorldStore.getState().twinSnapshot;
      if (before === null) return { accepted: false, reason: "No isolated Digital Twin snapshot is loaded." };
      useRealWorldStore.getState().twinEnableStation(stationId);
      const after = useRealWorldStore.getState().twinSnapshot;
      const target = after?.state.groundStations.find((station) => station.id === stationId);
      return target !== undefined && target.status !== "offline"
        ? { accepted: true }
        : { accepted: false, reason: "The isolated twin did not restore the ground station." };
    },
    restoreCommunicationLink(linkId: string) {
      void linkId;
      return { accepted: false, reason: "Digital Twin Mode does not model manual link restoration." };
    },
    scheduleMaintenance(targetKind: "satellite" | "ground-station", targetId: string, durationSeconds: number) {
      void targetKind;
      void targetId;
      void durationSeconds;
      return { accepted: false, reason: "Scheduled maintenance is not exposed in isolated Digital Twin Mode." };
    },
  };
}

function activePortForCurrentMode(): AgentCommandPort {
  return mode === "isolated-digital-twin" ? createTwinPort() : createActivePort();
}

function sustainabilityObservation(): AgentObservation["sustainability"] {
  const store = useSustainabilityStore.getState();
  const objects = [...store.realObjects, ...store.hypotheticalObjects, ...store.debrisFragmentObjects];
  if (objects.length === 0) return null;
  const density = computeOrbitalDensity(objects);
  let densestRegion: string | null = null;
  let maxDensity = 0;
  for (const shell of density.altitudeShells) {
    const value = shell.objectsPerMillionKm3 ?? 0;
    if (densestRegion === null || value > maxDensity) {
      densestRegion = shell.label;
      maxDensity = value;
    }
  }
  const screening = store.screeningResult;
  return {
    objectCount: objects.length,
    densestRegion,
    maxDensityPerMillionKm3: maxDensity,
    conjunctionCount: screening === null ? null : screening.conjunctions.length,
    screeningAvailable: screening !== null,
    note:
      screening === null
        ? "Calculated orbital density from loaded objects; no conjunction screening result is loaded. This is not operational collision avoidance."
        : "Calculated density and loaded conjunction screening results; screening is an educational model, not certified collision avoidance.",
  };
}

function disruptionSignature(state: {
  satellites: readonly { id: string; status: string }[];
  groundStations: readonly { id: string; status: string }[];
  links: readonly { id: string; status: string }[];
}): string {
  const parts: string[] = [];
  for (const satellite of state.satellites) if (satellite.status === "offline") parts.push(`sat:${satellite.id}`);
  for (const station of state.groundStations) if (station.status === "offline") parts.push(`gs:${station.id}`);
  for (const link of state.links) if (link.status === "failed") parts.push(`link:${link.id}`);
  return parts.sort().join("|");
}

function policyForPreset(agent: Agent, type: AgentPolicyType, preset: PolicyPresetId): AgentPolicyConfig {
  const presetMeta = POLICY_PRESET_METADATA.find((entry) => entry.id === preset);
  const base = createDefaultPolicy({
    id: agent.policy.id,
    name: `${AGENT_TYPE_LABELS[agent.type]} policy`,
    type,
    agentType: agent.type,
    preset,
  });
  if (presetMeta !== undefined) base.weights = { ...presetMeta.weights };
  return base;
}

export const useAutonomyStore = create<AutonomyStore>()((set, get) => {
  const applyRuntimeSnapshot = (next: AgentRuntimeSnapshot): void => {
    set((state) => {
      const selectedAgentId =
        state.selectedAgentId !== null && next.agents.some((agent) => agent.id === state.selectedAgentId)
          ? state.selectedAgentId
          : (next.agents[0]?.id ?? null);
      return {
        snapshot: next,
        initialized: true,
        initializedScenarioId,
        selectedAgentId,
      };
    });
  };

  const tickActivity = (patch: Partial<AutonomyActivity>): void => {
    set((state) => ({ activity: { ...state.activity, ...patch } }));
  };

  return {
    activeTab: "network",
    initialized: false,
    initializedScenarioId: null,
    snapshot: null,
    selectedAgentId: null,
    selectedDecisionId: null,
    policyComparison: null,
    strategyComparison: null,
    demandSurgeApplied: false,
    tutorialOpen: false,
    activity: createEmptyAutonomyActivity(),
    notice: null,
    error: null,

    initializeRuntime(options = {}) {
      try {
        const simulation = useSimulationStore.getState();
        let state = simulation.simulationState;
        if (mode !== "isolated-digital-twin") {
          try {
            useOperationsStore.getState().ensureOperationsRun();
          } catch {
            // Operations setup is optional; agent actions still run through simulation.
          }
          state = useSimulationStore.getState().simulationState;
        }
        if (!options.force && runtime !== null && initializedScenarioId === simulation.activeScenario.id && mode === "active-simulation") {
          set({ initialized: true, snapshot: runtime.getSnapshot() });
          return;
        }
        mode = "active-simulation";
        runtime = new AgentRuntime({ mode: "active-simulation" });
        const agents = defaultAgentsForSimulationState(state, state.simulationTimeSeconds);
        const tasks = createDefaultMissionTasks(agents, state.simulationTimeSeconds);
        runtime.initialize({ agents, tasks, state, unixSeconds: state.epochUnixSeconds + state.simulationTimeSeconds });
        initializedScenarioId = simulation.activeScenario.id;
        lastDisruptionSignature = disruptionSignature(state);
        inspectedDecisionIds = new Set();
        applyRuntimeSnapshot(runtime.getSnapshot());
        set({ error: null, notice: "Agents initialized for the active scenario. The Operations layer is available for allocation and maintenance actions." });
        get().tickFromSimulation({ force: true });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Agent runtime could not be initialized." });
      }
    },

    resetRuntime() {
      runtime = null;
      initializedScenarioId = null;
      lastDisruptionSignature = "";
      inspectedDecisionIds = new Set();
      set({
        snapshot: null,
        selectedAgentId: null,
        selectedDecisionId: null,
        policyComparison: null,
        strategyComparison: null,
        demandSurgeApplied: false,
        initialized: false,
        activity: createEmptyAutonomyActivity(),
      });
      get().initializeRuntime({ force: true });
    },

    tickFromSimulation(options = {}) {
      if (runtime === null || mode === "isolated-policy") return;
      const state = currentState();
      if (state === null) return;
      const previous = get().snapshot;
      if (!options.force && previous !== null) {
        const interval = previous.scheduling.decisionIntervalSeconds;
        const last = previous.lastCycleAtSimSeconds;
        if (last !== null && state.simulationTimeSeconds >= last && state.simulationTimeSeconds - last + 1e-9 < interval) {
          return;
        }
      }
      try {
        const next = runtime.tick(
          {
            state,
            unixSeconds: currentUnixSeconds(),
            sustainability: mode === "isolated-digital-twin" ? null : sustainabilityObservation(),
            force: options.force === true,
          },
          activePortForCurrentMode(),
        );
        const signature = disruptionSignature(state);
        let activityPatch: Partial<AutonomyActivity> = {};
        if (signature.length > 0 && signature !== lastDisruptionSignature) {
          activityPatch = { ...activityPatch, disruptionsObserved: get().activity.disruptionsObserved + 1 };
        }
        lastDisruptionSignature = signature;
        const simulationRunning =
          mode === "isolated-digital-twin"
            ? useRealWorldStore.getState().twinSnapshot?.clockRunning ?? false
            : useSimulationStore.getState().clock.running;
        if (simulationRunning && !get().activity.simulationStarted) {
          activityPatch = { ...activityPatch, simulationStarted: true };
        }
        const prev = get().snapshot;
        const changed =
          options.force === true ||
          prev === null ||
          next.lastCycleAtSimSeconds !== prev.lastCycleAtSimSeconds ||
          next.agents.length !== prev.agents.length ||
          next.decisions.length !== prev.decisions.length ||
          next.messages.length !== prev.messages.length ||
          next.approvals.length !== prev.approvals.length ||
          next.tasks.some((task, index) => task.status !== prev.tasks[index]?.status);
        if (Object.keys(activityPatch).length > 0) {
          tickActivity(activityPatch);
        }
        if (changed) {
          applyRuntimeSnapshot(next);
        } else {
          set({ initialized: true, initializedScenarioId });
        }
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Agent cycle failed." });
      }
    },

    startSimulation() {
      try {
        useSimulationStore.getState().start();
        tickActivity({ simulationStarted: true, lastAction: "Simulation started for agent observation." });
        set({ notice: "Simulation started. Agents observe and act on the configured decision interval." });
        get().tickFromSimulation({ force: true });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Simulation could not be started." });
      }
    },

    ensureActiveMode() {
      if (mode === "active-simulation" && runtime !== null) return;
      get().initializeRuntime({ force: true });
    },

    applyExperimentSetup(experimentId) {
      if (runtime === null) get().initializeRuntime();
      if (mode !== "active-simulation") {
        set({ notice: "Switch to the active simulation before applying a guided experiment setup." });
        return;
      }
      const port = createActivePort();
      try {
        if (experimentId === "aut-network-under-disruption") {
          useOperationsStore.getState().ensureOperationsRun();
          const state = useSimulationStore.getState().simulationState;
          const satellite = [...state.satellites].sort((a, b) => a.id.localeCompare(b.id)).find((entry) => entry.status !== "offline");
          const stations = [...state.groundStations].sort((a, b) => a.id.localeCompare(b.id));
          if (satellite === undefined || stations.length === 0) {
            set({ error: "The active scenario needs at least one operational satellite and one ground station for this setup." });
            return;
          }
          port.disableSatellite(satellite.id, "Experiment B simulated satellite failure.");
          if (stations[0] !== undefined) port.disableGroundStation(stations[0]!.id, "Experiment B simulated ground-station outage.");
          if (stations[1] !== undefined) {
            port.setDemand({ kind: "ground-station", id: stations[1]!.id }, 900, { priority: "general" });
          }
          get().tickFromSimulation({ force: true });
          const after = useSimulationStore.getState().simulationState;
          const offlineCount =
            after.satellites.filter((entry) => entry.status === "offline").length +
            after.groundStations.filter((entry) => entry.status === "offline").length;
          tickActivity({
            disruptionsObserved: offlineCount > 0 ? get().activity.disruptionsObserved + 1 : get().activity.disruptionsObserved,
            lastAction: "Applied simulated satellite failure, station outage, and demand increase.",
          });
          set({ notice: "Simulated infrastructure disruption applied through existing simulation actions." });
          return;
        }
        if (experimentId === "aut-bandwidth-allocation") {
          const ensured = useOperationsStore.getState().ensureOperationsRun();
          if (!ensured.accepted) {
            set({ error: ensured.reason ?? "Operations layer could not be started." });
            return;
          }
          const state = useSimulationStore.getState().simulationState;
          const station = [...state.groundStations].sort((a, b) => a.id.localeCompare(b.id))[0];
          if (station === undefined) {
            set({ error: "The active scenario needs a ground station for the bandwidth setup." });
            return;
          }
          const result = useOperationsStore.getState().setDemand({ kind: "ground-station", id: station.id }, "general", 1200);
          if (!result.accepted) {
            set({ error: result.reason ?? "Demand surge could not be applied." });
            return;
          }
          set({ demandSurgeApplied: true });
          tickActivity({ lastAction: "Applied simulated 1200 Mbps general demand surge." });
          set({ notice: `Demand surge applied to ${station.name}. Compare agent policies in the Autonomy Laboratory.` });
          get().tickFromSimulation({ force: true });
          return;
        }
        set({ notice: "This experiment uses the existing agents and simulation state. Follow the steps in the experiment panel." });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Experiment setup failed." });
      }
    },

    initializeTwinRuntime() {
      const twin = useRealWorldStore.getState().twinSnapshot;
      if (twin === null) {
        set({ error: "Load a Digital Twin in the Real-World workspace first. Agents never modify real catalog records." });
        return;
      }
      mode = "isolated-digital-twin";
      runtime = new AgentRuntime({
        mode: "isolated-digital-twin",
        notes: [
          "Isolated Digital Twin multi-agent runtime. All agent assumptions and actions apply only to the isolated twin.",
          "Real catalog records are never modified. Digital Twin Mode does not expose demand or allocation-policy controls.",
        ],
      });
      const agents = defaultAgentsForSimulationState(twin.state, twin.state.simulationTimeSeconds);
      const tasks = createDefaultMissionTasks(agents, twin.state.simulationTimeSeconds);
      runtime.initialize({
        agents,
        tasks,
        state: twin.state,
        unixSeconds: twin.state.epochUnixSeconds + twin.state.simulationTimeSeconds,
      });
      initializedScenarioId = `twin:${twin.name}`;
      lastDisruptionSignature = disruptionSignature(twin.state);
      inspectedDecisionIds = new Set();
      applyRuntimeSnapshot(runtime.getSnapshot());
      set({ error: null, notice: "Isolated Digital Twin agent runtime initialized. Sourced records are untouched." });
      get().tickFromSimulation({ force: true });
    },

    stepTwinExperiment() {
      if (mode !== "isolated-digital-twin" || runtime === null) {
        set({ error: "Initialize the isolated Digital Twin agents first." });
        return;
      }
      useRealWorldStore.getState().twinStepOnce();
      get().tickFromSimulation({ force: true });
    },

    runPolicyComparison() {
      try {
        const scenario: ScenarioDefinition = useSimulationStore.getState().activeScenario;
        const result = runPolicyComparison({
          scenario,
          configs: defaultPolicyComparisonConfigs(),
          durationSimSeconds: 120,
          decisionIntervalSeconds: 5,
        });
        set({ policyComparison: result, error: null, notice: "Four deterministic policies compared under identical scenario initial state and event sequence." });
        tickActivity({ policyComparisonRuns: get().activity.policyComparisonRuns + 1, lastAction: "Ran policy comparison under identical conditions." });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Policy comparison failed." });
      }
    },

    runStrategyComparison() {
      try {
        const scenario = useSimulationStore.getState().activeScenario;
        const result = runPolicyComparison({
          scenario,
          configs: autonomyStrategyComparisonConfigs(),
          durationSimSeconds: 120,
          decisionIntervalSeconds: 5,
        });
        set({ strategyComparison: result, error: null, notice: "Manual, recommendation-only, supervised, and constrained control compared under identical conditions." });
        tickActivity({ autonomyStrategyRuns: get().activity.autonomyStrategyRuns + 1, lastAction: "Ran autonomy strategy comparison." });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Autonomy strategy comparison failed." });
      }
    },

    setActiveTab(tab) {
      set({ activeTab: tab });
    },

    selectAgent(agentId) {
      set({ selectedAgentId: agentId });
    },

    selectDecision(decisionId) {
      set({ selectedDecisionId: decisionId });
      if (decisionId !== null && !inspectedDecisionIds.has(decisionId)) {
        inspectedDecisionIds.add(decisionId);
        tickActivity({ decisionsInspected: get().activity.decisionsInspected + 1 });
      }
    },

    openTutorial() {
      set({ tutorialOpen: true });
    },

    closeTutorial() {
      set({ tutorialOpen: false });
    },

    resetActivity() {
      inspectedDecisionIds = new Set();
      set({ activity: createEmptyAutonomyActivity(), policyComparison: null, strategyComparison: null, demandSurgeApplied: false });
    },

    clearNotice() {
      set({ notice: null });
    },

    createAgent(input) {
      if (runtime === null) {
        return { ok: false, reason: "Initialize the runtime first." };
      }
      try {
        const state = currentState();
        if (state === null) return { ok: false, reason: "No simulation state is available." };
        const name = input.name.trim();
        if (name.length === 0) return { ok: false, reason: "Agent name is required." };
        let assignment: Agent["assignment"];
        if (input.type === "satellite-operations") {
          const id = input.assignmentId;
          if (id === null || !state.satellites.some((satellite) => satellite.id === id)) {
            return { ok: false, reason: "Select an existing satellite for a satellite operations agent." };
          }
          if (get().snapshot?.agents.some((agent) => agent.type === input.type && agent.assignment.kind === "satellite" && agent.assignment.id === id)) {
            return { ok: false, reason: "That satellite already has a satellite operations agent." };
          }
          assignment = { kind: "satellite", id };
        } else if (input.type === "ground-station-operations") {
          const id = input.assignmentId;
          if (id === null || !state.groundStations.some((station) => station.id === id)) {
            return { ok: false, reason: "Select an existing ground station for a ground station operations agent." };
          }
          if (get().snapshot?.agents.some((agent) => agent.type === input.type && agent.assignment.kind === "ground-station" && agent.assignment.id === id)) {
            return { ok: false, reason: "That ground station already has a ground station operations agent." };
          }
          assignment = { kind: "ground-station", id };
        } else if (input.type === "network-coordination") {
          assignment = { kind: "network", id: null };
        } else if (input.type === "mission-management") {
          assignment = { kind: "mission", id: null };
        } else if (input.type === "sustainability-monitoring") {
          assignment = { kind: "sustainability", id: null };
        } else {
          assignment = { kind: "recovery", id: null };
        }
        const existingIds = runtime.getSnapshot().agents.map((agent) => agent.id);
        const id = uniqueAgentId(input.type.split("-")[0] ?? "custom", existingIds);
        const objectiveLabel = input.objectiveLabel.trim();
        const objectiveDescription = input.objectiveDescription.trim();
        const objectives: AgentObjective[] =
          objectiveLabel.length > 0 && objectiveDescription.length > 0
            ? [{ id: `objective-${id}-1`, label: objectiveLabel, description: objectiveDescription }]
            : AGENT_OBJECTIVES[input.type].map((objective) => ({ ...objective }));
        const validPeers = input.communicationPeers.filter((peer) => existingIds.includes(peer));
        const agent = createAgent({
          id,
          name,
          type: input.type,
          assignment,
          policyType: input.policyType,
          policyPreset: input.policyPreset,
          autonomyLevel: input.autonomyLevel,
          objectives,
          communicationPeers: validPeers,
          atSimSeconds: nowSimSeconds(),
        });
        const next = runtime.addAgent(agent);
        applyRuntimeSnapshot(next);
        tickActivity({
          createdAgents: get().activity.createdAgents + 1,
          configuredAgents: get().activity.configuredAgents + 1,
          lastAction: `Created ${AGENT_TYPE_LABELS[input.type]} agent ${name}.`,
        });
        set({ selectedAgentId: id, notice: `Agent ${name} created and assigned.`, error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Agent could not be created.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    addTask(input) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const snapshot = runtime.getSnapshot();
        const name = input.name.trim();
        if (name.length === 0) return { ok: false, reason: "Task name is required." };
        const now = nowSimSeconds();
        const existingIds = snapshot.tasks.map((task) => task.id);
        let index = existingIds.length + 1;
        let id = `task-custom-${index}`;
        while (existingIds.includes(id)) {
          index += 1;
          id = `task-custom-${index}`;
        }
        const dependencies = input.dependencyTaskIds.filter((taskId) => existingIds.includes(taskId));
        const task = createAgentTask({
          id,
          name,
          description: input.description.trim().length > 0 ? input.description.trim() : `Custom agent task assigned by capability.`,
          requiredCapabilities: [input.capability],
          priority: Math.min(5, Math.max(1, Math.round(input.priority))),
          startAtSimSeconds: now,
          deadlineSimSeconds: input.deadlineOffsetSeconds === null ? null : now + Math.max(1, input.deadlineOffsetSeconds),
          dependencies,
          resourceRequirementUnits: Math.max(0, input.resourceRequirementUnits),
          completionConditions: [{ kind: "agent-completed-cycle", threshold: 1 }],
          atSimSeconds: now,
        });
        const next = runtime.addTask(task);
        applyRuntimeSnapshot(next);
        tickActivity({ createdTasks: get().activity.createdTasks + 1, lastAction: `Created task ${name} requiring ${input.capability}.` });
        set({ notice: `Task ${name} created. The task scheduler will assign a capable agent.`, error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Task could not be created.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    updatePolicy(agentId, patch) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const snapshot = runtime.getSnapshot();
        const agent = snapshot.agents.find((entry) => entry.id === agentId);
        if (agent === undefined) return { ok: false, reason: "Agent not found." };
        const preset = patch.preset;
        let nextPolicy: AgentPolicyConfig;
        if (preset !== undefined || patch.type !== undefined) {
          nextPolicy = policyForPreset(agent, patch.type ?? agent.policy.type, preset ?? "balanced");
        } else {
          nextPolicy = clonePolicy(agent.policy);
        }
        if (patch.weights !== undefined) {
          nextPolicy.weights = { ...nextPolicy.weights, ...patch.weights };
          nextPolicy.baseWeights = { ...nextPolicy.weights };
        }
        if (patch.thresholds !== undefined) {
          nextPolicy.thresholds = { ...nextPolicy.thresholds, ...patch.thresholds };
        }
        if (patch.riskTolerance !== undefined) nextPolicy.riskTolerance = patch.riskTolerance;
        if (patch.cooperationWeight !== undefined) nextPolicy.cooperationWeight = patch.cooperationWeight;
        if (patch.adaptationEnabled !== undefined) nextPolicy.adaptationEnabled = patch.adaptationEnabled;
        nextPolicy.name = `${AGENT_TYPE_LABELS[agent.type]} ${nextPolicy.type} policy`;
        const errors = validatePolicyConfig(nextPolicy);
        if (errors.length > 0) {
          set({ error: errors.join(" ") });
          return { ok: false, reason: errors.join(" ") };
        }
        const next = runtime.setAgentPolicy(agentId, nextPolicy);
        applyRuntimeSnapshot(next);
        tickActivity({ configuredAgents: get().activity.configuredAgents + 1, lastAction: `Updated policy for ${agent.name}.` });
        set({ notice: `Policy updated for ${agent.name}.`, error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Policy could not be updated.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    updateConstraints(agentId, patch) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const next = runtime.updateAgentConstraints(agentId, patch);
        applyRuntimeSnapshot(next);
        tickActivity({ configuredAgents: get().activity.configuredAgents + 1, lastAction: "Updated agent operating constraints." });
        set({ notice: "Agent constraints updated.", error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Constraints could not be updated.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    updateObjectives(agentId, objectiveLabel, objectiveDescription) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const label = objectiveLabel.trim();
        const description = objectiveDescription.trim();
        if (label.length === 0 || description.length === 0) {
          const reason = "Objective label and description are required.";
          set({ error: reason });
          return { ok: false, reason };
        }
        const snapshot = runtime.getSnapshot();
        const agent = snapshot.agents.find((entry) => entry.id === agentId);
        if (agent === undefined) return { ok: false, reason: "Agent not found." };
        const next = runtime.updateAgentObjectives(agentId, [
          { id: `objective-${agentId}-1`, label, description },
          ...agent.objectives.slice(1),
        ]);
        applyRuntimeSnapshot(next);
        tickActivity({ configuredAgents: get().activity.configuredAgents + 1, lastAction: "Updated agent objective." });
        set({ notice: "Agent objective updated.", error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Objective could not be updated.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    updatePeers(agentId, peers) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const next = runtime.updateAgentPeers(agentId, peers);
        applyRuntimeSnapshot(next);
        tickActivity({ configuredAgents: get().activity.configuredAgents + 1, lastAction: "Updated agent communication peers." });
        set({ notice: "Communication peers updated. Messages still use modeled network paths and capacity.", error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Peers could not be updated.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    updateAutonomyLevel(agentId, level) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const next = runtime.updateAgentAutonomyLevel(agentId, level as AutonomyLevel);
        applyRuntimeSnapshot(next);
        tickActivity({ autonomyLevelChanged: true, configuredAgents: get().activity.configuredAgents + 1, lastAction: `Set autonomy Level ${level}.` });
        set({ notice: `Agent autonomy level set to Level ${level}.`, error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Autonomy level could not be updated.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    setAgentPaused(agentId, paused) {
      if (runtime === null) return;
      const next = runtime.setAgentPaused(agentId, paused, nowSimSeconds(), null);
      applyRuntimeSnapshot(next);
      tickActivity({ lastAction: `${paused ? "Paused" : "Resumed"} agent ${agentId}.` });
    },

    pauseAll() {
      if (runtime === null) return;
      const next = runtime.pauseAll(nowSimSeconds(), null);
      applyRuntimeSnapshot(next);
      tickActivity({ lastAction: "Paused all agents." });
    },

    resumeAll() {
      if (runtime === null) return;
      const next = runtime.resumeAll(nowSimSeconds(), null);
      applyRuntimeSnapshot(next);
      tickActivity({ lastAction: "Resumed all agents." });
    },

    setAutonomyEnabled(enabled) {
      if (runtime === null) return;
      const next = runtime.setAutonomyEnabled(enabled, nowSimSeconds(), null);
      applyRuntimeSnapshot(next);
      tickActivity({ lastAction: enabled ? "Enabled autonomy." : "Disabled autonomy; operational actions blocked." });
      set({ notice: enabled ? "Autonomy enabled within configured constraints." : "Autonomy disabled. Agents can observe but cannot execute operational actions." });
    },

    setApprovalRequirement(risk, required) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const next = runtime.setApprovalRequirement(risk, required, nowSimSeconds(), null);
        applyRuntimeSnapshot(next);
        set({ notice: `${risk} actions now ${required ? "require" : "do not require"} approval. Restricted actions always require approval.`, error: null });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Approval rule could not be updated.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    resetAdaptation(agentId) {
      if (runtime === null) return;
      try {
        const next = runtime.resetAgentAdaptation(agentId, nowSimSeconds());
        applyRuntimeSnapshot(next);
        set({ notice: "Policy adaptation reset to configured baseline weights.", error: null });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Adaptation could not be reset." });
      }
    },

    approveDecision(decisionId, note) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const result = runtime.approveDecision(decisionId, nowSimSeconds(), note, activePortForCurrentMode());
        applyRuntimeSnapshot(runtime.getSnapshot());
        if (result.ok) {
          tickActivity({ approvalsResolved: get().activity.approvalsResolved + 1, lastAction: "Approved pending agent action." });
          set({ notice: result.executed ? "Action approved and executed through existing simulation controls." : `Action approved${result.reason === null ? "." : `; execution did not occur: ${result.reason}`}`, error: null });
        } else {
          set({ error: result.reason ?? "Decision could not be approved." });
        }
        return { ok: result.ok, reason: result.reason ?? undefined };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Approval failed.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    rejectDecision(decisionId, note) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const result = runtime.rejectDecision(decisionId, nowSimSeconds(), note);
        applyRuntimeSnapshot(runtime.getSnapshot());
        if (result.ok) {
          tickActivity({ approvalsResolved: get().activity.approvalsResolved + 1, lastAction: "Rejected pending agent action." });
          set({ notice: "Action rejected. No simulation action was executed.", error: null });
        } else {
          set({ error: result.reason ?? "Decision could not be rejected." });
        }
        return { ok: result.ok, reason: result.reason ?? undefined };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Rejection failed.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },

    overrideDecision(decisionId, note) {
      if (runtime === null) return { ok: false, reason: "Initialize the runtime first." };
      try {
        const result = runtime.overrideDecision(decisionId, nowSimSeconds(), note);
        applyRuntimeSnapshot(runtime.getSnapshot());
        if (result.ok) {
          tickActivity({ overridesPerformed: get().activity.overridesPerformed + 1, lastAction: "Recorded human override of agent decision." });
          set({ notice: "Decision overridden and recorded in the audit log.", error: null });
        } else {
          set({ error: result.reason ?? "Decision could not be overridden." });
        }
        return { ok: result.ok, reason: result.reason ?? undefined };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Override failed.";
        set({ error: reason });
        return { ok: false, reason };
      }
    },
  };
});

export function autonomySchedulingDefaults(): AgentSchedulingConfig {
  return { decisionIntervalSeconds: 5, actionCooldownSeconds: 20, messageHopDelaySeconds: 2 };
}
