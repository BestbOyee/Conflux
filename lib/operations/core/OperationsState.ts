/**
 * Pure operations run state helpers: creation, normalization, cloning, and
 * setup-to-run conversion. No React, Zustand, or Three.js imports.
 */

import { MAX_NODE_DEMAND_MBPS } from "@/lib/simulation/shared/constants";
import { assertFiniteNonNegative, assertFinitePositive } from "@/lib/simulation/shared/validation";
import {
  OPERATIONS_DEFAULT_BUDGET_UNITS,
  OPERATIONS_DEFAULT_DURATION_SECONDS,
  OPERATIONS_DEFAULT_TELEMETRY_INTERVAL_SECONDS,
  OPERATIONS_MAX_DURATION_SECONDS,
  OPERATIONS_MIN_DURATION_SECONDS,
  DEMAND_PRIORITY_ORDER,
  DEMAND_ALLOCATION_POLICIES,
} from "./OperationsConfig";
import { createScheduledOperationsEvent, isOperationsEventType } from "./OperationsEvent";
import type {
  ActiveMaintenanceWindow,
  OperationsBudgetState,
  OperationsMission,
  OperationsRunState,
  OperationsScheduledEvent,
  OperationsSetup,
  OperationsTelemetrySample,
} from "@/types/operations";
import type { DemandAllocationPolicy, DemandPriority } from "@/types/network";

