/**
 * Sustainability metric definitions and transparent metric builder.
 * No single composite "sustainability score" is calculated.
 */

import type {
  SustainabilityMetricDefinition,
  SustainabilityMetricValue,
  SustainabilityScenarioInput,
  SustainabilityYearRecord,
  SustainabilityRegionId,
} from "@/types/sustainability";
import { SUSTAINABILITY_REGION_IDS, regionLabel } from "@/lib/sustainability/environment/OrbitalRegions";

export const SUSTAINABILITY_METRIC_DEFINITIONS: readonly SustainabilityMetricDefinition[] = [
  {
    id: "total-objects",
    label: "Total modeled orbital objects",
    unit: "objects",
    definition:
      "Sum of modeled active satellites, inactive satellites, rocket bodies, debris and other objects across all regions at the end of the scenario period.",
    limitation:
      "Scenario accounting output, not a real future census. Objects are tracked as region counts, not individual propagated orbits.",
  },
  {
    id: "active-satellites",
    label: "Active infrastructure count",
    unit: "satellites",
    definition: "Modeled operational satellites at the end of the modeled period.",
    limitation: "Modeled population count; does not measure service capacity, coverage or mission performance.",
  },
  {
    id: "inactive-satellites",
    label: "Inactive satellites",
    unit: "objects",
    definition: "Modeled inactive/non-operational satellites still in the orbital environment at the end of the period.",
    limitation: "Does not distinguish derelicts from controlled-disposal objects waiting for disposal.",
  },
  {
    id: "rocket-bodies",
    label: "Rocket bodies",
    unit: "objects",
    definition: "Modeled spent rocket bodies remaining at the end of the period.",
    limitation: "Baseline counts come from the selected starting population; no new rocket bodies are added by deployment in this model.",
  },
  {
    id: "debris-population",
    label: "Debris population",
    unit: "objects",
    definition:
      "Modeled cataloged debris and simulated fragment objects at the end of the period, after generated debris, natural decay and active removal.",
    limitation: "Mean-field count; fragment orbits and collision dynamics are not individually propagated.",
  },
  {
    id: "other-objects",
    label: "Other orbital objects",
    unit: "objects",
    definition: "Modeled unclassified catalog objects remaining at the end of the period.",
    limitation: "Includes objects without a more specific classification; natural decay is applied with the region lifetime assumption.",
  },
  {
    id: "population-growth",
    label: "Estimated orbital population growth",
    unit: "objects",
    definition: "Final total modeled objects minus initial total modeled objects.",
    limitation: "Deterministic accounting result from scenario inputs; not a forecast.",
  },
  {
    id: "population-growth-percent",
    label: "Population growth",
    unit: "%",
    definition: "Final total − initial total, divided by initial total × 100. Null when the initial population is zero.",
    limitation: "Can be dominated by the hypothetical starting counts; not a real-world growth rate.",
  },
  {
    id: "average-annual-growth",
    label: "Average annual population change",
    unit: "objects/year",
    definition: "Population growth divided by the scenario duration in years.",
    limitation: "Linear average of the accounting model output; not a physical rate.",
  },
  {
    id: "debris-generation-rate",
    label: "Debris generation rate (input)",
    unit: "fragments/year",
    definition: "User-selected annual modeled debris-fragment generation input, distributed by the region shares.",
    limitation: "Scenario input, not a prediction of actual breakups or collisions.",
  },
  {
    id: "debris-events-per-year",
    label: "Debris-generating events rate (input)",
    unit: "events/year",
    definition: "User-selected annual count of modeled debris-generating events (breakups/collisions) used as a scenario input.",
    limitation: "Scenario input; events are not derived from object interactions in this population model.",
  },
  {
    id: "modeled-debris-events",
    label: "Modeled debris-generating events",
    unit: "events",
    definition: "Cumulative count of modeled debris-generating events implied by the scenario's annual event rate over the horizon.",
    limitation: "Scenario input count. It is not an observed or predicted collision count.",
  },
  {
    id: "modeled-close-approaches",
    label: "Modeled close approaches",
    unit: "events",
    definition: "Count of close approaches from an actual conjunction screening run.",
    limitation:
      "Not predicted by this population accounting model. Run conjunction screening on selected objects for geometric close-approach counts; they are not part of the projection.",
  },
  {
    id: "modeled-collision-events",
    label: "Modeled collision events",
    unit: "events",
    definition: "Count of collision events from actual modeled encounter/cascade simulation.",
    limitation:
      "Not predicted by this population accounting model. Collisions are only counted when a modeled screening/cascade condition is satisfied; this metric is null here.",
  },
  {
    id: "cumulative-deployed",
    label: "Cumulative deployments",
    unit: "satellites",
    definition: "Total active satellites added by the deployment rate over the scenario period.",
    limitation: "Scenario input total; rounded counts are shown.",
  },
  {
    id: "cumulative-retired",
    label: "Cumulative retired satellites",
    unit: "satellites",
    definition: "Total active satellites removed from the active category by the annual retirement rate over the period.",
    limitation: "A retired satellite may remain in orbit as inactive until disposal or natural decay.",
  },
  {
    id: "cumulative-disposed",
    label: "Cumulative disposal removals",
    unit: "objects",
    definition: "Retired satellites removed from the modeled population by successful end-of-life disposal after the disposal delay.",
    limitation: "Idealized removal of disposed objects from the tracked population; real graveyard or decayed objects remain in orbit for long periods.",
  },
  {
    id: "cumulative-generated",
    label: "Cumulative debris generated",
    unit: "fragments",
    definition: "Total modeled debris fragments generated by the annual debris-generation input over the period.",
    limitation: "Scenario input total; fragments are not individually propagated in the long-term model.",
  },
  {
    id: "cumulative-removed",
    label: "Cumulative active removals",
    unit: "objects",
    definition: "Total debris and inactive/derelict objects removed by hypothetical active debris-removal missions.",
    limitation: "Simplified deterministic success fraction and capacity; real removal missions have much more complex feasibility, cost and timing.",
  },
  {
    id: "cumulative-resource-units",
    label: "Removal resource consumption",
    unit: "relative units",
    definition: "Cumulative successful removals multiplied by the scenario's relative resource cost per removed object.",
    limitation: "Illustrative relative units, not currency, launch cost or engineering estimate.",
  },
  {
    id: "retirement-rate",
    label: "Retirement rate (input)",
    unit: "fraction/year",
    definition: "Fraction of the active satellite population retired each year.",
    limitation: "Scenario input applied uniformly in every region.",
  },
  {
    id: "disposal-compliance",
    label: "Disposal compliance (input)",
    unit: "fraction",
    definition: "Fraction of retired satellites that receive successful end-of-life disposal.",
    limitation: "Scenario input; non-compliant retired satellites remain as modeled inactive objects.",
  },
  {
    id: "removal-capacity",
    label: "Active removal capacity (input)",
    unit: "objects/year",
    definition: "Maximum successful removals attempted per year when active removal is enabled.",
    limitation: "Scenario input; actual removals are capped by available debris/derelicts and the success fraction.",
  },
  {
    id: "screening-workload-pairs",
    label: "Screening workload proxy",
    unit: "object pairs",
    definition: "N(N−1)/2 for N final modeled objects: the number of unique object pairs a naive all-pairs conjunction screening would consider.",
    limitation: "Upper-bound workload proxy; actual screening uses broad-phase filtering and does not test all pairs.",
  },
  {
    id: "region-utilization-high",
    label: "High orbit region share",
    unit: "%",
    definition: "Share of final modeled objects located in the high / highly elliptical region.",
    limitation: "Share of modeled counts, not spatial density or risk.",
  },
];

