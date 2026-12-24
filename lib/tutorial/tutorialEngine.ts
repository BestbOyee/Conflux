/**
 * Pure CONFLUX Academy tutorial engine.
 *
 * It contains no React, Zustand, storage, or simulation imports. Every
 * completion decision is a pure function of a live application observation and
 * the user interactions recorded since the current step started.
 */

import type { SimulationEventType } from "@/types/simulation";
import type {
  TutorialCondition,
  TutorialDisruptionKind,
  TutorialMission,
  TutorialMissionId,
  TutorialObservation,
  TutorialProgress,
  TutorialSessionSnapshot,
  TutorialSimulationRequirement,
  TutorialStep,
} from "@/types/tutorial";
import { TUTORIAL_MISSIONS } from "./tutorialMissions";
import { ALL_TUTORIAL_MISSIONS } from "./allTutorialMissions";

const DISRUPTION_EVENT_TYPES: Record<TutorialDisruptionKind, SimulationEventType> = {
  "satellite-disabled": "SATELLITE_DISABLED",
  "ground-station-disabled": "GROUND_STATION_DISABLED",
  "communication-failure": "COMMUNICATION_FAILURE",
};

export const EMPTY_TUTORIAL_SESSION: TutorialSessionSnapshot = {
  actions: [],
  openedExplanationIds: [],
  parameterChanges: [],
  viewport: { rotate: 0, zoom: 0 },
};

export const EMPTY_TUTORIAL_OBSERVATION: TutorialObservation = {
  route: "",
  workspaceMode: "simulation",
  inspectorTab: "inspect",
  analyticsTab: "overview",
  activeScenarioId: "",
  selectedEntity: null,
  satellites: [],
  groundStations: [],
  links: [],
  metrics: null,
  baselineMetrics: null,
  eventHistory: [],
  optimizer: null,
  layerVisibility: {
    earthSurface: true,
    atmosphere: true,
    orbitalTrajectories: true,
    satelliteMarkers: true,
    groundStationMarkers: true,
    activeLinks: true,
    networkConnectivity: false,
    geographicCoverage: false,
    failedInfrastructure: true,
    analyticalHighlights: true,
    environmentalEffects: true,
    disconnectedComponents: false,
    degradedCoverageAreas: false,
    congestedOrbitalRegions: false,
    criticalInfrastructure: false,
    vulnerableInfrastructure: false,
    dependencyConnections: false,
    capacityBottlenecks: false,
    coverageWeaknesses: false,
  },
};

export function createInitialTutorialProgress(): TutorialProgress {
  return {
    activeMissionId: null,
    activeStepId: null,
    stepComplete: false,
    completedMissionIds: [],
    skippedStepIds: [],
    overlayVisible: false,
    paused: false,
    started: false,
  };
}

export function getMissionById(id: string | null | undefined): TutorialMission | null {
  if (id === null || id === undefined) return null;
  return ALL_TUTORIAL_MISSIONS.find((mission) => mission.id === id) ?? null;
}

export function getStepById(stepId: string | null | undefined): TutorialStep | null {
  if (stepId === null || stepId === undefined) return null;
  for (const mission of ALL_TUTORIAL_MISSIONS) {
    const step = mission.steps.find((entry) => entry.id === stepId);
    if (step !== undefined) return step;
  }
  return null;
}

export function getMissionStep(
  missionId: TutorialMissionId,
  stepId: string | null | undefined,
): TutorialStep | null {
  if (stepId === null || stepId === undefined) return null;
  const mission = getMissionById(missionId);
  return mission?.steps.find((step) => step.id === stepId) ?? null;
}

export function getStepIndex(missionId: TutorialMissionId, stepId: string): number {
  const mission = getMissionById(missionId);
  return mission?.steps.findIndex((step) => step.id === stepId) ?? -1;
}

export function getFirstStep(missionId: TutorialMissionId): TutorialStep | null {
  return getMissionById(missionId)?.steps[0] ?? null;
}

export function getNextMissionId(missionId: TutorialMissionId): TutorialMissionId | null {
  const mission = getMissionById(missionId);
  if (mission === null) return null;
  const ordered = [...TUTORIAL_MISSIONS].sort((left, right) => left.order - right.order);
  const index = ordered.findIndex((entry) => entry.id === missionId);
  return ordered[index + 1]?.id ?? null;
}

