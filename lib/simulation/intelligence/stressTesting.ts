/**
 * Isolated system stress testing.
 *
 * Every test clones the simulated state, applies one hypothetical change,
 * recalculates visibility/links/capacity with `computeNetwork`, recalculates
 * coverage and resilience with `calculateResilienceAssessmentAt`, and compares
 * the resulting metrics with the baseline snapshot. The active simulation
 * state is never passed to a mutation routine.
 *
 * Deterministic ordering:
 * - percentage loss selects operational nodes by sorted qualified key;
 * - batch tests run in the supplied array order up to `maxTests`.
 *
 * Coverage uses a 30-degree sampling grid by default for deterministic speed.
 * Batch progress/cancellation callbacks are synchronous pure hooks; the UI
 * yields between single tests to keep rendering responsive.
 */

import { COVERAGE_REGION_IDS } from "@/lib/simulation/analysis/resilience";
import type {
  HypotheticalOptions,
  HypotheticalStateEvaluation,
  IntelligenceStateInput,
  StressDeltaSummary,
  StressTestBatchOptions,
  StressTestBatchResult,
  StressTestResult,
  StressTestSpec,
} from "@/types/intelligence";
import {
  analyzeFailurePropagation,
} from "./failurePropagation";
import {
  applyStressSpecToDraft,
  cloneHypotheticalDraft,
  evaluateDraft,
  evaluateHypotheticalState,
  stressSpecId,
  stressSpecLabel,
} from "./hypothetical";

export const DEFAULT_MAX_STRESS_TESTS = 60;
export const DEFAULT_MAX_COMBINATION_TESTS = 40;

function deltaNumber(after: number, before: number): number {
  return Math.round((after - before) * 1000) / 1000;
}

function deltaOptional(after: number | null, before: number | null): number | null {
  if (after === null || before === null) return null;
  return Math.round((after - before) * 1000) / 1000;
}

function computeDeltas(
  baseline: HypotheticalStateEvaluation,
  after: HypotheticalStateEvaluation,
): StressDeltaSummary {
  const baseCoverage = baseline.resilience.coverage.global;
  const afterCoverage = after.resilience.coverage.global;
  return {
    resilienceScore: deltaOptional(after.resilience.score, baseline.resilience.score),
    servedDemandMbps: deltaNumber(
      after.metrics.totalAllocatedDemandMbps,
      baseline.metrics.totalAllocatedDemandMbps,
    ),
    unservedDemandMbps: deltaNumber(after.metrics.unservedDemandMbps, baseline.metrics.unservedDemandMbps),
    groundReachableSatellites: deltaNumber(
      after.metrics.groundReachableSatellites,
      baseline.metrics.groundReachableSatellites,
    ),
    activeLinks: deltaNumber(after.metrics.activeLinks, baseline.metrics.activeLinks),
    connectedComponents: deltaNumber(after.metrics.connectedComponents, baseline.metrics.connectedComponents),
    isolatedNodes: deltaNumber(after.metrics.isolatedNodes, baseline.metrics.isolatedNodes),
    operationalGroundStations: deltaNumber(
      after.metrics.operationalGroundStations,
      baseline.metrics.operationalGroundStations,
    ),
    operationalSatellites: deltaNumber(after.metrics.operationalSatellites, baseline.metrics.operationalSatellites),
    groundNetworkAccessCoverage: deltaOptional(
      afterCoverage.groundNetworkAccessFraction,
      baseCoverage.groundNetworkAccessFraction,
    ),
    operationalCoverage: deltaOptional(
      afterCoverage.operationalCoverageFraction,
      baseCoverage.operationalCoverageFraction,
    ),
  };
}

