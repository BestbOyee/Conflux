/**
 * Disruption-based design testing (Phase 9).
 *
 * Every test runs in an isolated engine created from the design's immutable
 * configuration. Node and link failures use the existing Phase 5 disruption
 * testing engine; environmental disruptions (`communication-interference`,
 * `capacity-surge`, `space-weather`) use the existing typed engine events.
 * No physics, visibility, or capacity formula is reimplemented here.
 */

import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { createEvaluationEngine } from "@/lib/simulation/analysis/evaluation";
import { calculateResilienceAssessmentAt } from "@/lib/simulation/analysis/resilience";
import { runDisruptionTest } from "@/lib/simulation/analysis/disruptionTesting";
import { DESIGN_DISRUPTION_OPTIONS, designToConfiguration } from "./designConfig";
import type { CoverageOptions, DisruptionTestSpec, ResilienceAssessment } from "@/types/analysis";
import type {
  DesignDisruptionId,
  DesignDisruptionMetrics,
  DesignDisruptionResult,
  EngineeringDesign,
} from "@/types/design";
import type { SimulationEvent, SimulationState } from "@/types/simulation";

const EFFECT_DURATION_SECONDS = 600;

export function disruptionLabel(id: DesignDisruptionId): string {
  return DESIGN_DISRUPTION_OPTIONS.find((option) => option.id === id)?.label ?? id;
}

export function disruptionDescription(id: DesignDisruptionId): string {
  return DESIGN_DISRUPTION_OPTIONS.find((option) => option.id === id)?.description ?? "";
}

function coverageOptionsFor(design: EngineeringDesign): CoverageOptions {
  return {
    minimumElevationDeg: design.evaluation.coverageMinimumElevationDeg,
    samplingStepDeg: design.evaluation.coverageSamplingStepDeg,
    definition: design.objectives.coverageDefinition,
    region: "global",
  };
}