export function isSimulationRequirementMet(
  requirement: TutorialSimulationRequirement | undefined,
  observation: TutorialObservation,
): boolean {
  if (requirement === undefined) return true;
  if (requirement.scenarioId !== undefined && observation.activeScenarioId !== requirement.scenarioId) {
    return false;
  }
  if (requirement.minSatellites !== undefined && observation.satellites.length < requirement.minSatellites) {
    return false;
  }
  if (
    requirement.minGroundStations !== undefined &&
    observation.groundStations.length < requirement.minGroundStations
  ) {
    return false;
  }
  return true;
}

function compareMetric(
  left: number,
  right: number,
  comparison: Extract<TutorialCondition, { type: "metric" }>["comparison"],
): boolean {
  const epsilon = 1e-9;
  switch (comparison) {
    case "gt":
      return left > right + epsilon;
    case "gte":
      return left >= right - epsilon;
    case "lt":
      return left < right - epsilon;
    case "lte":
      return left <= right + epsilon;
    case "eq":
      return Math.abs(left - right) <= epsilon;
    case "nonzero":
      return Math.abs(left) > epsilon;
    case "zero":
      return Math.abs(left) <= epsilon;
  }
}

function matchesPanel(
  condition: Extract<TutorialCondition, { type: "panel" }>,
  observation: TutorialObservation,
): boolean {
  if (condition.route !== undefined && observation.route !== condition.route) return false;
  if (
    condition.workspaceMode !== undefined &&
    observation.workspaceMode !== condition.workspaceMode
  ) {
    return false;
  }
  if (condition.inspectorTab !== undefined && observation.inspectorTab !== condition.inspectorTab) {
    return false;
  }
  if (condition.analyticsTab !== undefined && observation.analyticsTab !== condition.analyticsTab) {
    return false;
  }
  return true;
}

function matchesSelection(
  condition: Extract<TutorialCondition, { type: "selection" }>,
  observation: TutorialObservation,
): boolean {
  const selected = observation.selectedEntity;
  if (selected === null || selected.kind !== condition.entityKind) return false;

  if (condition.entityKind === "communication-link") {
    const link = observation.links.find((entry) => entry.id === selected.id);
    if (link === undefined) return false;
    if (condition.linkType !== undefined && link.type !== condition.linkType) return false;
    return true;
  }

  const nodes =
    condition.entityKind === "satellite" ? observation.satellites : observation.groundStations;
  if (!nodes.some((node) => node.id === selected.id)) return false;
  if (condition.requireActiveLink) {
    return observation.links.some(
      (link) =>
        link.status === "active" &&
        ((link.sourceKind === condition.entityKind && link.sourceId === selected.id) ||
          (link.destinationKind === condition.entityKind && link.destinationId === selected.id)),
    );
  }
  return true;
}

function matchesDisruption(
  condition: Extract<TutorialCondition, { type: "disruption" }>,
  observation: TutorialObservation,
): boolean {
  const eventType = DISRUPTION_EVENT_TYPES[condition.kind];
  return observation.eventHistory.some(
    (record) =>
      record.eventType === eventType &&
      record.source === "user" &&
      (condition.requireAffectedLinks !== true || record.affectedLinkIds.length > 0) &&
      (condition.requireConsequences !== true || record.consequences.length > 0),
  );
}

/**
 * Evaluate one completion condition against the current observation and the
 * user interactions recorded since the step started.
 */
export function evaluateCondition(
  condition: TutorialCondition,
  observation: TutorialObservation,
  session: TutorialSessionSnapshot,
): boolean {
  switch (condition.type) {
    case "action":
      return session.actions.includes(condition.action);
    case "viewport":
      return session.viewport[condition.interaction] > 0;
    case "selection":
      return matchesSelection(condition, observation);
    case "panel":
      return matchesPanel(condition, observation);
    case "parameter-change":
      return session.parameterChanges.includes(condition.parameter);
    case "disruption":
      return matchesDisruption(condition, observation);
    case "metric": {
      const current = observation.metrics?.[condition.metric];
      if (current === null || current === undefined) return false;
      if (condition.comparison === "nonzero") return compareMetric(current, 0, "nonzero");
      if (condition.comparison === "zero") return compareMetric(current, 0, "zero");
      if (condition.relativeToBaseline) {
        const baseline = observation.baselineMetrics?.[condition.metric];
        if (baseline === null || baseline === undefined) return false;
        return compareMetric(current, baseline, condition.comparison);
      }
      if (condition.value === undefined) return false;
      return compareMetric(current, condition.value, condition.comparison);
    }
    case "optimization": {
      if (observation.optimizer === null) return false;
      if (condition.status === undefined || condition.status === "completed") return true;
      return observation.optimizer.status === condition.status;
    }
    case "event-reviewed": {
      if (!session.actions.includes("review-event")) return false;
      return observation.eventHistory.some(
        (record) =>
          record.source === "user" &&
          (condition.eventType === undefined || record.eventType === condition.eventType) &&
          (condition.requireAffectedLinks !== true || record.affectedLinkIds.length > 0) &&
          (condition.requireConsequences !== true || record.consequences.length > 0),
      );
    }
    case "explanation-opened":
      return session.openedExplanationIds.includes(condition.explanationId);
    case "all":
      return condition.conditions.every((child) => evaluateCondition(child, observation, session));
    case "any":
      return condition.conditions.some((child) => evaluateCondition(child, observation, session));
  }
}