export interface CreateOperationsRunInput {
  id: string;
  label: string;
  durationSimSeconds?: number;
  budgetTotalUnits?: number;
  telemetryIntervalSeconds?: number;
  allocationPolicy?: DemandAllocationPolicy;
  demandByNodeKeyByPriority?: Record<string, Partial<Record<DemandPriority, number>>>;
  schedule?: OperationsScheduledEvent[];
  missions?: OperationsMission[];
  challengeId?: string | null;
  interSatelliteLinksEnabled?: boolean;
  startedAtSimSeconds?: number;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function normalizeDemandProfiles(
  input: Record<string, Partial<Record<DemandPriority, number>>> | undefined,
): Record<string, Partial<Record<DemandPriority, number>>> {
  const result: Record<string, Partial<Record<DemandPriority, number>>> = {};
  if (input === undefined) return result;
  for (const key of Object.keys(input).sort()) {
    if (key.trim().length === 0) {
      throw new RangeError("Demand profile node keys must be non-empty.");
    }
    const profile = input[key];
    if (profile === undefined) continue;
    const normalized: Partial<Record<DemandPriority, number>> = {};
    for (const priority of DEMAND_PRIORITY_ORDER) {
      const value = profile[priority];
      if (value === undefined) continue;
      assertFiniteNonNegative(value, `demandByNodeKeyByPriority["${key}"].${priority}`);
      if (value > MAX_NODE_DEMAND_MBPS) {
        throw new RangeError(
          `demandByNodeKeyByPriority["${key}"].${priority} must be at most ${MAX_NODE_DEMAND_MBPS} Mbps.`,
        );
      }
      normalized[priority] = value;
    }
    result[key] = normalized;
  }
  return result;
}

export function isDemandAllocationPolicy(value: unknown): value is DemandAllocationPolicy {
  return typeof value === "string" && (DEMAND_ALLOCATION_POLICIES as readonly string[]).includes(value);
}

export function isDemandPriority(value: unknown): value is DemandPriority {
  return typeof value === "string" && (DEMAND_PRIORITY_ORDER as readonly string[]).includes(value);
}

/**
 * Build a validated operations run state. Throws RangeError for invalid values.
 */
export function createOperationsRunState(input: CreateOperationsRunInput): OperationsRunState {
  if (input.id.trim().length === 0) {
    throw new RangeError("Operations run id must be a non-empty string.");
  }
  if (input.label.trim().length === 0) {
    throw new RangeError("Operations run label must be a non-empty string.");
  }
  const durationSimSeconds = input.durationSimSeconds ?? OPERATIONS_DEFAULT_DURATION_SECONDS;
  assertFinitePositive(durationSimSeconds, "durationSimSeconds");
  if (durationSimSeconds < 1 || durationSimSeconds > OPERATIONS_MAX_DURATION_SECONDS) {
    throw new RangeError(
      `durationSimSeconds must be between 1 and ${OPERATIONS_MAX_DURATION_SECONDS}.`,
    );
  }
  const budgetTotalUnits = input.budgetTotalUnits ?? OPERATIONS_DEFAULT_BUDGET_UNITS;
  assertFiniteNonNegative(budgetTotalUnits, "budgetTotalUnits");
  const telemetryIntervalSeconds =
    input.telemetryIntervalSeconds ?? OPERATIONS_DEFAULT_TELEMETRY_INTERVAL_SECONDS;
  assertFinitePositive(telemetryIntervalSeconds, "telemetryIntervalSeconds");
  const startedAtSimSeconds = input.startedAtSimSeconds ?? 0;
  assertFiniteNonNegative(startedAtSimSeconds, "startedAtSimSeconds");
  const allocationPolicy = input.allocationPolicy ?? "priority";
  if (!isDemandAllocationPolicy(allocationPolicy)) {
    throw new RangeError(`Unknown allocation policy "${String(allocationPolicy)}".`);
  }

  const schedule = (input.schedule ?? []).map((event) => cloneJson(event));
  const seenIds = new Set<string>();
  for (const event of schedule) {
    if (event.id.trim().length === 0) {
      throw new RangeError("Scheduled operations events require non-empty ids.");
    }
    if (seenIds.has(event.id)) {
      throw new RangeError(`Duplicate scheduled operations event id "${event.id}".`);
    }
    seenIds.add(event.id);
  }

  const missions = (input.missions ?? []).map((mission) => cloneJson(mission));
  const missionIds = new Set<string>();
  for (const mission of missions) {
    if (mission.id.trim().length === 0) {
      throw new RangeError("Missions require non-empty ids.");
    }
    if (missionIds.has(mission.id)) {
      throw new RangeError(`Duplicate mission id "${mission.id}".`);
    }
    missionIds.add(mission.id);
  }

  return {
    id: input.id,
    label: input.label,
    startedAtSimSeconds,
    durationSimSeconds,
    completed: false,
    completedAtSimSeconds: null,
    schedule,
    allocationPolicy,
    demandByNodeKeyByPriority: normalizeDemandProfiles(input.demandByNodeKeyByPriority),
    missions,
    telemetry: [],
    telemetryIntervalSeconds,
    lastTelemetryAtSimSeconds: startedAtSimSeconds,
    budget: {
      totalUnits: budgetTotalUnits,
      spentUnits: 0,
    },
    activeMaintenance: [],
    challengeId: input.challengeId ?? null,
    interSatelliteLinksEnabled: input.interSatelliteLinksEnabled ?? false,
  };
}

/** Deep-clone operations run state so isolated evaluations never share mutable data. */
export function cloneOperationsRunState(run: OperationsRunState): OperationsRunState {
  return cloneJson(run);
}

/**
 * Validate and normalize operations state loaded from an initial state or
 * isolated copy. Throws RangeError for malformed values.
 */
export function normalizeOperationsRunState(run: OperationsRunState): OperationsRunState {
  if (typeof run !== "object" || run === null) {
    throw new RangeError("operations state must be an object or null.");
  }
  if (typeof run.id !== "string" || run.id.trim().length === 0) {
    throw new RangeError("operations.id must be a non-empty string.");
  }
  const base = createOperationsRunState({
    id: run.id,
    label: run.label,
    durationSimSeconds: run.durationSimSeconds,
    budgetTotalUnits: run.budget.totalUnits,
    telemetryIntervalSeconds: run.telemetryIntervalSeconds,
    allocationPolicy: run.allocationPolicy,
    demandByNodeKeyByPriority: run.demandByNodeKeyByPriority,
    schedule: run.schedule,
    missions: run.missions,
    challengeId: run.challengeId,
    interSatelliteLinksEnabled: run.interSatelliteLinksEnabled,
    startedAtSimSeconds: run.startedAtSimSeconds,
  });
  const telemetry = Array.isArray(run.telemetry) ? cloneJson(run.telemetry) : [];
  const activeMaintenance: ActiveMaintenanceWindow[] = Array.isArray(run.activeMaintenance)
    ? cloneJson(run.activeMaintenance)
    : [];
  const budget: OperationsBudgetState = {
    totalUnits: run.budget.totalUnits,
    spentUnits: run.budget.spentUnits,
  };
  assertFiniteNonNegative(budget.spentUnits, "operations.budget.spentUnits");
  const lastTelemetryAtSimSeconds =
    typeof run.lastTelemetryAtSimSeconds === "number" && Number.isFinite(run.lastTelemetryAtSimSeconds)
      ? run.lastTelemetryAtSimSeconds
      : run.startedAtSimSeconds;
  return {
    ...base,
    completed: run.completed === true,
    completedAtSimSeconds:
      typeof run.completedAtSimSeconds === "number" && Number.isFinite(run.completedAtSimSeconds)
        ? run.completedAtSimSeconds
        : null,
    telemetry: telemetry as OperationsTelemetrySample[],
    lastTelemetryAtSimSeconds,
    budget,
    activeMaintenance,
  };
}

export interface OperationsSetupOptions {
  scenarioId: string;
  label: string;
  interSatelliteLinksEnabled: boolean;
}

/** Build an initial operations run state from a scenario's operations setup. */
export function createOperationsRunStateFromSetup(
  setup: OperationsSetup,
  options: OperationsSetupOptions,
): OperationsRunState {
  const schedule = (setup.schedule ?? []).map((event) => {
    const created = createScheduledOperationsEvent({
      id: event.id,
      type: event.type,
      label: event.label,
      targetKind: event.targetKind,
      targetId: event.targetId,
      scheduledAtSimSeconds: event.scheduledAtSimSeconds,
      source: event.source,
      generatedByEventId: event.generatedByEventId,
      parameters: event.parameters as never,
    });
    return created;
  });
  const run = createOperationsRunState({
    id: `${options.scenarioId}-operations`,
    label: `${options.label} operations`,
    durationSimSeconds: setup.durationSimSeconds,
    budgetTotalUnits: setup.budgetTotalUnits,
    telemetryIntervalSeconds: setup.telemetryIntervalSeconds,
    allocationPolicy: setup.allocationPolicy,
    demandByNodeKeyByPriority: setup.demandByNodeKeyByPriority,
    schedule,
    missions: setup.missions,
    challengeId: setup.challengeId ?? null,
    interSatelliteLinksEnabled: options.interSatelliteLinksEnabled,
    startedAtSimSeconds: 0,
  });
  return run;
}

/** Clamp a positive duration into the configurable range used by the UI. */
export function clampOperationsDurationSeconds(durationSimSeconds: number): number {
  if (!Number.isFinite(durationSimSeconds)) {
    return OPERATIONS_DEFAULT_DURATION_SECONDS;
  }
  return Math.min(
    OPERATIONS_MAX_DURATION_SECONDS,
    Math.max(OPERATIONS_MIN_DURATION_SECONDS, Math.round(durationSimSeconds)),
  );
}

/** True when a value looks like a supported operations event type string. */
export function isValidOperationsEventTypeValue(value: unknown): boolean {
  return isOperationsEventType(value);
}