export function metricsFromAssessment(assessment: ResilienceAssessment): DesignDisruptionMetrics {
  return {
    resilienceScore: assessment.score,
    operationalCoverage: assessment.coverage.global.operationalCoverageFraction,
    groundNetworkAccessCoverage: assessment.coverage.global.groundNetworkAccessFraction,
    groundConnectedFraction: assessment.connectivity.groundConnectedSatelliteFraction,
    largestComponentFraction: assessment.connectivity.largestComponentFraction,
    availabilityFraction: assessment.availability.overallAvailabilityFraction,
    activeLinks: assessment.networkMetrics.activeLinks,
    connectedComponents: assessment.networkMetrics.connectedComponents,
    servedDemandMbps: assessment.capacity.usedCapacityMbps,
    unservedDemandMbps: assessment.capacity.unservedDemandMbps,
    operationalSatellites: assessment.availability.operationalSatellites,
    operationalGroundStations: assessment.availability.operationalGroundStations,
  };
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function optionalDelta(after: number | null, before: number | null): number | null {
  if (after === null || before === null) return null;
  return round(after - before);
}

function compareMetrics(
  before: DesignDisruptionMetrics,
  after: DesignDisruptionMetrics,
): NonNullable<DesignDisruptionResult["deltas"]> {
  return {
    resilienceScore: optionalDelta(after.resilienceScore, before.resilienceScore),
    coveragePoints: optionalDelta(after.operationalCoverage, before.operationalCoverage),
    groundNetworkCoveragePoints: optionalDelta(
      after.groundNetworkAccessCoverage,
      before.groundNetworkAccessCoverage,
    ),
    connectivity: optionalDelta(after.groundConnectedFraction, before.groundConnectedFraction),
    availability: optionalDelta(after.availabilityFraction, before.availabilityFraction),
    servedDemandMbps: round(after.servedDemandMbps - before.servedDemandMbps),
    unservedDemandMbps: round(after.unservedDemandMbps - before.unservedDemandMbps),
    activeLinks: round(after.activeLinks - before.activeLinks),
    connectedComponents: round(after.connectedComponents - before.connectedComponents),
  };
}

function eventContext(id: string, description: string): {
  id: string;
  occurredAtSimSeconds: number;
  source: "scenario";
  description: string;
} {
  return {
    id,
    occurredAtSimSeconds: 0,
    source: "scenario",
    description,
  };
}

interface EnvironmentalDisruptionDefinition {
  start: SimulationEvent;
  end: SimulationEvent;
  targetSummary: string;
}

function environmentalEvent(
  design: EngineeringDesign,
  id: DesignDisruptionId,
): EnvironmentalDisruptionDefinition | null {
  switch (id) {
    case "communication-interference": {
      const effectId = "design-interference";
      const start = createSimulationEvent(
        "COMMUNICATION_INTERFERENCE_STARTED",
        {
          effectId,
          label: "Design test: communication interference",
          durationSeconds: EFFECT_DURATION_SECONDS,
          affectedLinkIds: [],
          affectedGroundStationIds: [],
          affectedRegions: [],
          allLinks: true,
          capacityMultiplier: 0.5,
          unavailable: false,
        },
        eventContext(
          `design-${design.id}-interference-start`,
          "Design test applied temporary network-wide interference: active link capacity ×0.5.",
        ),
      );
      const end = createSimulationEvent(
        "COMMUNICATION_INTERFERENCE_ENDED",
        { effectId, reason: "Design test restoration." },
        eventContext(
          `design-${design.id}-interference-end`,
          "Design test ended temporary interference; capacity is recalculated.",
        ),
      );
      return { start, end, targetSummary: "All active links reduced to 50% capacity for 600 simulated seconds" };
    }
    case "capacity-surge": {
      const effectId = "design-demand-surge";
      const start = createSimulationEvent(
        "DEMAND_SURGE_STARTED",
        {
          effectId,
          label: "Design test: demand surge",
          durationSeconds: EFFECT_DURATION_SECONDS,
          affectedRegions: [],
          affectedNodeKeys: [],
          allNodes: true,
          demandMultiplier: 2,
          addedDemandMbps: 100,
        },
        eventContext(
          `design-${design.id}-demand-start`,
          "Design test applied a network-wide demand surge: offered demand ×2 + 100 Mbps.",
        ),
      );
      const end = createSimulationEvent(
        "DEMAND_SURGE_ENDED",
        { effectId, reason: "Design test restoration." },
        eventContext(
          `design-${design.id}-demand-end`,
          "Design test ended the demand surge; offered demand is recalculated.",
        ),
      );
      return { start, end, targetSummary: "Network-wide offered demand ×2 + 100 Mbps for 600 simulated seconds" };
    }
    case "space-weather": {
      const effectId = "design-space-weather";
      const start = createSimulationEvent(
        "SPACE_WEATHER_STARTED",
        {
          effectId,
          label: "Design test: simplified space weather",
          durationSeconds: EFFECT_DURATION_SECONDS,
          affectedSatelliteIds: null,
          powerGenerationMultiplier: 0.3,
          powerConsumptionMultiplier: 1.5,
          communicationCapacityMultiplier: 0.6,
          degradeAvailability: true,
        },
        eventContext(
          `design-${design.id}-weather-start`,
          "Design test applied simplified space weather: generation ×0.3, consumption ×1.5, capacity ×0.6, availability degraded.",
        ),
      );
      const end = createSimulationEvent(
        "SPACE_WEATHER_ENDED",
        { effectId, reason: "Design test restoration." },
        eventContext(
          `design-${design.id}-weather-end`,
          "Design test ended space weather; satellite status and capacity are recalculated.",
        ),
      );
      return {
        start,
        end,
        targetSummary:
          "All satellites: generation ×0.3, consumption ×1.5, capacity ×0.6, degraded availability for 600 simulated seconds",
      };
    }
    default:
      return null;
  }
}

function runEnvironmentalDisruption(
  design: EngineeringDesign,
  id: DesignDisruptionId,
  definition: EnvironmentalDisruptionDefinition,
): DesignDisruptionResult {
  const config = designToConfiguration(design);
  const options = {
    weights: design.evaluation.resilienceWeights,
    coverage: coverageOptionsFor(design),
  };
  const { engine, epochUnixSeconds } = createEvaluationEngine(config);
  const beforeState = engine.getState() as SimulationState;
  const beforeUnix = epochUnixSeconds + beforeState.simulationTimeSeconds;
  const before = metricsFromAssessment(calculateResilienceAssessmentAt(beforeState, beforeUnix, options));

  const startOutcome = engine.dispatchEvent(definition.start);
  if (!startOutcome.accepted) {
    return {
      id,
      label: disruptionLabel(id),
      description: disruptionDescription(id),
      supported: false,
      reason: `The engine rejected the disruption event: ${startOutcome.reason}`,
      targetSummary: definition.targetSummary,
      before,
      after: null,
      restored: null,
      deltas: null,
      recoveryNote: null,
      propagation: null,
    };
  }
  const afterState = engine.getState() as SimulationState;
  const afterUnix = epochUnixSeconds + afterState.simulationTimeSeconds;
  const after = metricsFromAssessment(calculateResilienceAssessmentAt(afterState, afterUnix, options));

  const endOutcome = engine.dispatchEvent(definition.end);
  let restored: DesignDisruptionMetrics | null = null;
  let recoveryNote = "Recovery was not evaluated because the engine rejected the restoration event.";
  if (endOutcome.accepted) {
    const restoredState = engine.getState() as SimulationState;
    const restoredUnix = epochUnixSeconds + restoredState.simulationTimeSeconds;
    restored = metricsFromAssessment(calculateResilienceAssessmentAt(restoredState, restoredUnix, options));
    recoveryNote = "The effect was ended immediately after measurement in the isolated copy; restored metrics show performance after the modeled effect window ends.";
  }

  return {
    id,
    label: disruptionLabel(id),
    description: disruptionDescription(id),
    supported: true,
    reason: null,
    targetSummary: definition.targetSummary,
    before,
    after,
    restored,
    deltas: compareMetrics(before, after),
    recoveryNote,
    propagation: null,
  };
}

function runNodeDisruption(
  design: EngineeringDesign,
  id: DesignDisruptionId,
  spec: DisruptionTestSpec,
): DesignDisruptionResult {
  const config = designToConfiguration(design);
  const result = runDisruptionTest(config, spec, {
    weights: design.evaluation.resilienceWeights,
    coverage: coverageOptionsFor(design),
    startTimeSeconds: 0,
  });
  const before = result.before === null ? null : metricsFromAssessment(result.before);
  const after = result.after === null ? null : metricsFromAssessment(result.after);
  const restored = result.restored === null ? null : metricsFromAssessment(result.restored);
  const fallbackBefore = before ?? {
    resilienceScore: null,
    operationalCoverage: null,
    groundNetworkAccessCoverage: null,
    groundConnectedFraction: null,
    largestComponentFraction: null,
    availabilityFraction: null,
    activeLinks: 0,
    connectedComponents: 0,
    servedDemandMbps: 0,
    unservedDemandMbps: 0,
    operationalSatellites: 0,
    operationalGroundStations: 0,
  };
  return {
    id,
    label: disruptionLabel(id),
    description: disruptionDescription(id),
    supported: result.supported,
    reason: result.reason,
    targetSummary: result.targetSummary,
    before: fallbackBefore,
    after,
    restored,
    deltas: before !== null && after !== null ? compareMetrics(before, after) : null,
    recoveryNote:
      restored !== null
        ? "The isolated test restored the affected infrastructure through the normal engine enable/restore events."
        : null,
    propagation: null,
  };
}

/**
 * Run one selected design disruption test in an isolated copy of the design's
 * configuration. Deterministic target selection uses the shared engine's
 * sorted operational node order.
 */
export function runDesignDisruption(
  design: EngineeringDesign,
  id: DesignDisruptionId,
): DesignDisruptionResult {
  const environmental = environmentalEvent(design, id);
  if (environmental !== null) {
    return runEnvironmentalDisruption(design, id, environmental);
  }
  switch (id) {
    case "single-satellite-failure":
      return runNodeDisruption(design, id, {
        id: "design-single-satellite",
        label: disruptionLabel(id),
        kind: "disable-satellite",
        restore: true,
      });
    case "multiple-satellite-failures":
      return runNodeDisruption(design, id, {
        id: "design-multiple-satellites",
        label: disruptionLabel(id),
        kind: "disable-multiple-satellites",
        restore: true,
      });
    case "ground-station-outage":
      return runNodeDisruption(design, id, {
        id: "design-ground-station",
        label: disruptionLabel(id),
        kind: "disable-ground-station",
        restore: true,
      });
    case "compound-failure":
      return runNodeDisruption(design, id, {
        id: "design-compound",
        label: disruptionLabel(id),
        kind: "combined",
        restore: true,
      });
    default:
      throw new RangeError(`Unsupported design disruption "${String(id)}".`);
  }
}

export function runSelectedDesignDisruptions(
  design: EngineeringDesign,
  onProgress?: (completed: number, total: number, currentLabel: string) => void,
): DesignDisruptionResult[] {
  const seen = new Set<DesignDisruptionId>();
  const ordered = design.disruptions.filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const results: DesignDisruptionResult[] = [];
  for (let index = 0; index < ordered.length; index += 1) {
    const id = ordered[index]!;
    onProgress?.(index, ordered.length, disruptionLabel(id));
    results.push(runDesignDisruption(design, id));
    onProgress?.(index + 1, ordered.length, disruptionLabel(id));
  }
  return results;
}

/** Average post-disruption resilience over supported tests, or null when none is measurable. */
export function averagePostDisruptionResilience(
  results: readonly DesignDisruptionResult[],
): { average: number | null; worst: number | null } {
  const scores = results
    .filter((result) => result.supported)
    .map((result) => result.after?.resilienceScore ?? null)
    .filter((score): score is number => score !== null && Number.isFinite(score));
  if (scores.length === 0) return { average: null, worst: null };
  return {
    average: scores.reduce((sum, score) => sum + score, 0) / scores.length,
    worst: Math.min(...scores),
  };
}
