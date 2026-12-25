/**
 * Conjunction record construction, deterministic IDs and report export helpers.
 * A conjunction is a predicted geometric close approach, never a collision and
 * never an operational collision probability.
 */

import type {
  ConjunctionObjectDetails,
  ConjunctionRecord,
  OrbitalObject,
  OrbitalStateVector,
} from "@/types/sustainability";
import { freshnessForObjectAt } from "@/lib/sustainability/propagation/ObjectPropagation";

export const CONJUNCTION_LIMITATIONS: readonly string[] = [
  "Geometric conjunction screening only. This is not an operational collision-probability assessment.",
  "Public GP catalogs do not provide position/velocity covariance or uncertainty data, so no collision probability is calculated.",
  "Real catalog objects are propagated with SGP4 near their element epoch; hypothetical objects and fragments use a two-body Kepler model.",
  "Miss distance is sensitive to element age, propagation model, coordinate-frame approximation (TEME treated as CONFLUX ECI) and sampling resolution.",
  "A listed close approach is not a confirmed collision risk. It only means the modeled center-to-center separation is at or below the chosen screening threshold.",
];

export const CANDIDATE_FILTERING_ASSUMPTIONS = [
  "Broad-phase filter: compare each object's osculating radial distance interval [perigee radius, apogee radius].",
  "A pair is skipped only when the radial intervals plus the screening threshold plus a 100 km numerical guard margin do not overlap.",
  "Any pair without usable derived radial bounds is kept and screened (no filtering).",
  "The guard margin is conservative and intentionally larger than the screening threshold for typical errors; it reduces candidate pairs but is not an orbital propagation model.",
];

export const SCREENING_METHOD_NOTE =
  "Deterministic coarse time sampling → local minima detection → golden-section refinement of each local minimum over adjacent samples → calculation of miss distance, relative velocity and ECI states at closest approach.";

export function conjunctionObjectDetails(
  object: OrbitalObject,
  screeningUnixSeconds: number,
): ConjunctionObjectDetails {
  const freshness = freshnessForObjectAt(object, screeningUnixSeconds);
  return {
    objectId: object.id,
    name: object.name,
    objectCategory: object.objectCategory,
    origin: object.origin,
    noradCatalogId: object.noradCatalogId,
    sourceEpochIso: object.elements?.epochIso ?? object.source?.sourceEpochIso ?? null,
    dataFreshness: freshness.status,
    propagationStatus: object.propagationStatus,
    validationStatus: object.validationStatus,
  };
}

export function canonicalPairOrder(
  firstId: string,
  secondId: string,
): [string, string] {
  return firstId.localeCompare(secondId) <= 0 ? [firstId, secondId] : [secondId, firstId];
}

export function conjunctionIdFor(
  firstObjectId: string,
  secondObjectId: string,
  closestApproachUnixSeconds: number,
): string {
  const [a, b] = canonicalPairOrder(firstObjectId, secondObjectId);
  return `conj-${a}--${b}--${closestApproachUnixSeconds.toFixed(1)}`;
}

