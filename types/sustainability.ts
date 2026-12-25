/**
 * Phase 13 space sustainability, orbital debris and conjunction analysis.
 *
 * Pure data contracts. Real catalog records are never modified. Hypothetical
 * objects and fragments are kept in separate fields and carry explicit
 * SIMULATED / ASSUMED labels. Geometric conjunction screening is not an
 * operational collision-probability assessment.
 */

import type { Vec3 } from "./space";
import type {
  DataFreshness,
  DataFreshnessInfo,
  DerivedOrbitalElements,
  GpElements,
  OperationalStatus,
  OrbitalObjectCategory,
  OrbitalPhysicalProperties,
  RealSatelliteCategory,
  RealSatelliteRecord,
  SourceProvenance,
} from "./realWorld";

export type SustainabilityObjectCategory = OrbitalObjectCategory | "hypothetical-satellite" | "hypothetical-fragment";

export type OrbitalRegionId = "leo" | "meo" | "geo" | "high" | "unclassified";

export type SustainabilityRegionId = Exclude<OrbitalRegionId, "unclassified">;

export type ObjectOrigin = "real-catalog" | "hypothetical";

export interface OrbitalRegionDefinition {
  id: OrbitalRegionId;
  label: string;
  shortLabel: string;
  /** Mean-altitude band description in km. Null means unbounded. */
  approximationMinKm: number | null;
  approximationMaxKm: number | null;
  description: string;
}

export interface OrbitalStateVector {
  positionEciMeters: Vec3;
  velocityEciMetersPerSecond: Vec3;
}

export interface FragmentInitialState extends OrbitalStateVector {
  epochUnixSeconds: number;
}

export interface HypotheticalProvenance {
  kind: "hypothetical-simulated";
  generator: string;
  seed: number | null;
  parentEventId: string | null;
  createdAtUnixSeconds: number;
  label: "SIMULATED";
  note: string;
}

/** Unified orbital object for the sustainability workspace. */
export interface OrbitalObject {
  id: string;
  name: string;
  origin: ObjectOrigin;
  objectCategory: SustainabilityObjectCategory;
  operationalStatus: OperationalStatus;
  operationalStatusSource: string | null;
  classificationSource: string;
  noradCatalogId: number | null;
  internationalDesignator: string | null;
  elements: GpElements | null;
  derived: DerivedOrbitalElements | null;
  source: SourceProvenance | null;
  hypotheticalProvenance: HypotheticalProvenance | null;
  freshness: DataFreshnessInfo;
  propagationStatus: "ready" | "unavailable";
  validationStatus: "valid" | "warning" | "invalid";
  /** Null means the source does not provide physical properties. */
  physicalProperties: OrbitalPhysicalProperties | null;
  /** Original Phase 12 record when this object comes from a real catalog. */
  realRecord: RealSatelliteRecord | null;
  /** Initial state used for simulated fragments and user-created objects. */
  initialState: FragmentInitialState | null;
  parentEventId: string | null;
  sizeClass: string | null;
  notes: string[];
}

export interface PropagatedObjectState {
  objectId: string;
  unixSeconds: number;
  state: OrbitalStateVector | null;
  derived: DerivedOrbitalElements | null;
  error: string | null;
  errorCode: string | null;
  label: "CALCULATED";
}

export interface OrbitalObjectFilter {
  searchQuery: string;
  categories: readonly SustainabilityObjectCategory[];
  region: OrbitalRegionId | "all";
  origin: ObjectOrigin | "all";
  minAltitudeKm: number | null;
  maxAltitudeKm: number | null;
  minInclinationDeg: number | null;
  maxInclinationDeg: number | null;
  maxEccentricity: number | null;
  minPeriodMinutes: number | null;
  maxPeriodMinutes: number | null;
}

