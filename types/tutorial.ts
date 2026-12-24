/**
 * CONFLUX Academy tutorial contracts.
 *
 * Tutorial state is separate from simulation state. Conditions are evaluated
 * against an observation snapshot of the real application plus actions the
 * user performed since the current step started. No tutorial condition
 * invents simulation values.
 */

import type { AnalyticsTabId, InspectorTabId, LayerVisibility, WorkspaceMode } from "./interface";
import type {
  EntitySelection,
  SimulationEventRecord,
  SimulationEventType,
  SimulationMetrics,
} from "./simulation";

export type TutorialMissionId =
  | "space-environment"
  | "build-network"
  | "cause-disruption"
  | "measure-resilience"
  | "engineer-system"
  | "operations-control";

export type TutorialEntityKind = EntitySelection["kind"];

export type TutorialTargetViewport = "rotate" | "zoom";

export type TutorialParameterName = "time-rate" | "layer-visibility" | "affected-highlight";

export type TutorialActionId =
  | "review-event"
  | "run-comparison"
  | "create-mission"
  | "schedule-event"
  | "advance-time"
  | "respond-warning"
  | "evaluate-mission";

export type TutorialDisruptionKind =
  | "satellite-disabled"
  | "ground-station-disabled"
  | "communication-failure";

export type TutorialMetricId =
  | "activeLinks"
  | "failedLinks"
  | "connectedComponents"
  | "isolatedNodes"
  | "satellitesWithoutGroundConnection"
  | "groundReachableSatellites"
  | "operationalSatellites"
  | "operationalGroundStations"
  | "unservedDemandMbps"
  | "overloadedLinkCount"
  | "overloadedNodeCount";

export type TutorialMetricComparison = "gt" | "gte" | "lt" | "lte" | "eq" | "nonzero" | "zero";

/** Optional requirement that must hold before a step can complete. */
export interface TutorialSimulationRequirement {
  scenarioId?: string;
  minSatellites?: number;
  minGroundStations?: number;
  description: string;
}

/** Interface element(s) highlighted by a step. First visible selector wins. */
export interface TutorialTarget {
  selectors: readonly string[];
  label: string;
}

export type TutorialCondition =
  | { type: "action"; action: TutorialActionId }
  | { type: "viewport"; interaction: TutorialTargetViewport }
  | {
      type: "selection";
      entityKind: TutorialEntityKind;
      /** For links, require a specific link type in the live network snapshot. */
      linkType?: "satellite-ground" | "inter-satellite";
      /** Require the selected node to have at least one active link. */
      requireActiveLink?: boolean;
    }
  | {
      type: "panel";
      route?: string;
      workspaceMode?: WorkspaceMode;
      inspectorTab?: InspectorTabId;
      analyticsTab?: AnalyticsTabId;
    }
  | { type: "parameter-change"; parameter: TutorialParameterName }
  | {
      type: "disruption";
      kind: TutorialDisruptionKind;
      /** Require the recorded event to have removed or affected at least one link. */
      requireAffectedLinks?: boolean;
      /** Require the recorded event to include at least one indirect consequence. */
      requireConsequences?: boolean;
    }
  | {
      type: "metric";
      metric: TutorialMetricId;
      comparison: TutorialMetricComparison;
      /** Threshold for gt/gte/lt/lte comparisons. */
      value?: number;
      /** Compare the current snapshot against the captured baseline instead. */
      relativeToBaseline?: boolean;
    }
  | {
      type: "optimization";
      /** "completed" accepts either feasible or no-feasible-solution results. */
      status?: "feasible" | "no-feasible-solution" | "completed";
    }
  | {
      type: "event-reviewed";
      eventType?: SimulationEventType;
      requireAffectedLinks?: boolean;
      requireConsequences?: boolean;
    }
  | { type: "explanation-opened"; explanationId: string }
  | { type: "all"; conditions: readonly TutorialCondition[] }
  | { type: "any"; conditions: readonly TutorialCondition[] };

/**
 * Branching next-step rule. Rules are evaluated in order. `"next-step"` means
 * the next step in the mission and `"mission-complete"` ends the mission.
 */
export interface TutorialNextRule {
  when?: TutorialCondition;
  to: string;
}

