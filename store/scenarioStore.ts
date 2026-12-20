/**
 * Scenario selection and saved-scenario state.
 *
 * Persistence is delegated to lib/storage/scenarioStorage.ts. There are no
 * predefined experiments yet; the scenario registry arrives in Phase 5.
 */

import { create } from "zustand";
import { scenarioStorage } from "@/lib/storage/scenarioStorage";
import type { SavedScenario } from "@/types/scenarios";

export interface ScenarioStore {
  activeScenarioId: string | null;
  savedScenarios: SavedScenario[];
  setActiveScenario(id: string | null): void;
  /** Reload saved scenarios from the storage adapter. */
  refreshSavedScenarios(): void;
  /** Persist a scenario. Returns false when storage rejects the write. */
  saveScenario(scenario: SavedScenario): boolean;
  /** Delete a saved scenario. Returns false when storage rejects the write. */
  deleteSavedScenario(id: string): boolean;
}

export const useScenarioStore = create<ScenarioStore>()((set) => ({
  activeScenarioId: null,
  savedScenarios: [],

  setActiveScenario(id) {
    set({ activeScenarioId: id });
  },

  refreshSavedScenarios() {
    set({ savedScenarios: scenarioStorage.list() });
  },

  saveScenario(scenario) {
    const saved = scenarioStorage.save(scenario);
    if (saved) {
      set({ savedScenarios: scenarioStorage.list() });
    }
    return saved;
  },

  deleteSavedScenario(id) {
    const removed = scenarioStorage.remove(id);
    if (removed) {
      set((state) => ({
        savedScenarios: state.savedScenarios.filter((scenario) => scenario.id !== id),
        activeScenarioId: state.activeScenarioId === id ? null : state.activeScenarioId,
      }));
    }
    return removed;
  },
}));
