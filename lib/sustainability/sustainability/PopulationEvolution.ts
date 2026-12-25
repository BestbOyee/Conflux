/**
 * Long-term orbital sustainability population accounting model.
 *
 * Annual deterministic mean-field accounting model. Each year:
 * 1. Deploy new active satellites (deployment rate × region distribution).
 * 2. Retire a fraction of active satellites; non-compliant retired satellites
 *    become inactive/derelict objects. Compliant retired satellites are
 *    removed after the disposal delay (or in the same year if delay is 0).
 * 3. Process scheduled disposal removals.
 * 4. Apply natural decay to inactive satellites, rocket bodies, debris and
 *    other objects: annual fraction = 1 / naturalLifetimeYears (capped at 1).
 * 5. Generate modeled debris fragments (scenario input distributed by region).
 * 6. Run hypothetical active debris removal: removals per year × success
 *    fraction, beginning the first year after the mission lead time, removing
 *    debris/derelict objects in the target region (or all regions), capped by
 *    available objects, at the scenario resource cost per removal.
 *
 * Included: deployment, planned retirement fraction, idealized disposal
 * removal, natural decay lifetime assumption, user-specified debris
 * generation/debris events, hypothetical active removal with lead time,
 * success fraction and relative resource cost.
 *
 * Excluded: orbital propagation of the population, collisions derived from
 * object density, J2/drag/third-body dynamics, launch failures, explosions
 * triggered by object interactions, spatial distribution inside a region,
 * spacecraft reliability, economics, policy feedback. The model is not a
 * forecast of the real future orbital environment.
 */

import type {
  PopulationCounts,
  RegionPopulationCounts,
  SustainabilityRunResult,
  SustainabilityScenarioInput,
  SustainabilityYearRecord,
  SustainabilityRegionId,
  SustainabilityFlows,
} from "@/types/sustainability";
import { SUSTAINABILITY_REGION_IDS } from "@/lib/sustainability/environment/OrbitalRegions";
import {
  clonePopulationCounts,
  cloneScenarioInput,
  validateSustainabilityScenarioInput,
} from "./SustainabilityScenario";
import {
  ALL_SUSTAINABILITY_METRIC_DEFINITIONS,
  buildSustainabilityMetrics,
} from "./SustainabilityMetrics";

export const SUSTAINABILITY_MODEL_INCLUDED_PROCESSES: readonly string[] = [
  "Annual deployment of active satellites by region distribution",
  "Annual active-satellite retirement fraction",
  "Idealized end-of-life disposal removal with compliance fraction and delay",
  "Natural decay of inactive satellites, rocket bodies, debris and other objects using region lifetime assumptions",
  "Modeled debris generation (scenario input fragments/year and debris-generating events/year)",
  "Hypothetical active debris removal with lead time, success fraction, target region and relative resource cost",
];

export const SUSTAINABILITY_MODEL_EXCLUDED_PROCESSES: readonly string[] = [
  "Individual orbital propagation or spatial positions of population objects",
  "Collisions derived from object counts, density or conjunction screening",
  "J2 perturbations, atmospheric drag details, solar activity, third-body effects",
  "Explosion or breakup chains triggered by modeled interactions",
  "Launch failures, insurance, economics or policy feedback",
  "Spacecraft reliability, service capacity, coverage or mission performance",
];

export const SUSTAINABILITY_MODEL_LIMITATIONS: readonly string[] = [
  "Mean-field accounting model: year steps, region counts and rates only. It is not a physical orbital-environment simulation or a forecast of the real future.",
  "All rates, lifetimes, shares, disposal and removal assumptions are user-selected scenario inputs, not observations.",
  "Results depend strongly on the chosen starting population and assumptions; different plausible assumptions produce very different outcomes.",
  "Natural decay is modeled as a constant annual fraction 1/lifetime; real orbital lifetimes depend on altitude, area-to-mass ratio and solar activity.",
  "Active removal and disposal use deterministic expected fractions and capacities; they do not model individual missions, rendezvous or launch constraints.",
  "No composite sustainability score is produced; compare transparent metric components instead.",
];

