"use client";

import { create } from "zustand";
import { DEFAULT_RESILIENCE_WEIGHTS } from "@/lib/simulation/analysis/defaults";
import type {
  InfrastructureConfiguration,
  OptimizationResult,
  ResilienceWeights,
} from "@/types/analysis";
import { DEFAULT_COVERAGE_UI } from "@/components/analytics/types";
import type { CoverageUiState } from "@/components/analytics/types";

export type AnalyticsTabId =
  | "overview"
  | "bottlenecks"
  | "optimize"
  | "design"
  | "compare"
  | "time";

interface StoredOptimizerResult {
  scenarioId: string;
  settingsKey: string;
  result: OptimizationResult;
}

interface StoredDesign {
  scenarioId: string;
  config: InfrastructureConfiguration;
}

interface AnalyticsWorkspaceState {
  activeTab: AnalyticsTabId;
  weights: ResilienceWeights;
  coverage: CoverageUiState;
  optimizerResult: StoredOptimizerResult | null;
  customDesign: StoredDesign | null;
  criteriaOpen: boolean;
  setActiveTab: (tab: AnalyticsTabId) => void;
  setWeights: (weights: ResilienceWeights) => void;
  setCoverage: (coverage: CoverageUiState) => void;
  setStoredOptimizer: (stored: StoredOptimizerResult | null) => void;
  setStoredDesign: (stored: StoredDesign | null) => void;
  toggleCriteria: () => void;
}

/**
 * Workspace UI state kept outside the component tree so results survive a
 * round-trip to the 3D simulation workspace (for highlight/preview) and back.
 * Results are validated against the active scenario and analysis settings
 * before they are displayed.
 */
export const useAnalyticsStore = create<AnalyticsWorkspaceState>((set) => ({
  activeTab: "overview",
  weights: { ...DEFAULT_RESILIENCE_WEIGHTS },
  coverage: DEFAULT_COVERAGE_UI,
  optimizerResult: null,
  customDesign: null,
  criteriaOpen: false,
  setActiveTab: (activeTab) => set({ activeTab }),
  setWeights: (weights) => set({ weights }),
  setCoverage: (coverage) => set({ coverage }),
  setStoredOptimizer: (optimizerResult) => set({ optimizerResult }),
  setStoredDesign: (customDesign) => set({ customDesign }),
  toggleCriteria: () => set((state) => ({ criteriaOpen: !state.criteriaOpen })),
}));