export interface OrbitalEnvironmentSummary {
  label: "CALCULATED";
  totalObjects: number;
  realCatalogObjects: number;
  hypotheticalObjects: number;
  unclassifiedObjects: number;
  regionCounts: Array<{ regionId: OrbitalRegionId; label: string; count: number; objectIds: string[] }>;
  categoryCounts: Array<{ category: SustainabilityObjectCategory; count: number; objectIds: string[] }>;
  realCategoryCounts: Array<{ category: RealSatelliteCategory; count: number }>;
  originCounts: { real: number; hypothetical: number };
  freshnessCounts: Record<DataFreshness, number>;
  sampledDataset: boolean;
  sampledNote: string;
}

export interface AltitudeShellSummary {
  minAltitudeKm: number;
  maxAltitudeKm: number;
  label: string;
  count: number;
  objectIds: string[];
  shellVolumeKm3: number;
  objectsPerMillionKm3: number;
}

export interface InclinationBandSummary {
  minDeg: number;
  maxDeg: number;
  label: string;
  count: number;
  objectIds: string[];
}

export interface DensityCellSummary {
  altitudeBandLabel: string;
  inclinationBandLabel: string;
  count: number;
  objectIds: string[];
}

export interface OrbitalDensityAnalysis {
  label: "CALCULATED";
  /** Human-readable definition of the density measure used. */
  definitionNote: string;
  limitationNote: string;
  sampledDataset: boolean;
  sampledNote: string;
  totalObjects: number;
  objectsWithOrbitalData: number;
  objectsWithoutOrbitalData: number;
  altitudeShells: AltitudeShellSummary[];
  inclinationBands: InclinationBandSummary[];
  cells: DensityCellSummary[];
  densityByRegion: Array<{
    regionId: OrbitalRegionId;
    label: string;
    count: number;
    objectsPerMillionKm3: number | null;
  }>;
}

/* ------------------------------------------------------------------------- */
/* Conjunction screening                                                     */
/* ------------------------------------------------------------------------- */

export interface ConjunctionScreeningRequest {
  objectIds: readonly string[];
  startUnixSeconds: number;
  endUnixSeconds: number;
  thresholdKm: number;
  sampleStepSeconds?: number;
  maxPairs?: number;
  maxSamplePointsPerPair?: number;
  /** Optional explicit deterministic timestamp recorded in the result. */
  computedAtUnixSeconds?: number;
}

export interface ConjunctionPropagationValidity {
  first: boolean;
  second: boolean;
  valid: boolean;
  notes: string[];
}

export interface ConjunctionObjectDetails {
  objectId: string;
  name: string;
  objectCategory: SustainabilityObjectCategory;
  origin: ObjectOrigin;
  noradCatalogId: number | null;
  sourceEpochIso: string | null;
  dataFreshness: DataFreshness;
  propagationStatus: "ready" | "unavailable";
  validationStatus: "valid" | "warning" | "invalid";
}

export interface ConjunctionRecord {
  id: string;
  first: ConjunctionObjectDetails;
  second: ConjunctionObjectDetails;
  closestApproachUnixSeconds: number;
  minimumSeparationMeters: number;
  relativeVelocityMetersPerSecond: number;
  firstPositionEciMeters: Vec3;
  firstVelocityEciMetersPerSecond: Vec3;
  secondPositionEciMeters: Vec3;
  secondVelocityEciMetersPerSecond: Vec3;
  relativePositionEciMeters: Vec3;
  relativeVelocityVectorMetersPerSecond: Vec3;
  screeningStartUnixSeconds: number;
  screeningEndUnixSeconds: number;
  sampleStepSeconds: number;
  thresholdMeters: number;
  sourceEpochIso: { first: string | null; second: string | null };
  dataFreshness: { first: DataFreshness; second: DataFreshness };
  propagationValidity: ConjunctionPropagationValidity;
  /** Always geometric screening, never an operational assessment. */
  calculationLabel: "geometric-conjunction-screening";
  operationalAssessment: false;
  uncertaintyAvailable: false;
  collisionProbability: null;
  limitations: string[];
}

export interface ConjunctionScreeningProgress {
  phase: "preparing" | "filtering" | "propagating" | "refining" | "done" | "cancelled";
  objectsTotal: number;
  candidatePairs: number;
  pairsProcessed: number;
  conjunctionsFound: number;
  currentPair: string | null;
  basicSamplesEvaluated: number;
  batchIndex: number;
}