function emptyCounts(): PopulationCounts {
  return {
    leo: { activeSatellites: 0, inactiveSatellites: 0, rocketBodies: 0, debris: 0, otherObjects: 0 },
    meo: { activeSatellites: 0, inactiveSatellites: 0, rocketBodies: 0, debris: 0, otherObjects: 0 },
    geo: { activeSatellites: 0, inactiveSatellites: 0, rocketBodies: 0, debris: 0, otherObjects: 0 },
    high: { activeSatellites: 0, inactiveSatellites: 0, rocketBodies: 0, debris: 0, otherObjects: 0 },
  };
}

function zeroFlows(): SustainabilityFlows {
  return {
    deployedActive: 0,
    retiredActive: 0,
    disposedRemoved: 0,
    derelictsRetained: 0,
    naturallyDecayed: 0,
    debrisGenerated: 0,
    debrisRemoved: 0,
    cumulativeRemovals: 0,
    cumulativeResourceCostUnits: 0,
    cumulativeDebrisEvents: 0,
  };
}

function regionTotal(bucket: RegionPopulationCounts): number {
  return (
    bucket.activeSatellites +
    bucket.inactiveSatellites +
    bucket.rocketBodies +
    bucket.debris +
    bucket.otherObjects
  );
}

function makeYearRecord(
  year: number,
  state: PopulationCounts,
  flows: SustainabilityFlows,
): SustainabilityYearRecord {
  const byRegion: PopulationCounts = clonePopulationCounts(state);
  let active = 0;
  let inactive = 0;
  let rocket = 0;
  let debris = 0;
  let other = 0;
  let total = 0;
  const regionTotals: Record<SustainabilityRegionId, number> = { leo: 0, meo: 0, geo: 0, high: 0 };
  for (const region of SUSTAINABILITY_REGION_IDS) {
    const bucket = byRegion[region];
    const count = regionTotal(bucket);
    regionTotals[region] = count;
    active += bucket.activeSatellites;
    inactive += bucket.inactiveSatellites;
    rocket += bucket.rocketBodies;
    debris += bucket.debris;
    other += bucket.otherObjects;
    total += count;
  }
  const regionUtilization: Record<SustainabilityRegionId, number> = {
    leo: 0,
    meo: 0,
    geo: 0,
    high: 0,
  };
  for (const region of SUSTAINABILITY_REGION_IDS) {
    regionUtilization[region] = total > 0 ? regionTotals[region] / total : 0;
  }
  return {
    year,
    byRegion,
    totals: {
      activeSatellites: active,
      inactiveSatellites: inactive,
      rocketBodies: rocket,
      debris,
      otherObjects: other,
      totalObjects: total,
    },
    flows: { ...flows },
    regionUtilization,
  };
}

function nonNegative(value: number): number {
  const normalized = Number.isFinite(value) ? value : 0;
  if (normalized < 0 && normalized > -1e-9) return 0;
  return Math.max(0, normalized);
}

