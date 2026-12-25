/**
 * Mitigation policy / strategy presets and Clean Up Earth's Orbit challenge
 * definitions. All presets are hypothetical scenario configurations.
 */

import type {
  PopulationCounts,
  SustainabilityScenarioInput,
  SustainabilityRegionId,
} from "@/types/sustainability";
import {
  clonePopulationCounts,
  createHypotheticalBaselineCounts,
  createPolicyScenarioInput,
  HYPOTHETICAL_BASELINE_NOTE,
} from "./SustainabilityScenario";

export type CleanupStrategyId =
  | "reduce-deployment"
  | "improve-disposal"
  | "active-removal"
  | "balanced"
  | "custom";

export interface CleanupStrategyDefinition {
  id: CleanupStrategyId;
  name: string;
  description: string;
  interventionSummary: string[];
}

export const CLEANUP_CHALLENGE = {
  id: "cleanup-earth-orbit",
  title: "Clean Up Earth's Orbit",
  subtitle: "Debris mitigation engineering challenge",
  description:
    "Investigate a hypothetical crowded orbital environment, select a debris mitigation strategy, configure the intervention, run an isolated long-term simulation and compare the result with a no-intervention baseline.",
  durationYears: 20,
  baselineLabel: "SIMULATED HYPOTHETICAL BASELINE" as const,
  baselineNote: HYPOTHETICAL_BASELINE_NOTE,
  workflow: [
    "Inspect the orbital population and its region distribution (Orbital Environment tab).",
    "Examine modeled regions with elevated congestion and density.",
    "Generate hypothetical debris or inspect a conjunction to understand close-approach workload (optional but recommended).",
    "Select a mitigation strategy below and configure the intervention assumptions.",
    "Run the isolated long-term simulation.",
    "Compare the resulting environment with the no-intervention baseline and read the tradeoffs.",
  ],
} as const;

export const CLEANUP_STRATEGIES: readonly CleanupStrategyDefinition[] = [
  {
    id: "reduce-deployment",
    name: "Reduce future deployment rates",
    description: "Deploy fewer new satellites and retire them responsibly.",
    interventionSummary: [
      "90 new satellites deployed per year (half of the unrestricted preset)",
      "8% annual retirement; 60% disposal compliance with 3-year delay",
      "6 modeled debris fragments per year from 2 events per year",
      "No active debris removal mission",
    ],
  },
  {
    id: "improve-disposal",
    name: "Improve end-of-life disposal",
    description: "Keep deployment unchanged but raise disposal compliance and retirement.",
    interventionSummary: [
      "180 new satellites deployed per year",
      "10% annual retirement; 95% disposal compliance with 2-year delay",
      "8 modeled debris fragments per year from 2 events per year",
      "No active debris removal mission",
    ],
  },
  {
    id: "active-removal",
    name: "Active debris-removal mission",
    description: "Add a hypothetical removal mission targeting LEO debris and derelicts.",
    interventionSummary: [
      "Unrestricted deployment assumptions retained",
      "Active removal: up to 60 objects/year in LEO after a 2-year lead time",
      "85% removal success fraction; 40 relative resource units per removed object",
      "Low disposal compliance (20%)",
    ],
  },
  {
    id: "balanced",
    name: "Balanced mitigation",
    description: "Combine responsible deployment, high disposal compliance and a smaller removal mission.",
    interventionSummary: [
      "110 new satellites deployed per year",
      "9% annual retirement; 95% disposal compliance with 2-year delay",
      "6 modeled debris fragments per year from 2 events per year",
      "Active removal: up to 20 objects/year in LEO after a 3-year lead time, 80% success, 45 relative units per object",
    ],
  },
];

function baseDistribution(): Record<SustainabilityRegionId, number> {
  return { leo: 0.75, meo: 0.06, geo: 0.17, high: 0.02 };
}

export interface CleanupScenarioOptions {
  baseline?: PopulationCounts;
  baselineLabel?: SustainabilityScenarioInput["baselineLabel"];
  baselineNote?: string;
  durationYears?: number;
  overrides?: Partial<SustainabilityScenarioInput>;
}