export function createConjunctionRecord(input: {
  first: OrbitalObject;
  second: OrbitalObject;
  firstState: OrbitalStateVector;
  secondState: OrbitalStateVector;
  closestApproachUnixSeconds: number;
  minimumSeparationMeters: number;
  relativeVelocityMetersPerSecond: number;
  relativePositionEciMeters: { x: number; y: number; z: number };
  relativeVelocityVectorMetersPerSecond: { x: number; y: number; z: number };
  screeningStartUnixSeconds: number;
  screeningEndUnixSeconds: number;
  sampleStepSeconds: number;
  thresholdMeters: number;
  propagationValidity: ConjunctionRecord["propagationValidity"];
}): ConjunctionRecord {
  const firstDetails = conjunctionObjectDetails(input.first, input.screeningStartUnixSeconds);
  const secondDetails = conjunctionObjectDetails(input.second, input.screeningStartUnixSeconds);
  return {
    id: conjunctionIdFor(input.first.id, input.second.id, input.closestApproachUnixSeconds),
    first: firstDetails,
    second: secondDetails,
    closestApproachUnixSeconds: input.closestApproachUnixSeconds,
    minimumSeparationMeters: input.minimumSeparationMeters,
    relativeVelocityMetersPerSecond: input.relativeVelocityMetersPerSecond,
    firstPositionEciMeters: input.firstState.positionEciMeters,
    firstVelocityEciMetersPerSecond: input.firstState.velocityEciMetersPerSecond,
    secondPositionEciMeters: input.secondState.positionEciMeters,
    secondVelocityEciMetersPerSecond: input.secondState.velocityEciMetersPerSecond,
    relativePositionEciMeters: input.relativePositionEciMeters,
    relativeVelocityVectorMetersPerSecond: input.relativeVelocityVectorMetersPerSecond,
    screeningStartUnixSeconds: input.screeningStartUnixSeconds,
    screeningEndUnixSeconds: input.screeningEndUnixSeconds,
    sampleStepSeconds: input.sampleStepSeconds,
    thresholdMeters: input.thresholdMeters,
    sourceEpochIso: {
      first: firstDetails.sourceEpochIso,
      second: secondDetails.sourceEpochIso,
    },
    dataFreshness: {
      first: firstDetails.dataFreshness,
      second: secondDetails.dataFreshness,
    },
    propagationValidity: input.propagationValidity,
    calculationLabel: "geometric-conjunction-screening",
    operationalAssessment: false,
    uncertaintyAvailable: false,
    collisionProbability: null,
    limitations: [...CONJUNCTION_LIMITATIONS],
  };
}

export interface ScreeningReport {
  schemaVersion: 1;
  reportType: "CONFLUX geometric conjunction screening";
  generatedAtIso: string;
  operationalAssessment: false;
  uncertaintyAvailable: false;
  label: "CALCULATED";
  screeningInterval: { startUnixSeconds: number; endUnixSeconds: number };
  thresholdMeters: number;
  sampleStepSeconds: number;
  selectedObjects: ConjunctionRecord["first"][];
  candidatePairCount: number;
  filteredPairCount: number;
  screenedPairCount: number;
  conjunctions: ConjunctionRecord[];
  warnings: string[];
  method: string;
  candidateFiltering: string;
  limitations: string[];
}

export function buildScreeningReport(input: {
  conjunctions: ConjunctionRecord[];
  selectedObjects: ConjunctionObjectDetails[];
  screeningStartUnixSeconds: number;
  screeningEndUnixSeconds: number;
  thresholdMeters: number;
  sampleStepSeconds: number;
  candidatePairCount: number;
  filteredPairCount: number;
  screenedPairCount: number;
  warnings: string[];
  method: string;
  candidateFiltering: string;
  limitations: string[];
  generatedAtUnixSeconds: number;
}): ScreeningReport {
  return {
    schemaVersion: 1,
    reportType: "CONFLUX geometric conjunction screening",
    generatedAtIso: new Date(input.generatedAtUnixSeconds * 1_000).toISOString(),
    operationalAssessment: false,
    uncertaintyAvailable: false,
    label: "CALCULATED",
    screeningInterval: {
      startUnixSeconds: input.screeningStartUnixSeconds,
      endUnixSeconds: input.screeningEndUnixSeconds,
    },
    thresholdMeters: input.thresholdMeters,
    sampleStepSeconds: input.sampleStepSeconds,
    selectedObjects: input.selectedObjects,
    candidatePairCount: input.candidatePairCount,
    filteredPairCount: input.filteredPairCount,
    screenedPairCount: input.screenedPairCount,
    conjunctions: input.conjunctions,
    warnings: input.warnings,
    method: input.method,
    candidateFiltering: input.candidateFiltering,
    limitations: input.limitations,
  };
}