export function runSustainabilityScenario(input: SustainabilityScenarioInput): SustainabilityRunResult {
  const errors = validateSustainabilityScenarioInput(input);
  if (errors.length > 0) {
    throw new RangeError(`Invalid sustainability scenario assumptions: ${errors.join(" ")}`);
  }
  const state = clonePopulationCounts(input.baseline);
  const duration = input.durationYears;
  const pendingDisposals: number[][] = Array.from({ length: duration + 2 }, () =>
    SUSTAINABILITY_REGION_IDS.map(() => 0),
  );
  const warnings: string[] = [];
  const years: SustainabilityYearRecord[] = [];
  let cumulativeRemovals = 0;
  let cumulativeResourceCost = 0;
  let cumulativeDebrisEvents = 0;
  let disposalPendingAtEnd = 0;
  let removalHadNoTargets = false;

  const initialRecord = makeYearRecord(0, state, zeroFlows());
  years.push(initialRecord);
  if (initialRecord.totals.totalObjects === 0) {
    warnings.push(
      "The starting population is empty. Results only include objects added by the scenario deployment and debris-generation inputs.",
    );
  }

  const delayYears = Math.max(0, Math.round(input.disposalDelayYears));

  for (let year = 1; year <= duration; year += 1) {
    const flows = zeroFlows();
    // 1. Deploy active satellites.
    for (const region of SUSTAINABILITY_REGION_IDS) {
      const fraction = input.altitudeDistribution[region];
      const deployed = input.deploymentPerYear * fraction;
      state[region].activeSatellites += deployed;
      flows.deployedActive += deployed;
    }
    // 2. Retire active satellites and schedule disposal.
    for (const region of SUSTAINABILITY_REGION_IDS) {
      const bucket = state[region];
      const retire = bucket.activeSatellites * input.annualRetirementRate;
      bucket.activeSatellites = nonNegative(bucket.activeSatellites - retire);
      flows.retiredActive += retire;
      const compliant = retire * input.disposalCompliance;
      const derelict = retire * (1 - input.disposalCompliance);
      bucket.inactiveSatellites += derelict;
      flows.derelictsRetained += derelict;
      if (compliant > 0) {
        if (delayYears === 0) {
          flows.disposedRemoved += compliant;
        } else {
          // Compliant but not-yet-disposed satellites remain in orbit until the
          // scheduled disposal removal year.
          bucket.inactiveSatellites += compliant;
          const targetYear = year + delayYears;
          if (targetYear <= duration) {
            const scheduledBucket = pendingDisposals[targetYear];
            const regionIndex = SUSTAINABILITY_REGION_IDS.indexOf(region);
            if (scheduledBucket !== undefined) {
              scheduledBucket[regionIndex] = (scheduledBucket[regionIndex] ?? 0) + compliant;
            }
          } else {
            disposalPendingAtEnd += compliant;
          }
        }
      }
    }
    // 3. Process scheduled disposal removals for this year.
    const scheduled = pendingDisposals[year]!;
    for (const region of SUSTAINABILITY_REGION_IDS) {
      const regionIndex = SUSTAINABILITY_REGION_IDS.indexOf(region);
      const requested = scheduled[regionIndex] ?? 0;
      if (requested <= 0) continue;
      const removed = Math.min(requested, state[region].inactiveSatellites);
      state[region].inactiveSatellites = nonNegative(state[region].inactiveSatellites - removed);
      flows.disposedRemoved += removed;
      scheduled[regionIndex] = 0;
    }
    // 4. Natural decay.
    for (const region of SUSTAINABILITY_REGION_IDS) {
      const bucket = state[region];
      const lifetime = input.naturalLifetimeYears[region];
      const decayFraction = Math.min(1, 1 / lifetime);
      for (const key of [
        "inactiveSatellites",
        "rocketBodies",
        "debris",
        "otherObjects",
      ] as const) {
        const decayed = bucket[key] * decayFraction;
        bucket[key] = nonNegative(bucket[key] - decayed);
        flows.naturallyDecayed += decayed;
      }
    }
    // 5. Debris generation (scenario input).
    for (const region of SUSTAINABILITY_REGION_IDS) {
      const generated = input.debrisGenerationPerYear * input.altitudeDistribution[region];
      state[region].debris += generated;
      flows.debrisGenerated += generated;
    }
    cumulativeDebrisEvents += input.debrisEventsPerYear;
    flows.cumulativeDebrisEvents = cumulativeDebrisEvents;
    // 6. Active debris removal.
    const removal = input.removal;
    const removalActive = removal.enabled && year > removal.missionLeadTimeYears;
    if (removalActive) {
      const attemptedTotal = removal.targetRemovalsPerYear * removal.successFraction;
      const targetRegions: readonly SustainabilityRegionId[] =
        removal.targetRegion === "all" ? SUSTAINABILITY_REGION_IDS : [removal.targetRegion];
      let totalPool = 0;
      for (const region of targetRegions) {
        totalPool += state[region].debris + state[region].inactiveSatellites;
      }
      if (totalPool <= 0) {
        removalHadNoTargets = true;
      } else {
        let attemptedRemaining = attemptedTotal;
        for (const region of targetRegions) {
          if (attemptedRemaining <= 0) break;
          const bucket = state[region];
          const pool = bucket.debris + bucket.inactiveSatellites;
          if (pool <= 0) continue;
          const share =
            removal.targetRegion === "all" ? attemptedTotal * (pool / totalPool) : attemptedRemaining;
          const requested = Math.min(share, attemptedRemaining, pool);
          const debrisShare = pool > 0 ? requested * (bucket.debris / pool) : 0;
          const inactiveShare = requested - debrisShare;
          const debrisRemoved = Math.min(debrisShare, bucket.debris);
          const inactiveRemoved = Math.min(inactiveShare, bucket.inactiveSatellites);
          const removed = debrisRemoved + inactiveRemoved;
          bucket.debris = nonNegative(bucket.debris - debrisRemoved);
          bucket.inactiveSatellites = nonNegative(bucket.inactiveSatellites - inactiveRemoved);
          flows.debrisRemoved += removed;
          cumulativeRemovals += removed;
          cumulativeResourceCost += removed * removal.resourceCostUnitsPerObject;
          attemptedRemaining = Math.max(0, attemptedRemaining - removed);
        }
      }
    }
    flows.cumulativeRemovals = cumulativeRemovals;
    flows.cumulativeResourceCostUnits = cumulativeResourceCost;
    years.push(makeYearRecord(year, state, flows));
  }

  if (disposalPendingAtEnd > 0) {
    warnings.push(
      `${Math.round(disposalPendingAtEnd)} compliant retired satellite(s) have disposal scheduled after the scenario horizon; they remain in the modeled inactive population at the final year.`,
    );
  }
  if (removalHadNoTargets) {
    warnings.push(
      "In at least one year active removal was active but the target region had no debris or inactive objects to remove.",
    );
  }
  if (input.debrisEventsPerYear > 0 && input.debrisGenerationPerYear === 0) {
    warnings.push(
      "The scenario counts debris-generating events but sets debris generation to zero fragments per year; no fragments are added.",
    );
  }
  if (input.removal.enabled && input.removal.missionLeadTimeYears >= duration) {
    warnings.push("The removal mission lead time is at or beyond the scenario duration, so no removals occur.");
  }

  const final = years[years.length - 1]!;
  const metrics = buildSustainabilityMetrics({
    scenarioInput: input,
    initial: initialRecord,
    final,
    years,
  });

  return {
    scenarioId: input.id,
    scenarioName: input.name,
    policy: input.policy,
    label: "SIMULATED",
    inputSnapshot: cloneScenarioInput(input),
    initial: initialRecord,
    years,
    final,
    metrics,
    metricDefinitions: [...ALL_SUSTAINABILITY_METRIC_DEFINITIONS],
    includedProcesses: [...SUSTAINABILITY_MODEL_INCLUDED_PROCESSES],
    excludedProcesses: [...SUSTAINABILITY_MODEL_EXCLUDED_PROCESSES],
    limitations: [...SUSTAINABILITY_MODEL_LIMITATIONS],
    warnings,
  };
}

export function totalObjectsForPopulation(counts: PopulationCounts): number {
  return SUSTAINABILITY_REGION_IDS.reduce((sum, region) => sum + regionTotal(counts[region]), 0);
}

export function emptyCountsForTests(): PopulationCounts {
  return emptyCounts();
}