export function evaluateStepCompletion(
  step: TutorialStep,
  observation: TutorialObservation,
  session: TutorialSessionSnapshot,
): boolean {
  if (!isSimulationRequirementMet(step.simulationRequirement, observation)) {
    return false;
  }
  return evaluateCondition(step.completion, observation, session);
}

export function isStepSkippable(step: TutorialStep): boolean {
  return step.allowSkip !== false;
}

function nextStepInMission(mission: TutorialMission, stepId: string): string | "mission-complete" {
  const index = mission.steps.findIndex((step) => step.id === stepId);
  if (index < 0) return "mission-complete";
  return mission.steps[index + 1]?.id ?? "mission-complete";
}

/**
 * Resolve optional branching next-step logic. Rules are evaluated in order;
 * when no rule matches, progression is sequential.
 */
export function resolveNextStepId(
  mission: TutorialMission,
  step: TutorialStep,
  observation: TutorialObservation,
  session: TutorialSessionSnapshot,
): string | "mission-complete" {
  for (const rule of step.next ?? []) {
    if (rule.when !== undefined && !evaluateCondition(rule.when, observation, session)) {
      continue;
    }
    if (rule.to === "mission-complete") return "mission-complete";
    if (rule.to === "next-step") return nextStepInMission(mission, step.id);
    if (mission.steps.some((entry) => entry.id === rule.to)) return rule.to;
    return nextStepInMission(mission, step.id);
  }
  return nextStepInMission(mission, step.id);
}

function completeMission(progress: TutorialProgress, missionId: TutorialMissionId): TutorialProgress {
  return {
    ...progress,
    activeMissionId: missionId,
    activeStepId: null,
    stepComplete: false,
    completedMissionIds: progress.completedMissionIds.includes(missionId)
      ? progress.completedMissionIds
      : [...progress.completedMissionIds, missionId],
    overlayVisible: true,
    paused: false,
  };
}

function withMissionStarted(
  progress: TutorialProgress,
  missionId: TutorialMissionId,
): TutorialProgress {
  const mission = getMissionById(missionId);
  const first = mission?.steps[0] ?? null;
  const missionStepIds = new Set(mission?.steps.map((step) => step.id) ?? []);
  return {
    ...progress,
    activeMissionId: missionId,
    activeStepId: first?.id ?? null,
    stepComplete: false,
    completedMissionIds: progress.completedMissionIds.filter((id) => id !== missionId),
    skippedStepIds: progress.skippedStepIds.filter((stepId) => !missionStepIds.has(stepId)),
    overlayVisible: true,
    paused: false,
    started: progress.started || mission !== null,
  };
}

export function startMissionProgress(
  progress: TutorialProgress,
  missionId: TutorialMissionId,
): TutorialProgress {
  if (getMissionById(missionId) === null) return progress;
  return withMissionStarted(progress, missionId);
}

export function replayMissionProgress(
  progress: TutorialProgress,
  missionId: TutorialMissionId,
): TutorialProgress {
  if (getMissionById(missionId) === null) return progress;
  return withMissionStarted(progress, missionId);
}

export function completeStepProgress(
  progress: TutorialProgress,
  complete: boolean,
): TutorialProgress {
  return progress.stepComplete === complete ? progress : { ...progress, stepComplete: complete };
}

export function pauseTutorialProgress(progress: TutorialProgress): TutorialProgress {
  if (progress.activeMissionId === null) return progress;
  return { ...progress, paused: true };
}