/** Build a hypothetical mitigation scenario for a strategy preset. */
export function buildCleanupScenarioInput(
  strategyId: CleanupStrategyId,
  options: CleanupScenarioOptions = {},
): SustainabilityScenarioInput {
  const baseline = options.baseline ?? createHypotheticalBaselineCounts();
  const base = createPolicyScenarioInput({
    policy: "unrestricted-growth",
    baseline,
    baselineLabel: options.baselineLabel ?? CLEANUP_CHALLENGE.baselineLabel,
    baselineNote: options.baselineNote ?? CLEANUP_CHALLENGE.baselineNote,
    durationYears: options.durationYears ?? CLEANUP_CHALLENGE.durationYears,
    overrides: {
      id: `cleanup-${strategyId}`,
      name:
        strategyId === "custom"
          ? "Clean Up Earth's Orbit — custom strategy"
          : `Clean Up Earth's Orbit — ${CLEANUP_STRATEGIES.find((entry) => entry.id === strategyId)?.name ?? strategyId}`,
      policy: "custom",
    },
  });
  switch (strategyId) {
    case "reduce-deployment":
      return {
        ...base,
        deploymentPerYear: 90,
        annualRetirementRate: 0.08,
        disposalCompliance: 0.6,
        disposalDelayYears: 3,
        debrisGenerationPerYear: 6,
        debrisEventsPerYear: 2,
        removal: {
          enabled: false,
          targetRemovalsPerYear: 0,
          missionLeadTimeYears: 0,
          successFraction: 0,
          resourceCostUnitsPerObject: 0,
          targetRegion: "all",
        },
        ...(options.overrides ?? {}),
      };
    case "improve-disposal":
      return {
        ...base,
        deploymentPerYear: 180,
        annualRetirementRate: 0.1,
        disposalCompliance: 0.95,
        disposalDelayYears: 2,
        debrisGenerationPerYear: 8,
        debrisEventsPerYear: 2,
        removal: {
          enabled: false,
          targetRemovalsPerYear: 0,
          missionLeadTimeYears: 0,
          successFraction: 0,
          resourceCostUnitsPerObject: 0,
          targetRegion: "all",
        },
        ...(options.overrides ?? {}),
      };
    case "active-removal":
      return {
        ...base,
        deploymentPerYear: 180,
        annualRetirementRate: 0.06,
        disposalCompliance: 0.2,
        disposalDelayYears: 4,
        debrisGenerationPerYear: 12,
        debrisEventsPerYear: 3,
        removal: {
          enabled: true,
          targetRemovalsPerYear: 60,
          missionLeadTimeYears: 2,
          successFraction: 0.85,
          resourceCostUnitsPerObject: 40,
          targetRegion: "leo",
        },
        ...(options.overrides ?? {}),
      };
    case "balanced":
      return {
        ...base,
        deploymentPerYear: 110,
        annualRetirementRate: 0.09,
        disposalCompliance: 0.95,
        disposalDelayYears: 2,
        debrisGenerationPerYear: 6,
        debrisEventsPerYear: 2,
        removal: {
          enabled: true,
          targetRemovalsPerYear: 20,
          missionLeadTimeYears: 3,
          successFraction: 0.8,
          resourceCostUnitsPerObject: 45,
          targetRegion: "leo",
        },
        ...(options.overrides ?? {}),
      };
    case "custom":
    default:
      return { ...base, ...(options.overrides ?? {}) };
  }
}

export function cleanupStrategyLabel(strategyId: CleanupStrategyId): string {
  if (strategyId === "custom") return "Custom strategy";
  return CLEANUP_STRATEGIES.find((entry) => entry.id === strategyId)?.name ?? strategyId;
}

/** A clean copy of the hypothetical baseline for UI editing. */
export function cleanupBaseline(): PopulationCounts {
  return clonePopulationCounts(createHypotheticalBaselineCounts());
}

export const ALTITUDE_DISTRIBUTION_PRESETS: readonly {
  id: string;
  label: string;
  description: string;
  distribution: Record<SustainabilityRegionId, number>;
}[] = [
  {
    id: "balanced",
    label: "Balanced",
    description: "75% LEO, 6% MEO, 17% GEO, 2% high.",
    distribution: { ...baseDistribution() },
  },
  {
    id: "leo-heavy",
    label: "LEO-heavy",
    description: "90% LEO, 4% MEO, 5% GEO, 1% high.",
    distribution: { leo: 0.9, meo: 0.04, geo: 0.05, high: 0.01 },
  },
  {
    id: "spread",
    label: "Spread across regions",
    description: "50% LEO, 20% MEO, 20% GEO, 10% high.",
    distribution: { leo: 0.5, meo: 0.2, geo: 0.2, high: 0.1 },
  },
];