export interface ConjunctionScreeningResult {
  id: string;
  screeningStartUnixSeconds: number;
  screeningEndUnixSeconds: number;
  thresholdMeters: number;
  sampleStepSeconds: number;
  computedAtUnixSeconds: number;
  selectedObjects: ConjunctionObjectDetails[];
  selectedObjectCount: number;
  candidatePairCount: number;
  filteredPairCount: number;
  screenedPairCount: number;
  truncated: boolean;
  cancelled: boolean;
  conjunctions: ConjunctionRecord[];
  warnings: string[];
  failedObjectIds: string[];
  /** Deterministic assumptions and limits of the screening run. */
  method: string;
  candidateFiltering: string;
  limitations: string[];
  label: "CALCULATED";
  operationalAssessment: false;
  uncertaintyAvailable: false;
}

export interface SeparationSample {
  unixSeconds: number;
  separationMeters: number | null;
  relativeVelocityMetersPerSecond: number | null;
  firstValid: boolean;
  secondValid: boolean;
}

export interface SeparationSeries {
  conjunctionId: string;
  samples: SeparationSample[];
  method: string;
  label: "CALCULATED";
  note: string;
}

/* ------------------------------------------------------------------------- */
/* Collision avoidance laboratory                                            */
/* ------------------------------------------------------------------------- */

export type ManeuverType = "along-track" | "radial" | "cross-track" | "combined-rtn" | "element-adjustment";

export interface ManeuverConfig {
  conjunctionId: string;
  targetObjectId: string;
  maneuverTimeUnixSeconds: number;
  maneuverType: ManeuverType;
  deltaVAlongTrackMps: number;
  deltaVRadialMps: number;
  deltaVCrossTrackMps: number;
  deltaSemiMajorAxisKm: number;
  deltaEccentricity: number;
  deltaInclinationDeg: number;
  /** ASSUMED spacecraft mass used only for a clearly labeled propellant estimate. */
  assumedWetMassKg: number;
  /** ASSUMED specific impulse used only for a clearly labeled propellant estimate. */
  assumedSpecificImpulseSeconds: number;
  /** Optional operational delta-v budget in m/s (e.g. a mission constraint). */
  operationalDeltaVBudgetMps: number | null;
}

export interface ManeuverValidation {
  valid: boolean;
  errors: string[];
}

export interface ClosestApproachSummary {
  unixSeconds: number;
  separationMeters: number;
  relativeVelocityMetersPerSecond: number;
}

export interface OrbitalElementsSummary {
  semiMajorAxisMeters: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argumentOfPeriapsisDeg: number;
  periodSeconds: number;
  perigeeAltitudeMeters: number;
  apogeeAltitudeMeters: number;
}

export interface TrajectorySample {
  unixSeconds: number;
  positionEciMeters: Vec3;
}

export interface ManeuverResourceEstimate {
  deltaVMagnitudeMps: number;
  assumedWetMassKg: number;
  assumedSpecificImpulseSeconds: number;
  estimatedPropellantMassKg: number | null;
  operationalDeltaVBudgetMps: number | null;
  remainingOperationalDeltaVBudgetMps: number | null;
  withinOperationalBudget: boolean | null;
  label: "ASSUMED";
  note: string;
}

export interface ManeuverMissionImpact {
  originalOrbitAtManeuver: OrbitalElementsSummary | null;
  modifiedOrbitAfterManeuver: OrbitalElementsSummary | null;
  semiMajorAxisChangeMeters: number | null;
  periodChangeSeconds: number | null;
  inclinationChangeDeg: number | null;
  eccentricityChange: number | null;
  geometricGroundCoverageBefore: number | null;
  geometricGroundCoverageAfter: number | null;
  coverageLabel: string;
  tradeoffs: string[];
  note: string;
}