export function resumeTutorialProgress(progress: TutorialProgress): TutorialProgress {
  if (progress.activeMissionId === null) return progress;
  return { ...progress, overlayVisible: true, paused: false };
}

export function exitTutorialProgress(progress: TutorialProgress): TutorialProgress {
  if (progress.activeMissionId === null) return progress;
  return { ...progress, overlayVisible: false, paused: false };
}

/**
 * Advance after a validated step. Does nothing unless the current step is
 * already complete; clicking Continue alone never completes a step.
 */
export function continueFromCurrentStep(
  progress: TutorialProgress,
  observation: TutorialObservation,
  session: TutorialSessionSnapshot,
): TutorialProgress {
  if (progress.activeMissionId === null || progress.activeStepId === null) return progress;
  if (!progress.stepComplete) return progress;
  const mission = getMissionById(progress.activeMissionId);
  const step = getMissionStep(progress.activeMissionId, progress.activeStepId);
  if (mission === null || step === null) return progress;
  const next = resolveNextStepId(mission, step, observation, session);
  if (next === "mission-complete") {
    return completeMission(progress, mission.id);
  }
  return {
    ...progress,
    activeStepId: next,
    stepComplete: false,
  };
}

/** Skip an optional step. Core steps set `allowSkip: false` and cannot skip. */
export function skipCurrentStepProgress(
  progress: TutorialProgress,
  observation: TutorialObservation,
  session: TutorialSessionSnapshot,
): TutorialProgress {
  if (progress.activeMissionId === null || progress.activeStepId === null) return progress;
  const mission = getMissionById(progress.activeMissionId);
  const step = getMissionStep(progress.activeMissionId, progress.activeStepId);
  if (mission === null || step === null || !isStepSkippable(step)) return progress;
  const skippedStepIds = progress.skippedStepIds.includes(step.id)
    ? progress.skippedStepIds
    : [...progress.skippedStepIds, step.id];
  const next = resolveNextStepId(mission, step, observation, session);
  if (next === "mission-complete") {
    return completeMission({ ...progress, skippedStepIds }, mission.id);
  }
  return {
    ...progress,
    skippedStepIds,
    activeStepId: next,
    stepComplete: false,
  };
}

/** Validate and normalize progress loaded from storage. Returns null if invalid. */
export function normalizeTutorialProgress(value: unknown): TutorialProgress | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (
    !Array.isArray(candidate.completedMissionIds) ||
    !Array.isArray(candidate.skippedStepIds) ||
    typeof candidate.stepComplete !== "boolean" ||
    typeof candidate.overlayVisible !== "boolean" ||
    typeof candidate.paused !== "boolean" ||
    typeof candidate.started !== "boolean"
  ) {
    return null;
  }
  const validMissionIds = new Set<TutorialMissionId>(ALL_TUTORIAL_MISSIONS.map((entry) => entry.id));
  const completedMissionIds = candidate.completedMissionIds.filter(
    (entry): entry is TutorialMissionId =>
      typeof entry === "string" && validMissionIds.has(entry as TutorialMissionId),
  );
  const skippedStepIds = candidate.skippedStepIds.filter(
    (entry): entry is string => typeof entry === "string" && getStepById(entry) !== null,
  );
  const base = {
    stepComplete: candidate.stepComplete,
    completedMissionIds: [...new Set(completedMissionIds)],
    skippedStepIds: [...new Set(skippedStepIds)],
    overlayVisible: candidate.overlayVisible,
    paused: candidate.paused,
    started: candidate.started,
  };

  if (candidate.activeMissionId === null && candidate.activeStepId === null) {
    return {
      ...base,
      activeMissionId: null,
      activeStepId: null,
      stepComplete: false,
      overlayVisible: false,
      paused: false,
    };
  }
  if (typeof candidate.activeMissionId !== "string") return null;
  const mission = getMissionById(candidate.activeMissionId);
  if (mission === null) return null;

  if (candidate.activeStepId === null) {
    // Mission-complete state: the mission has no active step.
    if (!completedMissionIds.includes(mission.id)) return null;
    if (candidate.stepComplete) return null;
    return {
      ...base,
      activeMissionId: mission.id,
      activeStepId: null,
      stepComplete: false,
    };
  }
  if (typeof candidate.activeStepId !== "string") return null;
  const step = mission.steps.find((entry) => entry.id === candidate.activeStepId);
  if (step === undefined) return null;
  return {
    ...base,
    activeMissionId: mission.id,
    activeStepId: step.id,
  };
}
