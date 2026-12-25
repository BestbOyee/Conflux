/**
 * Long-term orbital sustainability scenario inputs, validation and policy
 * presets.
 *
 * Every input in this model is a hypothetical scenario assumption, not a
 * prediction of real future deployment, debris generation or policy behavior.
 * The model is an annual mean-field accounting model; see
 * PopulationEvolution.ts and docs/SPACE_SUSTAINABILITY.md for included and
 * excluded physical processes.
 */

import type {
  PopulationCounts,
  RegionPopulationCounts,
  SustainabilityIntervention,
  SustainabilityPolicyId,
  SustainabilityRegionId,
  SustainabilityScenarioInput,
} from "@/types/sustainability";
import { SUSTAINABILITY_REGION_IDS } from "@/lib/sustainability/environment/OrbitalRegions";

export const DEFAULT_NATURAL_LIFETIME_YEARS: Record<SustainabilityRegionId, number> = Object.freeze({
  leo: 25,
  meo: 100,
  geo: 500,
  high: 1_000,
});

export const MAX_SUSTAINABILITY_DURATION_YEARS = 100;
export const MIN_SUSTAINABILITY_DURATION_YEARS = 1;

export function emptyRegionPopulationCounts(): RegionPopulationCounts {
  return {
    activeSatellites: 0,
    inactiveSatellites: 0,
    rocketBodies: 0,
    debris: 0,
    otherObjects: 0,
  };
}

export function createEmptyPopulationCounts(): PopulationCounts {
  return {
    leo: emptyRegionPopulationCounts(),
    meo: emptyRegionPopulationCounts(),
    geo: emptyRegionPopulationCounts(),
    high: emptyRegionPopulationCounts(),
  };
}

/**
 * Clearly labeled hypothetical starting population for Experiment D and the
 * Clean Up Earth's Orbit challenge. These numbers are illustrative scenario
 * inputs, not real debris measurements or a real catalog census.
 */
export const HYPOTHETICAL_BASELINE_POPULATION: PopulationCounts = Object.freeze({
  leo: { activeSatellites: 2_400, inactiveSatellites: 850, rocketBodies: 650, debris: 9_000, otherObjects: 0 },
  meo: { activeSatellites: 180, inactiveSatellites: 40, rocketBodies: 50, debris: 350, otherObjects: 0 },
  geo: { activeSatellites: 520, inactiveSatellites: 150, rocketBodies: 70, debris: 260, otherObjects: 0 },
  high: { activeSatellites: 30, inactiveSatellites: 20, rocketBodies: 10, debris: 90, otherObjects: 0 },
});

export const HYPOTHETICAL_BASELINE_NOTE =
  "SIMULATED hypothetical starting population created for CONFLUX experiments and the Clean Up Earth's Orbit challenge. These counts are illustrative scenario inputs, not real catalog or debris measurements.";

export function clonePopulationCounts(counts: PopulationCounts): PopulationCounts {
  return {
    leo: { ...counts.leo },
    meo: { ...counts.meo },
    geo: { ...counts.geo },
    high: { ...counts.high },
  };
}

export function createHypotheticalBaselineCounts(): PopulationCounts {
  return clonePopulationCounts(HYPOTHETICAL_BASELINE_POPULATION);
}

export interface SustainabilityPolicyDefinition {
  id: Exclude<SustainabilityPolicyId, "custom">;
  label: string;
  shortLabel: string;
  description: string;
  assumptionSummary: string[];
}