function buildResult(
  input: IntelligenceStateInput,
  spec: StressTestSpec,
  index: number,
  baseline: HypotheticalStateEvaluation,
  options: HypotheticalOptions,
  idOverride?: string,
): StressTestResult {
  const label = stressSpecLabel(input, spec);
  const id = idOverride ?? stressSpecId(spec, index);
  const draft = cloneHypotheticalDraft(input);
  const application = applyStressSpecToDraft(input, draft, spec);
  if (!application.applicable) {
    return {
      id,
      spec,
      label,
      applicable: false,
      reason: application.reason ?? "The stress test could not be applied.",
      baseline,
      after: null,
      deltas: null,
      propagation: null,
      isolated: true,
    };
  }
  const after = evaluateDraft(input, draft, options);
  const deltas = computeDeltas(baseline, after);
  const propagation = analyzeFailurePropagation(baseline, after, application);
  return {
    id,
    spec,
    label,
    applicable: true,
    reason: null,
    baseline,
    after,
    deltas,
    propagation,
    isolated: true,
  };
}

/**
 * Evaluate one stress test in an isolated copy. The active state is not mutated.
 */
export function runStressTest(
  input: IntelligenceStateInput,
  spec: StressTestSpec,
  options: HypotheticalOptions & { baseline?: HypotheticalStateEvaluation } = {},
): StressTestResult {
  const baseline = options.baseline ?? evaluateHypotheticalState(input, options);
  const { baseline: ignored, ...hypotheticalOptions } = options;
  void ignored;
  return buildResult(input, spec, 0, baseline, hypotheticalOptions);
}

/**
 * Run a deterministic batch of stress tests with a hard case limit, progress
 * callback, and cooperative cancellation check before each case.
 */
export function runStressTestBatch(
  input: IntelligenceStateInput,
  specs: readonly StressTestSpec[],
  options: StressTestBatchOptions = {},
): StressTestBatchResult {
  const maxTests = Math.max(1, Math.min(500, Math.floor(options.maxTests ?? DEFAULT_MAX_STRESS_TESTS)));
  const requestedCount = specs.length;
  const runnableCount = Math.min(requestedCount, maxTests);
  const baseline = evaluateHypotheticalState(input, options.hypotheticalOptions ?? {});
  const results: StressTestResult[] = [];
  const seenIds = new Set<string>();
  let cancelled = false;
  const limitationParts: string[] = [];

  if (requestedCount > maxTests) {
    limitationParts.push(
      `Only the first ${maxTests} of ${requestedCount} requested cases were evaluated (hard limit ${maxTests}). Un-run cases are not reported as tested.`,
    );
  }

  for (let index = 0; index < runnableCount; index += 1) {
    if (options.shouldCancel?.() === true) {
      cancelled = true;
      break;
    }
    const spec = specs[index];
    if (spec === undefined) break;
    let id = stressSpecId(spec, index);
    if (seenIds.has(id)) {
      id = `${id}-${index + 1}`;
    }
    seenIds.add(id);
    const result = buildResult(
      input,
      spec,
      index,
      baseline,
      options.hypotheticalOptions ?? {},
      id,
    );
    results.push(result);
    options.onProgress?.({
      completed: index + 1,
      total: runnableCount,
      currentId: id,
      currentLabel: result.label,
    });
  }

  if (cancelled) {
    limitationParts.push(
      `Cancelled after completing ${results.length} of ${runnableCount} scheduled case(s); remaining cases were not evaluated.`,
    );
  }
  const complete = !cancelled && requestedCount <= maxTests && results.length === requestedCount;
  const testedCount = results.filter((result) => result.applicable).length;
  const notApplicableCount = results.length - testedCount;
  const skippedCount = requestedCount - results.length;
  return {
    results,
    requestedCount,
    testedCount,
    notApplicableCount,
    skippedCount,
    cancelled,
    complete,
    maxTests,
    limitationReason: limitationParts.length > 0 ? limitationParts.join(" ") : null,
  };
}

/**
 * Deterministic catalogue of useful single and standard stress tests.
 * Tests unknown/offline targets too only where they are present in the state.
 */