export interface ManeuverEvaluation {
  id: string;
  label: "SIMULATED";
  status: "evaluated" | "rejected";
  rejectionReason: string | null;
  validation: ManeuverValidation;
  conjunctionId: string;
  targetObjectId: string;
  targetObjectName: string;
  otherObjectId: string;
  otherObjectName: string;
  config: ManeuverConfig;
  burnStateBefore: OrbitalStateVector | null;
  burnStateAfter: OrbitalStateVector | null;
  deltaVVectorEciMetersPerSecond: Vec3 | null;
  deltaVMagnitudeMps: number;
  originalClosestApproach: ClosestApproachSummary | null;
  comparisonStartUnixSeconds: number;
  comparisonEndUnixSeconds: number;
  baselineClosestApproach: ClosestApproachSummary | null;
  modifiedClosestApproach: ClosestApproachSummary | null;
  missDistanceChangeMeters: number | null;
  relativeVelocityChangeMetersPerSecond: number | null;
  resource: ManeuverResourceEstimate;
  missionImpact: ManeuverMissionImpact;
  originalTrajectorySamples: TrajectorySample[];
  modifiedTrajectorySamples: TrajectorySample[];
  warnings: string[];
  limitations: string[];
  catalogModified: false;
}

export interface SavedManeuverProposal {
  id: string;
  savedAtUnixSeconds: number;
  evaluation: ManeuverEvaluation;
}

export interface ManeuverTrajectoryComparison {
  label: "CALCULATED";
  note: string;
  originalSamples: TrajectorySample[];
  modifiedSamples: TrajectorySample[];
}

/* ------------------------------------------------------------------------- */
/* Debris generation                                                         */
/* ------------------------------------------------------------------------- */

export type DebrisEventType =
  | "satellite-breakup"
  | "rocket-body-fragmentation"
  | "collision-generated"
  | "deliberate-release";

export type FragmentSizeClass = "large" | "medium" | "small";

export interface DebrisGenerationConfig {
  eventType: DebrisEventType;
  parentObjectId: string;
  eventId?: string;
  creationUnixSeconds: number;
  fragmentCount: number;
  velocitySpreadMps: number;
  seed: number;
  /** Optional assumed mass per fragment; null when not modeled. */
  massPerFragmentKg: number | null;
}

export interface DebrisFragmentData {
  id: string;
  parentEventId: string;
  index: number;
  createdAtUnixSeconds: number;
  initialPositionEciMeters: Vec3;
  initialVelocityEciMetersPerSecond: Vec3;
  sizeClass: FragmentSizeClass;
  massKg: number | null;
  propagationMethod: "two-body-kepler-state";
  provenanceLabel: "SIMULATED";
  deltaVMetersPerSecond: Vec3;
}

export interface DebrisGenerationEvent {
  id: string;
  eventType: DebrisEventType;
  parentObjectId: string;
  parentObjectName: string;
  parentOrigin: ObjectOrigin;
  creationUnixSeconds: number;
  seed: number;
  velocitySpreadMps: number;
  fragmentCountRequested: number;
  fragmentCountGenerated: number;
  discardedReenteredCount: number;
  discardedInvalidCount: number;
  generation: number;
  causedByCollisionId: string | null;
  fragments: DebrisFragmentData[];
  label: "SIMULATED";
  provenanceNote: string;
  assumptions: string[];
  isHistoricalEvent: false;
}

export interface DebrisRegistrySnapshot {
  events: DebrisGenerationEvent[];
  fragments: DebrisFragmentData[];
}

export interface DebrisCascadeConfig {
  collisionRadiusMeters: number;
  maxGenerations: number;
  maxTotalFragments: number;
  screeningWindowSeconds: number;
  thresholdMeters: number;
  sampleStepSeconds: number;
  seed: number;
  fragmentCountPerCollision: number;
  velocitySpreadMps: number;
}

export interface DebrisCascadeCollision {
  generation: number;
  conjunctionId: string;
  fragmentId: string;
  otherObjectId: string;
  collisionUnixSeconds: number;
  separationMeters: number;
  secondaryEventId: string | null;
  notes: string[];
}

export interface DebrisCascadeResult {
  enabled: boolean;
  label: "SIMULATED";
  collisions: DebrisCascadeCollision[];
  secondaryEventIds: string[];
  totalSecondaryFragments: number;
  totalFragmentsAfterCascade: number;
  notes: string[];
  limitations: string[];
}

