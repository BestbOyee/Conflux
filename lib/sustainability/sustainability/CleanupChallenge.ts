/**
 * Clean Up Earth's Orbit challenge evaluation.
 *
 * Compares an isolated mitigation scenario with a no-intervention baseline
 * (unrestricted-growth assumptions over the same baseline population and
 * duration). All numbers come from the documented population accounting model.
 * Criteria evaluate modeled debris reduction, infrastructure impact, resource
 * use and screening-workload proxy; they are transparent targets, not a single
 * sustainability score.
 */

import type {
  CleanupChallengeCriterion,
  CleanupChallengeEvaluation,
  SustainabilityScenarioInput,
} from "@/types/sustainability";
import { createPolicyScenarioInput } from "./SustainabilityScenario";
import { runSustainabilityScenario } from "./PopulationEvolution";
import { CLEANUP_CHALLENGE } from "./MitigationModel";

export const CLEANUP_TARGET_DEBRIS_REDUCTION = 0.1;
export const CLEANUP_MIN_ACTIVE_RETENTION = 0.45;
export const CLEANUP_MAX_RESOURCE_UNITS = 60_000;
export const CLEANUP_MIN_PAIR_WORKLOAD_REDUCTION = 0.1;

function pairCount(totalObjects: number): number {
  return (totalObjects * (totalObjects - 1)) / 2;
}

export function createCleanupBaselineScenario(input: SustainabilityScenarioInput): SustainabilityScenarioInput {
  return createPolicyScenarioInput({
    policy: "unrestricted-growth",
    baseline: input.baseline,
    baselineLabel: input.baselineLabel,
    baselineNote: input.baselineNote,
    durationYears: input.durationYears,
    naturalLifetimeYears: input.naturalLifetimeYears,
  });
}