export const SUSTAINABILITY_POLICY_DEFINITIONS: readonly SustainabilityPolicyDefinition[] = [
  {
    id: "unrestricted-growth",
    label: "Scenario A — Unrestricted growth",
    shortLabel: "A · Unrestricted",
    description:
      "Satellite deployments increase without additional mitigation requirements. Disposal compliance is low and debris generation continues.",
    assumptionSummary: [
      "180 new active satellites deployed per year",
      "6% of active satellites retired per year",
      "10% end-of-life disposal compliance",
      "12 modeled debris fragments per year from 3 debris-generating events per year",
      "No active debris removal",
    ],
  },
  {
    id: "responsible-deployment",
    label: "Scenario B — Responsible deployment",
    shortLabel: "B · Responsible",
    description:
      "New infrastructure is deployed with improved retirement and disposal assumptions.",
    assumptionSummary: [
      "120 new active satellites deployed per year",
      "8% of active satellites retired per year",
      "90% end-of-life disposal compliance with a 2-year disposal delay",
      "4 modeled debris fragments per year from 1 debris-generating event per year",
      "No active debris removal",
    ],
  },
  {
    id: "active-debris-mitigation",
    label: "Scenario C — Active debris mitigation",
    shortLabel: "C · Active removal",
    description:
      "Responsible deployment assumptions plus a hypothetical active debris-removal mission that removes objects after a lead time.",
    assumptionSummary: [
      "Same deployment, retirement, disposal and debris assumptions as Scenario B",
      "Active removal mission targets up to 20 debris/derelict objects per year in LEO",
      "2-year mission lead time before removals begin",
      "80% removal success fraction; 35 relative resource units per successful removal",
    ],
  },
  {
    id: "high-density",
    label: "Scenario D — High-density orbital environment",
    shortLabel: "D · High density",
    description:
      "The scenario models increased infrastructure density and evaluates its effects.",
    assumptionSummary: [
      "320 new active satellites deployed per year",
      "5% of active satellites retired per year",
      "25% end-of-life disposal compliance with a 4-year disposal delay",
      "25 modeled debris fragments per year from 6 debris-generating events per year",
      "No active debris removal",
    ],
  },
];

function disabledRemoval(): SustainabilityIntervention {
  return {
    enabled: false,
    targetRemovalsPerYear: 0,
    missionLeadTimeYears: 0,
    successFraction: 0,
    resourceCostUnitsPerObject: 0,
    targetRegion: "all",
  };
}

const SIGNATURE_DISTRIBUTION: Record<SustainabilityRegionId, number> = Object.freeze({
  leo: 0.75,
  meo: 0.06,
  geo: 0.17,
  high: 0.02,
});

const HIGH_DENSITY_DISTRIBUTION: Record<SustainabilityRegionId, number> = Object.freeze({
  leo: 0.82,
  meo: 0.05,
  geo: 0.11,
  high: 0.02,
});

export function policyPresetInputs(
  policy: Exclude<SustainabilityPolicyId, "custom">,
): {
  deploymentPerYear: number;
  altitudeDistribution: Record<SustainabilityRegionId, number>;
  annualRetirementRate: number;
  disposalCompliance: number;
  disposalDelayYears: number;
  debrisGenerationPerYear: number;
  debrisEventsPerYear: number;
  removal: SustainabilityIntervention;
} {
  switch (policy) {
    case "unrestricted-growth":
      return {
        deploymentPerYear: 180,
        altitudeDistribution: { ...SIGNATURE_DISTRIBUTION },
        annualRetirementRate: 0.06,
        disposalCompliance: 0.1,
        disposalDelayYears: 5,
        debrisGenerationPerYear: 12,
        debrisEventsPerYear: 3,
        removal: disabledRemoval(),
      };
    case "responsible-deployment":
      return {
        deploymentPerYear: 120,
        altitudeDistribution: { ...SIGNATURE_DISTRIBUTION },
        annualRetirementRate: 0.08,
        disposalCompliance: 0.9,
        disposalDelayYears: 2,
        debrisGenerationPerYear: 4,
        debrisEventsPerYear: 1,
        removal: disabledRemoval(),
      };
    case "active-debris-mitigation":
      return {
        deploymentPerYear: 120,
        altitudeDistribution: { ...SIGNATURE_DISTRIBUTION },
        annualRetirementRate: 0.08,
        disposalCompliance: 0.9,
        disposalDelayYears: 2,
        debrisGenerationPerYear: 4,
        debrisEventsPerYear: 1,
        removal: {
          enabled: true,
          targetRemovalsPerYear: 20,
          missionLeadTimeYears: 2,
          successFraction: 0.8,
          resourceCostUnitsPerObject: 35,
          targetRegion: "leo",
        },
      };
    case "high-density":
      return {
        deploymentPerYear: 320,
        altitudeDistribution: { ...HIGH_DENSITY_DISTRIBUTION },
        annualRetirementRate: 0.05,
        disposalCompliance: 0.25,
        disposalDelayYears: 4,
        debrisGenerationPerYear: 25,
        debrisEventsPerYear: 6,
        removal: disabledRemoval(),
      };
    default:
      return {
        deploymentPerYear: 180,
        altitudeDistribution: { ...SIGNATURE_DISTRIBUTION },
        annualRetirementRate: 0.06,
        disposalCompliance: 0.1,
        disposalDelayYears: 5,
        debrisGenerationPerYear: 12,
        debrisEventsPerYear: 3,
        removal: disabledRemoval(),
      };
  }
}