export interface DebrisImpactReport {
  eventId: string;
  label: "CALCULATED";
  regionId: OrbitalRegionId;
  populationBefore: number;
  populationAfter: number;
  populationIncreaseInRegion: number;
  localDensityBeforePerMillionKm3: number | null;
  localDensityAfterPerMillionKm3: number | null;
  densityIncreasePerMillionKm3: number | null;
  candidatePairsBefore: number;
  candidatePairsAfter: number;
  candidatePairIncrease: number;
  newConjunctionCount: number;
  newConjunctions: ConjunctionRecord[];
  screenedPairCountBefore: number;
  screenedPairCountAfter: number;
  screeningWorkloadNote: string;
  longTermNote: string;
  notes: string[];
}

/* ------------------------------------------------------------------------- */
/* Long-term sustainability modeling                                         */
/* ------------------------------------------------------------------------- */

export interface RegionPopulationCounts {
  activeSatellites: number;
  inactiveSatellites: number;
  rocketBodies: number;
  debris: number;
  otherObjects: number;
}

export type PopulationCounts = Record<SustainabilityRegionId, RegionPopulationCounts>;

export type SustainabilityPolicyId =
  | "unrestricted-growth"
  | "responsible-deployment"
  | "active-debris-mitigation"
  | "high-density"
  | "custom";

export interface SustainabilityIntervention {
  enabled: boolean;
  /** Debris/derelict objects targeted for removal per year by the mission. */
  targetRemovalsPerYear: number;
  /** Lead time before removals begin (mission development/deployment). */
  missionLeadTimeYears: number;
  /** Fraction of attempted removals that succeed, [0, 1]. */
  successFraction: number;
  /** Illustrative relative resource units per successful removal. */
  resourceCostUnitsPerObject: number;
  targetRegion: SustainabilityRegionId | "all";
}

export interface SustainabilityScenarioInput {
  id: string;
  name: string;
  policy: SustainabilityPolicyId;
  baselineLabel: "REAL CATALOG COUNTS" | "SIMULATED HYPOTHETICAL BASELINE";
  baseline: PopulationCounts;
  baselineNote: string;
  durationYears: number;
  /** New active satellites deployed per year at the start of each year. */
  deploymentPerYear: number;
  /** Relative share of deployments and debris generation per region; sums to 1. */
  altitudeDistribution: Record<SustainabilityRegionId, number>;
  /** Fraction of active satellites retired per year, [0, 1]. */
  annualRetirementRate: number;
  /** Fraction of retired satellites that receive successful end-of-life disposal, [0, 1]. */
  disposalCompliance: number;
  /** Years between retirement and disposal removal. */
  disposalDelayYears: number;
  /** Modeled debris fragments generated per year by breakups/collisions (scenario input). */
  debrisGenerationPerYear: number;
  /** Modeled debris-generating events per year (scenario input). */
  debrisEventsPerYear: number;
  /** Uncontrolled orbital lifetime by region; natural decay fraction = 1/lifetime per year. */
  naturalLifetimeYears: Record<SustainabilityRegionId, number>;
  removal: SustainabilityIntervention;
  notes: string[];
}

export interface SustainabilityFlows {
  deployedActive: number;
  retiredActive: number;
  disposedRemoved: number;
  derelictsRetained: number;
  naturallyDecayed: number;
  debrisGenerated: number;
  debrisRemoved: number;
  cumulativeRemovals: number;
  cumulativeResourceCostUnits: number;
  cumulativeDebrisEvents: number;
}

export interface SustainabilityYearRecord {
  year: number;
  byRegion: PopulationCounts;
  totals: {
    activeSatellites: number;
    inactiveSatellites: number;
    rocketBodies: number;
    debris: number;
    otherObjects: number;
    totalObjects: number;
  };
  flows: SustainabilityFlows;
  regionUtilization: Record<SustainabilityRegionId, number>;
}

export interface SustainabilityMetricDefinition {
  id: string;
  label: string;
  unit: string;
  definition: string;
  limitation: string;
}