export interface TutorialStep {
  id: string;
  missionId: TutorialMissionId;
  title: string;
  instruction: string;
  detail?: string;
  /** Concept ids rendered as inline explanation buttons on the step card. */
  explanationIds?: readonly string[];
  target?: TutorialTarget;
  completion: TutorialCondition;
  completionMessage: string;
  /** Shown while the step is not yet validated. */
  hint?: string;
  simulationRequirement?: TutorialSimulationRequirement;
  /** Optional branching. Without a matching rule, progression is sequential. */
  next?: readonly TutorialNextRule[];
  /** Defaults to true. Core interaction steps set false. */
  allowSkip?: boolean;
}

export type TutorialScenarioSetupPolicy =
  | "always"
  | "if-missing"
  | "if-no-ground-stations"
  | "unless-user-disruption";

export interface TutorialMissionEntry {
  route: string;
  workspaceMode?: WorkspaceMode;
  inspectorTab?: InspectorTabId;
  analyticsTab?: AnalyticsTabId;
  scenario?: {
    scenarioId: string;
    policy: TutorialScenarioSetupPolicy;
  };
}

export interface TutorialMission {
  id: TutorialMissionId;
  order: number;
  title: string;
  tagline: string;
  summary: string;
  outcome: string;
  estimatedMinutes: number;
  entry: TutorialMissionEntry;
  /** Registered scenario this mission reuses, when it has one. */
  linkedScenarioId?: string;
  concepts: readonly string[];
  steps: readonly TutorialStep[];
  completionSummary: string;
}

/** Persisted tutorial progress. Independent from simulation and scenarios. */
export interface TutorialProgress {
  activeMissionId: TutorialMissionId | null;
  activeStepId: string | null;
  stepComplete: boolean;
  completedMissionIds: TutorialMissionId[];
  skippedStepIds: string[];
  /** Overlay visibility and pause state. Progress is kept while hidden. */
  overlayVisible: boolean;
  paused: boolean;
  /** True after the learner has started any mission. */
  started: boolean;
}

/** Minimal live-network node projection used by tutorial conditions. */
export interface TutorialNodeSnapshot {
  id: string;
  status: string;
}

export interface TutorialLinkSnapshot {
  id: string;
  type: "satellite-ground" | "inter-satellite";
  status: string;
  sourceKind: string;
  sourceId: string;
  destinationKind: string;
  destinationId: string;
}

export interface TutorialOptimizerSnapshot {
  scenarioId: string;
  status: "feasible" | "no-feasible-solution";
}

/** Snapshot of the real application state evaluated by the tutorial engine. */
export interface TutorialObservation {
  route: string;
  workspaceMode: WorkspaceMode;
  inspectorTab: InspectorTabId;
  analyticsTab: AnalyticsTabId;
  activeScenarioId: string;
  selectedEntity: EntitySelection | null;
  satellites: readonly TutorialNodeSnapshot[];
  groundStations: readonly TutorialNodeSnapshot[];
  links: readonly TutorialLinkSnapshot[];
  metrics: SimulationMetrics | null;
  baselineMetrics: SimulationMetrics | null;
  eventHistory: readonly SimulationEventRecord[];
  optimizer: TutorialOptimizerSnapshot | null;
  layerVisibility: LayerVisibility;
}

/** User interactions recorded since the current step started. */
export interface TutorialSessionSnapshot {
  actions: readonly string[];
  openedExplanationIds: readonly string[];
  parameterChanges: readonly TutorialParameterName[];
  viewport: { rotate: number; zoom: number };
}

/** Centralized concept explanation. */
export interface TutorialExplanation {
  id: string;
  term: string;
  category: "orbit" | "network" | "measurement" | "design" | "method";
  definition: string;
  whyItMatters: string;
  inConflux: string;
  example?: string;
  relatedIds: readonly string[];
}

/** Centralized interface/entity explanation for "What am I looking at?". */
export interface InterfaceExplanation {
  id: string;
  label: string;
  whatItIs: string;
  whatItDoes: string;
  whyItMatters: string;
  simulationEffect: string;
  terminology: readonly string[];
  conceptIds: readonly string[];
}