const REGION_METRIC_PREFIX = "region-";

export function buildSustainabilityMetricDefinitions(): SustainabilityMetricDefinition[] {
  const definitions: SustainabilityMetricDefinition[] = [...SUSTAINABILITY_METRIC_DEFINITIONS];
  for (const regionId of SUSTAINABILITY_REGION_IDS) {
    definitions.push({
      id: `${REGION_METRIC_PREFIX}${regionId}-objects`,
      label: `${regionLabel(regionId)} objects`,
      unit: "objects",
      definition: `Total modeled orbital objects in the ${regionLabel(regionId)} region at the end of the period.`,
      limitation: "Region assignment is an altitude/exploration band, not a collision-risk classification.",
    });
    definitions.push({
      id: `${REGION_METRIC_PREFIX}${regionId}-share`,
      label: `${regionLabel(regionId)} share`,
      unit: "%",
      definition: `Percentage of final modeled objects in the ${regionLabel(regionId)} region.`,
      limitation: "Share of modeled counts, not spatial density or risk.",
    });
  }
  return definitions;
}

export const ALL_SUSTAINABILITY_METRIC_DEFINITIONS: readonly SustainabilityMetricDefinition[] =
  buildSustainabilityMetricDefinitions();

function metricValue(
  id: string,
  value: number | null,
  labelKind: SustainabilityMetricValue["labelKind"],
): SustainabilityMetricValue {
  const definition = ALL_SUSTAINABILITY_METRIC_DEFINITIONS.find((entry) => entry.id === id);
  return {
    id,
    label: definition?.label ?? id,
    value,
    unit: definition?.unit ?? "",
    definition: definition?.definition ?? "",
    limitation: definition?.limitation ?? "",
    labelKind,
  };
}