export interface SustainabilityMetricValue {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  definition: string;
  limitation: string;
  labelKind: "SIMULATED" | "CALCULATED" | "ASSUMED";
}

export interface SustainabilityRunResult {
  scenarioId: string;
  scenarioName: string;
  policy: SustainabilityPolicyId;
  label: "SIMULATED";
  inputSnapshot: SustainabilityScenarioInput;
  initial: SustainabilityYearRecord;
  years: SustainabilityYearRecord[];
  final: SustainabilityYearRecord;
  metrics: SustainabilityMetricValue[];
  metricDefinitions: SustainabilityMetricDefinition[];
  includedProcesses: string[];
  excludedProcesses: string[];
  limitations: string[];
  warnings: string[];
}

export interface SustainabilityComparisonRow {
  metricId: string;
  label: string;
  unit: string;
  values: Array<{ scenarioId: string; scenarioName: string; value: number | null }>;
  bestScenarioId: string | null;
  bestIsLower: boolean;
  definition: string;
}

export interface SustainabilityComparisonResult {
  label: "SIMULATED";
  runs: SustainabilityRunResult[];
  rows: SustainabilityComparisonRow[];
  notes: string[];
  limitations: string[];
}

/* ------------------------------------------------------------------------- */
/* Debris mitigation challenge                                               */
/* ------------------------------------------------------------------------- */

export interface CleanupChallengeCriterion {
  id: string;
  label: string;
  detail: string;
  targetText: string;
  actualText: string;
  met: boolean;
}

export interface CleanupChallengeEvaluation {
  id: string;
  label: "SIMULATED";
  strategyName: string;
  scenarioInput: SustainabilityScenarioInput;
  run: SustainabilityRunResult;
  baselineRun: SustainabilityRunResult;
  metrics: {
    debrisReductionFraction: number | null;
    finalDebris: number;
    baselineFinalDebris: number;
    finalActiveSatellites: number;
    baselineFinalActiveSatellites: number;
    infrastructureImpactFraction: number | null;
    totalResourceConsumptionUnits: number;
    totalRemovals: number;
    timeUntilTargetReductionYears: number | null;
    candidatePairReductionFraction: number | null;
  };
  criteria: CleanupChallengeCriterion[];
  metCount: number;
  totalCount: number;
  passed: boolean;
  debrief: string;
  limitations: string[];
}

/* ------------------------------------------------------------------------- */
/* Guided experiments                                                        */
/* ------------------------------------------------------------------------- */

export type SustainabilityExperimentId =
  | "sus-crowded-orbit"
  | "sus-close-approach"
  | "sus-avoid-collision"
  | "sus-future-orbit";

export interface SustainabilityActivity {
  inspectedObjectIds: string[];
  categoriesExplored: string[];
  regionsExplored: string[];
  filtersUsed: boolean;
  densityAnalysisViewed: boolean;
  screeningRuns: number;
  conjunctionInspectedIds: string[];
  separationChartViewed: boolean;
  maneuverEvaluations: number;
  maneuverImproved: boolean;
  maneuverSaved: boolean;
  sustainabilityRuns: number;
  scenarioAssumptionEdited: boolean;
  policiesCompared: boolean;
  debrisEventsGenerated: number;
  cleanupEvaluated: boolean;
  explanationsOpened: string[];
}

export interface SustainabilityExperimentCriterion {
  id: string;
  label: string;
  detail: string;
  complete: boolean;
}

export interface SustainabilityExperimentProgress {
  experimentId: SustainabilityExperimentId;
  criteria: SustainabilityExperimentCriterion[];
  completed: boolean;
  completedCount: number;
  totalCount: number;
}

export interface SustainabilityExperimentDefinition {
  id: SustainabilityExperimentId;
  title: string;
  subtitle: string;
  difficulty: "Starter" | "Intermediate" | "Advanced";
  estimatedMinutes: number;
  shortDescription: string;
  learningObjectives: string[];
  instructions: string[];
  setupAction: string;
  completionCriteria: string[];
  explanation: string;
}