export function createStandardStressSpecs(input: IntelligenceStateInput): StressTestSpec[] {
  const specs: StressTestSpec[] = [];
  for (const satellite of [...input.satellites].sort((a, b) => a.id.localeCompare(b.id))) {
    specs.push({ id: `std-remove-sat-${satellite.id}`, kind: "remove-satellite", satelliteId: satellite.id });
  }
  for (const station of [...input.groundStations].sort((a, b) => a.id.localeCompare(b.id))) {
    specs.push({
      id: `std-remove-gs-${station.id}`,
      kind: "remove-ground-station",
      groundStationId: station.id,
    });
  }
  const activeLinks = input.links
    .filter((link) => link.status === "active")
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const link of activeLinks.slice(0, 24)) {
    specs.push({ id: `std-fail-link-${link.id}`, kind: "fail-link", linkId: link.id });
  }
  const normalizeRegion = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const regionsWithStations = COVERAGE_REGION_IDS.filter(
    (region) =>
      region !== "global" &&
      input.groundStations.some(
        (station) =>
          station.region !== undefined &&
          normalizeRegion(station.region) === normalizeRegion(regionLabelForComparison(region)),
      ),
  );
  for (const region of regionsWithStations) {
    specs.push({ id: `std-regional-${region}`, kind: "regional-loss", region });
  }
  for (const percentage of [10, 25, 50]) {
    specs.push({ id: `std-percentage-${percentage}`, kind: "percentage-loss", percentage });
  }
  for (const percentage of [25, 50]) {
    specs.push({
      id: `std-capacity-${percentage}`,
      kind: "capacity-reduction",
      percentage,
      target: "all",
    });
  }
  for (const percentage of [50, 100]) {
    specs.push({ id: `std-demand-${percentage}`, kind: "demand-increase", percentage });
  }
  return specs;
}

function regionLabelForComparison(region: string): string {
  return region
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export interface PairwiseStressSpecs {
  specs: StressTestSpec[];
  totalCombinations: number;
  limit: number;
  truncated: boolean;
  limitation: string | null;
}

/**
 * Deterministic simultaneous-failure pairs over operational satellites and
 * ground stations. Reports the full candidate count even when the tested list
 * is capped.
 */
export function createPairwiseFailureSpecs(
  input: IntelligenceStateInput,
  maxCombinations = DEFAULT_MAX_COMBINATION_TESTS,
): PairwiseStressSpecs {
  const limit = Math.max(1, Math.min(1000, Math.floor(maxCombinations)));
  const nodes: { kind: "satellite" | "ground-station"; id: string; key: string }[] = [
    ...input.satellites
      .filter((satellite) => satellite.status !== "offline")
      .map((satellite) => ({
        kind: "satellite" as const,
        id: satellite.id,
        key: `satellite:${satellite.id}`,
      })),
    ...input.groundStations
      .filter((station) => station.status !== "offline")
      .map((station) => ({
        kind: "ground-station" as const,
        id: station.id,
        key: `ground-station:${station.id}`,
      })),
  ].sort((left, right) => left.key.localeCompare(right.key));
  const totalCombinations = (nodes.length * (nodes.length - 1)) / 2;
  const specs: StressTestSpec[] = [];
  let truncated = false;
  for (let first = 0; first < nodes.length; first += 1) {
    for (let second = first + 1; second < nodes.length; second += 1) {
      if (specs.length >= limit) {
        truncated = totalCombinations > specs.length;
        break;
      }
      const a = nodes[first];
      const b = nodes[second];
      if (a === undefined || b === undefined) continue;
      const satelliteIds = [a, b].filter((node) => node.kind === "satellite").map((node) => node.id).sort();
      const stationIds = [a, b].filter((node) => node.kind === "ground-station").map((node) => node.id).sort();
      specs.push({
        id: `pair-${a.key}-${b.key}`,
        kind: "multiple-failures",
        satelliteIds,
        groundStationIds: stationIds,
        linkIds: [],
      });
    }
    if (truncated) break;
  }
  return {
    specs,
    totalCombinations,
    limit,
    truncated,
    limitation:
      totalCombinations > specs.length
        ? `${specs.length} of ${totalCombinations} possible operational node pairs are included in this sweep (configured limit ${limit}).`
        : null,
  };
}