export interface SustainabilityMetricInput {
  scenarioInput: SustainabilityScenarioInput;
  initial: SustainabilityYearRecord;
  final: SustainabilityYearRecord;
  years: readonly SustainabilityYearRecord[];
}

export function buildSustainabilityMetrics(input: SustainabilityMetricInput): SustainabilityMetricValue[] {
  const { scenarioInput, initial, final, years } = input;
  const cumulativeDeployed = years.reduce((sum, year) => sum + year.flows.deployedActive, 0);
  const cumulativeRetired = years.reduce((sum, year) => sum + year.flows.retiredActive, 0);
  const cumulativeDisposed = years.reduce((sum, year) => sum + year.flows.disposedRemoved, 0);
  const cumulativeGenerated = years.reduce((sum, year) => sum + year.flows.debrisGenerated, 0);
  const cumulativeRemoved = final.flows.cumulativeRemovals;
  const cumulativeResource = final.flows.cumulativeResourceCostUnits;
  const initialTotal = initial.totals.totalObjects;
  const finalTotal = final.totals.totalObjects;
  const growth = finalTotal - initialTotal;
  const growthPercent = initialTotal > 0 ? (growth / initialTotal) * 100 : null;
  const duration = Math.max(1, years.length);
  const pairs = (finalTotal * (finalTotal - 1)) / 2;
  const metrics: SustainabilityMetricValue[] = [
    metricValue("total-objects", finalTotal, "SIMULATED"),
    metricValue("active-satellites", final.totals.activeSatellites, "SIMULATED"),
    metricValue("inactive-satellites", final.totals.inactiveSatellites, "SIMULATED"),
    metricValue("rocket-bodies", final.totals.rocketBodies, "SIMULATED"),
    metricValue("debris-population", final.totals.debris, "SIMULATED"),
    metricValue("other-objects", final.totals.otherObjects, "SIMULATED"),
    metricValue("population-growth", growth, "SIMULATED"),
    metricValue("population-growth-percent", growthPercent, "SIMULATED"),
    metricValue("average-annual-growth", growth / duration, "SIMULATED"),
    metricValue("debris-generation-rate", scenarioInput.debrisGenerationPerYear, "ASSUMED"),
    metricValue("debris-events-per-year", scenarioInput.debrisEventsPerYear, "ASSUMED"),
    metricValue("modeled-debris-events", final.flows.cumulativeDebrisEvents, "SIMULATED"),
    metricValue("modeled-close-approaches", null, "CALCULATED"),
    metricValue("modeled-collision-events", null, "CALCULATED"),
    metricValue("cumulative-deployed", cumulativeDeployed, "SIMULATED"),
    metricValue("cumulative-retired", cumulativeRetired, "SIMULATED"),
    metricValue("cumulative-disposed", cumulativeDisposed, "SIMULATED"),
    metricValue("cumulative-generated", cumulativeGenerated, "SIMULATED"),
    metricValue("cumulative-removed", cumulativeRemoved, "SIMULATED"),
    metricValue("cumulative-resource-units", cumulativeResource, "SIMULATED"),
    metricValue("retirement-rate", scenarioInput.annualRetirementRate, "ASSUMED"),
    metricValue("disposal-compliance", scenarioInput.disposalCompliance, "ASSUMED"),
    metricValue("removal-capacity", scenarioInput.removal.enabled ? scenarioInput.removal.targetRemovalsPerYear : 0, "ASSUMED"),
    metricValue("screening-workload-pairs", pairs, "CALCULATED"),
    metricValue("region-utilization-high", final.regionUtilization.high * 100, "CALCULATED"),
  ];
  for (const regionId of SUSTAINABILITY_REGION_IDS as readonly SustainabilityRegionId[]) {
    const bucket = final.byRegion[regionId];
    const regionTotal =
      bucket.activeSatellites +
      bucket.inactiveSatellites +
      bucket.rocketBodies +
      bucket.debris +
      bucket.otherObjects;
    metrics.push(metricValue(`${REGION_METRIC_PREFIX}${regionId}-objects`, regionTotal, "SIMULATED"));
    metrics.push(metricValue(`${REGION_METRIC_PREFIX}${regionId}-share`, final.regionUtilization[regionId] * 100, "CALCULATED"));
  }
  return metrics;
}

export function metricById(metrics: readonly SustainabilityMetricValue[], id: string): SustainabilityMetricValue | null {
  return metrics.find((metric) => metric.id === id) ?? null;
}