export function evaluateCleanupChallenge(input: {
  scenarioInput: SustainabilityScenarioInput;
  strategyName: string;
  baselineInput?: SustainabilityScenarioInput;
}): CleanupChallengeEvaluation {
  const scenarioInput = input.scenarioInput;
  const baselineInput = input.baselineInput ?? createCleanupBaselineScenario(scenarioInput);
  const run = runSustainabilityScenario(scenarioInput);
  const baselineRun = runSustainabilityScenario(baselineInput);

  const baselineFinalDebris = baselineRun.final.totals.debris;
  const finalDebris = run.final.totals.debris;
  const debrisReductionFraction =
    baselineFinalDebris > 0 ? (baselineFinalDebris - finalDebris) / baselineFinalDebris : null;
  const baselineFinalActiveSatellites = baselineRun.final.totals.activeSatellites;
  const finalActiveSatellites = run.final.totals.activeSatellites;
  const infrastructureImpactFraction =
    baselineFinalActiveSatellites > 0
      ? (finalActiveSatellites - baselineFinalActiveSatellites) / baselineFinalActiveSatellites
      : null;
  const totalResourceConsumptionUnits = run.final.flows.cumulativeResourceCostUnits;
  const totalRemovals = run.final.flows.cumulativeRemovals;
  const baselinePairs = pairCount(baselineRun.final.totals.totalObjects);
  const runPairs = pairCount(run.final.totals.totalObjects);
  const candidatePairReductionFraction =
    baselinePairs > 0 ? (baselinePairs - runPairs) / baselinePairs : null;
  const targetDebrisLevel = baselineFinalDebris * (1 - CLEANUP_TARGET_DEBRIS_REDUCTION);
  let timeUntilTargetReductionYears: number | null = null;
  if (baselineFinalDebris > 0) {
    for (const year of run.years) {
      if (year.totals.debris <= targetDebrisLevel) {
        timeUntilTargetReductionYears = year.year;
        break;
      }
    }
  }

  const criteria: CleanupChallengeCriterion[] = [
    {
      id: "debris-reduction",
      label: `Reduce modeled final debris by at least ${(CLEANUP_TARGET_DEBRIS_REDUCTION * 100).toFixed(0)}% vs no-intervention baseline`,
      detail:
        "Compares the modeled debris population at the end of the scenario horizon against the unrestricted-growth baseline with the same starting population and duration.",
      targetText: `≥ ${(CLEANUP_TARGET_DEBRIS_REDUCTION * 100).toFixed(0)}% reduction`,
      actualText:
        debrisReductionFraction === null
          ? "Not available (baseline debris is zero)"
          : `${(debrisReductionFraction * 100).toFixed(1)}% reduction`,
      met: debrisReductionFraction !== null && debrisReductionFraction >= CLEANUP_TARGET_DEBRIS_REDUCTION,
    },
    {
      id: "infrastructure-impact",
      label: `Keep active satellite count at least ${(CLEANUP_MIN_ACTIVE_RETENTION * 100).toFixed(0)}% of baseline`,
      detail:
        "Measures infrastructure impact as the ratio of modeled final active satellites to the baseline final active satellite count. It does not measure service coverage or capacity.",
      targetText: `≥ ${(CLEANUP_MIN_ACTIVE_RETENTION * 100).toFixed(0)}% of baseline active satellites`,
      actualText:
        infrastructureImpactFraction === null
          ? "Not available (baseline active count is zero)"
          : `${((finalActiveSatellites / Math.max(1, baselineFinalActiveSatellites)) * 100).toFixed(1)}% of baseline`,
      met:
        infrastructureImpactFraction !== null &&
        finalActiveSatellites / Math.max(1, baselineFinalActiveSatellites) >= CLEANUP_MIN_ACTIVE_RETENTION,
    },
    {
      id: "resource-budget",
      label: `Stay within ${CLEANUP_MAX_RESOURCE_UNITS.toLocaleString("en-US")} relative resource units`,
      detail:
        "Resource consumption is the cumulative number of successful active removals multiplied by the scenario's relative resource cost per removed object. Units are illustrative, not currency or launch cost.",
      targetText: `≤ ${CLEANUP_MAX_RESOURCE_UNITS.toLocaleString("en-US")} relative units`,
      actualText: `${totalResourceConsumptionUnits.toFixed(0)} relative units`,
      met: totalResourceConsumptionUnits <= CLEANUP_MAX_RESOURCE_UNITS,
    },
    {
      id: "screening-workload",
      label: `Reduce candidate-pair screening workload proxy by at least ${(CLEANUP_MIN_PAIR_WORKLOAD_REDUCTION * 100).toFixed(0)}%`,
      detail:
        "Workload proxy is N(N−1)/2 for N final modeled objects: the number of unique object pairs a naive all-pairs screening would consider. It is not an actual screening result.",
      targetText: `≥ ${(CLEANUP_MIN_PAIR_WORKLOAD_REDUCTION * 100).toFixed(0)}% reduction`,
      actualText:
        candidatePairReductionFraction === null
          ? "Not available (baseline pair count is zero)"
          : `${(candidatePairReductionFraction * 100).toFixed(1)}% reduction`,
      met:
        candidatePairReductionFraction !== null &&
        candidatePairReductionFraction >= CLEANUP_MIN_PAIR_WORKLOAD_REDUCTION,
    },
  ];
  const metCount = criteria.filter((criterion) => criterion.met).length;
  const passed = metCount === criteria.length;
  const debrief = passed
    ? "The strategy meets all four modeled criteria. Notice the tradeoffs: reduced debris and screening workload can require lower deployment, higher disposal compliance or removal resources. These results are scenario-dependent model outputs, not a real cleanup plan."
    : metCount === 0
      ? "None of the modeled criteria were met. Adjust deployment, disposal compliance, removal capacity, resource budget or duration and run the isolated simulation again. Check which criterion fails and why."
      : `${metCount} of ${criteria.length} modeled criteria were met. Read the failed criteria and the scenario assumptions: removing debris sooner or more aggressively can reduce debris but consume more resources or reduce active infrastructure.`;
  return {
    id: CLEANUP_CHALLENGE.id,
    label: "SIMULATED",
    strategyName: input.strategyName,
    scenarioInput,
    run,
    baselineRun,
    metrics: {
      debrisReductionFraction,
      finalDebris,
      baselineFinalDebris,
      finalActiveSatellites,
      baselineFinalActiveSatellites,
      infrastructureImpactFraction,
      totalResourceConsumptionUnits,
      totalRemovals,
      timeUntilTargetReductionYears,
      candidatePairReductionFraction,
    },
    criteria,
    metCount,
    totalCount: criteria.length,
    passed,
    debrief,
    limitations: [
      "All numbers are deterministic outputs of the documented annual mean-field population accounting model.",
      "The starting population is a clearly labeled hypothetical baseline, not a real debris measurement.",
      "No orbital propagation, natural collision dynamics, removal mission feasibility or actual launch cost is modeled.",
      "Criteria are transparent model targets for this educational challenge, not real policy or engineering requirements.",
    ],
  };
}
