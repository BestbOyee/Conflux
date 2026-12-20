/**
 * Scenario persistence on top of a StorageAdapter.
 *
 * Stored format (key `conflux.scenarios.v1`) is a versioned JSON envelope:
 *   { "version": 1, "scenarios": SavedScenario[] }
 * Corrupt or foreign data is treated as an empty list. Writes report success
 * through a boolean; failures never throw.
 */

import type { SavedScenario } from "@/types/scenarios";
import {
  createDefaultStorageAdapter,
  type StorageAdapter,
} from "@/lib/storage/storageAdapter";

export const SCENARIO_STORAGE_KEY = "conflux.scenarios.v1";
const SCENARIO_SCHEMA_VERSION = 1;

interface ScenarioEnvelope {
  version: number;
  scenarios: SavedScenario[];
}

export interface ScenarioStorage {
  list(): SavedScenario[];
  get(id: string): SavedScenario | null;
  save(scenario: SavedScenario): boolean;
  remove(id: string): boolean;
}

function isSavedScenario(value: unknown): value is SavedScenario {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.trim().length > 0 &&
    typeof candidate.name === "string" &&
    typeof candidate.description === "string" &&
    typeof candidate.createdAtIso === "string" &&
    typeof candidate.simulationConfig === "object" &&
    candidate.simulationConfig !== null &&
    Array.isArray(candidate.satellites) &&
    Array.isArray(candidate.groundStations)
  );
}

function readEnvelope(adapter: StorageAdapter): SavedScenario[] {
  const raw = adapter.getItem(SCENARIO_STORAGE_KEY);
  if (raw === null) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return [];
    }
    const envelope = parsed as Partial<ScenarioEnvelope>;
    if (envelope.version !== SCENARIO_SCHEMA_VERSION || !Array.isArray(envelope.scenarios)) {
      return [];
    }
    return envelope.scenarios.filter(isSavedScenario);
  } catch {
    return [];
  }
}

function writeEnvelope(adapter: StorageAdapter, scenarios: SavedScenario[]): boolean {
  const envelope: ScenarioEnvelope = {
    version: SCENARIO_SCHEMA_VERSION,
    scenarios,
  };
  return adapter.setItem(SCENARIO_STORAGE_KEY, JSON.stringify(envelope));
}

export function createScenarioStorage(adapter: StorageAdapter): ScenarioStorage {
  return {
    list() {
      return readEnvelope(adapter);
    },
    get(id) {
      return readEnvelope(adapter).find((scenario) => scenario.id === id) ?? null;
    },
    save(scenario) {
      if (!isSavedScenario(scenario)) {
        return false;
      }
      const scenarios = readEnvelope(adapter);
      const existingIndex = scenarios.findIndex((entry) => entry.id === scenario.id);
      if (existingIndex >= 0) {
        scenarios[existingIndex] = scenario;
      } else {
        scenarios.push(scenario);
      }
      return writeEnvelope(adapter, scenarios);
    },
    remove(id) {
      const scenarios = readEnvelope(adapter);
      const remaining = scenarios.filter((entry) => entry.id !== id);
      if (remaining.length === scenarios.length) {
        return true;
      }
      return writeEnvelope(adapter, remaining);
    },
  };
}

/** Application-wide scenario storage. Falls back to memory when storage is unavailable. */
export const scenarioStorage: ScenarioStorage = createScenarioStorage(createDefaultStorageAdapter());