export function createPolicyScenarioInput(args: {
  policy: Exclude<SustainabilityPolicyId, "custom">;
  baseline: PopulationCounts;
  baselineLabel: SustainabilityScenarioInput["baselineLabel"];
  baselineNote: string;
  durationYears?: number;
  naturalLifetimeYears?: Record<SustainabilityRegionId, number>;
  overrides?: Partial<SustainabilityScenarioInput>;
}): SustainabilityScenarioInput {
  const preset = policyPresetInputs(args.policy);
  const definition = SUSTAINABILITY_POLICY_DEFINITIONS.find((entry) => entry.id === args.policy);
  return {
    id: `sustainability-${args.policy}`,
    name: definition?.label ?? args.policy,
    policy: args.policy,
    baselineLabel: args.baselineLabel,
    baseline: clonePopulationCounts(args.baseline),
    baselineNote: args.baselineNote,
    durationYears: args.durationYears ?? 20,
    deploymentPerYear: preset.deploymentPerYear,
    altitudeDistribution: { ...preset.altitudeDistribution },
    annualRetirementRate: preset.annualRetirementRate,
    disposalCompliance: preset.disposalCompliance,
    disposalDelayYears: preset.disposalDelayYears,
    debrisGenerationPerYear: preset.debrisGenerationPerYear,
    debrisEventsPerYear: preset.debrisEventsPerYear,
    naturalLifetimeYears: { ...(args.naturalLifetimeYears ?? DEFAULT_NATURAL_LIFETIME_YEARS) },
    removal: { ...preset.removal },
    notes: ["Illustrative scenario inputs; not a prediction of actual future orbital behavior."],
    ...(args.overrides ?? {}),
  };
}

export function cloneScenarioInput(input: SustainabilityScenarioInput): SustainabilityScenarioInput {
  return {
    ...input,
    baseline: clonePopulationCounts(input.baseline),
    altitudeDistribution: { ...input.altitudeDistribution },
    naturalLifetimeYears: { ...input.naturalLifetimeYears },
    removal: { ...input.removal },
    notes: [...input.notes],
  };
}

function validateCount(value: number, label: string, errors: string[]): void {
  if (!Number.isFinite(value) || value < 0) {
    errors.push(`${label} must be a finite non-negative number.`);
  }
}

export function validateSustainabilityScenarioInput(input: SustainabilityScenarioInput): string[] {
  const errors: string[] = [];
  if (input.name.trim().length === 0) errors.push("Scenario name is required.");
  if (!Number.isFinite(input.durationYears) || !Number.isInteger(input.durationYears)) {
    errors.push("Duration must be a whole number of years.");
  } else if (
    input.durationYears < MIN_SUSTAINABILITY_DURATION_YEARS ||
    input.durationYears > MAX_SUSTAINABILITY_DURATION_YEARS
  ) {
    errors.push(`Duration must be between ${MIN_SUSTAINABILITY_DURATION_YEARS} and ${MAX_SUSTAINABILITY_DURATION_YEARS} years.`);
  }
  for (const region of SUSTAINABILITY_REGION_IDS) {
    const bucket = input.baseline[region];
    if (bucket === undefined) {
      errors.push(`Baseline counts for ${region} are missing.`);
      continue;
    }
    validateCount(bucket.activeSatellites, `${region} active satellite baseline`, errors);
    validateCount(bucket.inactiveSatellites, `${region} inactive satellite baseline`, errors);
    validateCount(bucket.rocketBodies, `${region} rocket-body baseline`, errors);
    validateCount(bucket.debris, `${region} debris baseline`, errors);
    validateCount(bucket.otherObjects, `${region} other-object baseline`, errors);
  }
  validateCount(input.deploymentPerYear, "Deployment rate", errors);
  let distributionSum = 0;
  for (const region of SUSTAINABILITY_REGION_IDS) {
    const weight = input.altitudeDistribution[region];
    if (!Number.isFinite(weight) || weight < 0) {
      errors.push(`Altitude distribution weight for ${region} must be finite and non-negative.`);
    } else {
      distributionSum += weight;
    }
  }
  if (Math.abs(distributionSum - 1) > 1e-6) {
    errors.push(
      `Altitude distribution weights must sum to 1 (current sum ${distributionSum.toFixed(4)}). Adjust the regional shares.`,
    );
  }
  if (!Number.isFinite(input.annualRetirementRate) || input.annualRetirementRate < 0 || input.annualRetirementRate > 1) {
    errors.push("Annual retirement rate must be a fraction between 0 and 1.");
  }
  if (!Number.isFinite(input.disposalCompliance) || input.disposalCompliance < 0 || input.disposalCompliance > 1) {
    errors.push("End-of-life disposal compliance must be a fraction between 0 and 1.");
  }
  if (
    !Number.isFinite(input.disposalDelayYears) ||
    !Number.isInteger(input.disposalDelayYears) ||
    input.disposalDelayYears < 0 ||
    input.disposalDelayYears > 100
  ) {
    errors.push("Disposal delay must be a whole number of years between 0 and 100.");
  }
  validateCount(input.debrisGenerationPerYear, "Debris generation rate", errors);
  validateCount(input.debrisEventsPerYear, "Debris event rate", errors);
  for (const region of SUSTAINABILITY_REGION_IDS) {
    const lifetime = input.naturalLifetimeYears[region];
    if (!Number.isFinite(lifetime) || lifetime <= 0 || lifetime > 100_000) {
      errors.push(`Natural lifetime for ${region} must be greater than 0 and at most 100,000 years.`);
    }
  }
  const removal = input.removal;
  if (typeof removal.enabled !== "boolean") errors.push("Removal enabled flag must be true or false.");
  validateCount(removal.targetRemovalsPerYear, "Active removal rate", errors);
  if (
    !Number.isFinite(removal.missionLeadTimeYears) ||
    !Number.isInteger(removal.missionLeadTimeYears) ||
    removal.missionLeadTimeYears < 0 ||
    removal.missionLeadTimeYears > 100
  ) {
    errors.push("Removal mission lead time must be a whole number of years between 0 and 100.");
  }
  if (!Number.isFinite(removal.successFraction) || removal.successFraction < 0 || removal.successFraction > 1) {
    errors.push("Removal success fraction must be between 0 and 1.");
  }
  validateCount(removal.resourceCostUnitsPerObject, "Removal resource cost", errors);
  if (
    removal.targetRegion !== "all" &&
    !(SUSTAINABILITY_REGION_IDS as readonly string[]).includes(removal.targetRegion)
  ) {
    errors.push("Removal target region is invalid.");
  }
  return errors;
}
