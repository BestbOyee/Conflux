/**
 * Phase 12 real-world space data contracts.
 *
 * These types are dependency-free. They preserve provenance for every
 * external orbital record and keep sourced, calculated, simulated and
 * assumed values separate. Public orbital elements never describe a
 * satellite's operational condition.
 */

import type { Vec3 } from "./space";

/** Labels shown anywhere a value could be confused with a real measurement. */
export type RealWorldDataLabel = "REAL DATA" | "CALCULATED" | "SIMULATED" | "ASSUMED";

export type RealSatelliteCategory =
  | "communication"
  | "navigation"
  | "earth-observation"
  | "weather"
  | "scientific-research"
  | "space-station"
  | "cataloged-debris"
  | "rocket-body"
  | "inactive-satellite"
  | "other-object";

/**
 * Phase 13 orbital object classification. Classification comes from a curated
 * grouping or a named source group, never from orbital elements alone.
 */
export type OrbitalObjectCategory =
  | "active-satellite"
  | "inactive-satellite"
  | "rocket-body"
  | "cataloged-debris"
  | "other-object";

export type OperationalStatus = "active" | "inactive" | "unknown" | "not-applicable";

/** Physical properties are optional; null means the source did not provide them. */
export interface OrbitalPhysicalProperties {
  estimatedMassKg: number | null;
  dimensionsMeters: string | null;
  crossSectionAreaM2: number | null;
  radarCrossSectionM2: number | null;
  /** Where the values came from, or which fields are unavailable. */
  sourceNote: string;
}

/** Named CelesTrak GP group queries that return object classifications. */
export type CatalogGroupId =
  | "active"
  | "debris"
  | "rocket-bodies"
  | "cosmos-2251-debris"
  | "iridium-33-debris"
  | "fengyun-1c-debris";

export type OrbitClassification = "LEO" | "MEO" | "GEO" | "HEO" | "UNKNOWN";

export type DataFreshness = "current" | "aging" | "stale" | "unavailable";

export type CatalogDataMode = "fresh" | "cached" | "bundled-fallback" | "imported";

export type RealWorldDataSourceId = "celestrak" | "spacetrack" | "bundled-snapshot" | "tle-import";

export type OrbitElementFormat = "omm-json" | "tle";

/** Raw OMM JSON keywords returned by CelesTrak / Space-Track GP queries. */
export interface RawOmmRecord {
  OBJECT_NAME?: string | null;
  OBJECT_ID?: string | null;
  EPOCH?: string | null;
  MEAN_MOTION?: number | string | null;
  ECCENTRICITY?: number | string | null;
  INCLINATION?: number | string | null;
  RA_OF_ASC_NODE?: number | string | null;
  ARG_OF_PERICENTER?: number | string | null;
  MEAN_ANOMALY?: number | string | null;
  EPHEMERIS_TYPE?: number | string | null;
  CLASSIFICATION_TYPE?: string | null;
  NORAD_CAT_ID?: number | string | null;
  ELEMENT_SET_NO?: number | string | null;
  REV_AT_EPOCH?: number | string | null;
  BSTAR?: number | string | null;
  MEAN_MOTION_DOT?: number | string | null;
  MEAN_MOTION_DDOT?: number | string | null;
}

/** Parsed orbital elements common to OMM JSON and TLE records. */
export interface GpElements {
  noradCatalogId: number;
  objectName: string;
  internationalDesignator: string | null;
  epochIso: string;
  epochUnixSeconds: number;
  /** Mean motion in revolutions per day. */
  meanMotionRevPerDay: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argumentOfPeriapsisDeg: number;
  meanAnomalyDeg: number;
  ephemerisType: number | null;
  classificationType: string | null;
  elementSetNumber: number | null;
  revolutionAtEpoch: number | null;
  bstar: number | null;
  meanMotionDot: number | null;
  meanMotionDdot: number | null;
  sourceFormat: OrbitElementFormat;
  /** Original TLE lines when sourceFormat is "tle". */
  tleLine1?: string;
  tleLine2?: string;
}

/** Values derived from sourced elements with documented formulas. */
export interface DerivedOrbitalElements {
  semiMajorAxisMeters: number;
  apogeeAltitudeMeters: number;
  perigeeAltitudeMeters: number;
  orbitalPeriodSeconds: number;
  orbitClassification: OrbitClassification;
  /** Formula/source note shown in technical details. */
  formulaNote: string;
  label: RealWorldDataLabel;
}

export interface FreshnessThresholds {
  currentMaxAgeSeconds: number;
  agingMaxAgeSeconds: number;
  expandedValiditySeconds: number;
  maxPropagationAgeSeconds: number;
  propagationWarningSeconds: number;
}

export interface DataFreshnessInfo {
  status: DataFreshness;
  /** Age of the orbital elements at the requested time. Negative clamped to zero. */
  elementAgeSeconds: number;
  /** Age of the retrieval snapshot at the requested time. */
  retrievalAgeSeconds: number;
  hasExpandedAccuracyWarning: boolean;
  isExpired: boolean;
  note: string;
}

export interface SourceStamp {
  id: RealWorldDataSourceId;
  name: string;
  /** Public endpoint or documentation URL. Never includes credentials. */
  url: string;
  usageNote: string;
}

/** Provenance attached to every external record and to the loaded catalog. */
export interface SourceProvenance {
  source: SourceStamp;
  /** ISO timestamp when the source record was retrieved or snapshot built. */
  retrievedAtIso: string;
  retrievedAtUnixSeconds: number;
  /** ISO epoch of the orbital elements. */
  sourceEpochIso: string;
  sourceEpochUnixSeconds: number;
  /** Original OMM record or TLE text, kept verbatim for auditability. */
  originalRecord: RawOmmRecord | { tleLine1: string; tleLine2: string };
  parsingStatus: "valid" | "rejected";
  validationStatus: "valid" | "warning" | "invalid";
  validationMessages: string[];
  transformations: string[];
  dataMode: CatalogDataMode;
}

export type DataQualityStatus = "valid" | "warning" | "rejected";

export interface DataQualitySummary {
  status: DataQualityStatus;
  issues: string[];
}

export interface RealSatelliteRecord {
  /** Stable internal id used by the UI and Digital Twin: `real-<norad>`. */
  id: string;
  noradCatalogId: number;
  name: string;
  internationalDesignator: string | null;
  category: RealSatelliteCategory;
  categorySource: "curated-catalog-grouping" | "source-group-classification" | "user-import-assumption";
  orbitClassification: OrbitClassification;
  elements: GpElements;
  derived: DerivedOrbitalElements;
  source: SourceProvenance;
  /** Freshness at catalog build time. UI recomputes freshness at display time. */
  freshness: DataFreshnessInfo;
  quality: DataQualitySummary;
  /** Phase 13 classification. Never inferred from orbital elements. */
  objectCategory?: OrbitalObjectCategory;
  operationalStatus?: OperationalStatus;
  operationalStatusSource?: string | null;
  classificationSource?: string;
  physicalProperties?: OrbitalPhysicalProperties | null;
}

export interface RejectedCatalogRecord {
  raw: unknown;
  source: SourceStamp;
  reason: string;
  retrievedAtIso: string;
}

export interface CatalogSourceInfo extends SourceStamp {
  /** What the source provides and what it does not provide. */
  provides: string;
  limitations: readonly string[];
  retrievalMethod: string;
}

export interface SatelliteCatalog {
  schemaVersion: 1;
  catalogId: string;
  loadedAtIso: string;
  loadedAtUnixSeconds: number;
  retrievalTimestampIso: string;
  retrievedAtUnixSeconds: number;
  dataMode: CatalogDataMode;
  source: CatalogSourceInfo;
  freshness: DataFreshnessInfo;
  records: RealSatelliteRecord[];
  rejected: RejectedCatalogRecord[];
  warnings: string[];
  /** Number of duplicate NORAD ids removed during ingestion. */
  duplicatesRemoved: number;
}

export type CatalogDelivery = "network" | "cache" | "bundled-fallback" | "import";

export interface CatalogLoadResult {
  catalog: SatelliteCatalog;
  delivery: CatalogDelivery;
  /** True when a refresh was attempted and failed, so stale/cached/bundled data is shown. */
  degraded: boolean;
  message: string;
  errors: string[];
}

export interface CachedCatalogEnvelope {
  schemaVersion: 1;
  savedAtIso: string;
  savedAtUnixSeconds: number;
  catalog: SatelliteCatalog;
}

/** Observer location used for look angles and pass prediction. */
export interface ObserverLocation {
  id: string;
  name: string;
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeMeters: number;
  minimumElevationDeg: number;
  /** Set when the observer is a CONFLUX sample ground station (label ASSUMED). */
  sourceStationId?: string;
  label: RealWorldDataLabel;
}

export interface GeodeticDegrees {
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeMeters: number;
}

export interface LookAngles {
  elevationDeg: number;
  azimuthDeg: number;
  rangeMeters: number;
  visible: boolean;
  minimumElevationDeg: number;
}

export interface PropagatedSatelliteState {
  noradCatalogId: number;
  unixSeconds: number;
  /** SGP4 native TEME position, meters. */
  temePositionMeters: Vec3;
  /** SGP4 native TEME velocity, meters per second. */
  temeVelocityMetersPerSecond: Vec3;
  /**
   * Position used by CONFLUX calculations. TEME is treated as the existing
   * ECI frame; the TEME/J2000 frame difference is documented as a limitation.
   */
  positionEciMeters: Vec3;
  velocityEciMetersPerSecond: Vec3;
  geodetic: GeodeticDegrees;
  speedMetersPerSecond: number;
  /** Always calculated by SGP4, never a direct measurement. */
  label: "CALCULATED";
  accuracyWarning: string | null;
}

export interface PassSample {
  unixSeconds: number;
  elevationDeg: number;
  azimuthDeg: number;
  rangeMeters: number;
}

export interface SatellitePass {
  satelliteId: string;
  noradCatalogId: number;
  satelliteName: string;
  observer: ObserverLocation;
  riseUnixSeconds: number;
  maxUnixSeconds: number;
  setUnixSeconds: number;
  durationSeconds: number;
  maxElevationDeg: number;
  riseAzimuthDeg: number;
  maxAzimuthDeg: number;
  setAzimuthDeg: number;
  /** Passes are geometric (above minimum elevation), not optical/sunlit passes. */
  approximate: true;
  method: "sampling-plus-bisection-refinement";
  samples: PassSample[];
}

export interface PassPredictionOptions {
  startUnixSeconds: number;
  searchHours: number;
  maxPasses: number;
  sampleStepSeconds: number;
  minimumElevationDeg?: number;
}

export interface PassPredictionResult {
  satelliteId: string;
  noradCatalogId: number;
  observer: ObserverLocation;
  startUnixSeconds: number;
  endUnixSeconds: number;
  passes: SatellitePass[];
  label: "CALCULATED";
  note: string;
}

export interface RealWorldCatalogStats {
  loadedCount: number;
  validCount: number;
  rejectedCount: number;
  duplicatesRemoved: number;
  categoryCounts: Record<RealSatelliteCategory, number>;
  orbitClassCounts: Record<OrbitClassification, number>;
}

export interface OrbitalDistributionBin {
  label: string;
  min: number;
  max: number | null;
  count: number;
}

export interface OrbitalPopulationCell {
  altitudeBinIndex: number;
  inclinationBinIndex: number;
  count: number;
  satelliteIds: string[];
}

export interface OrbitalDataAnalytics {
  label: "CALCULATED";
  totalRecords: number;
  altitudeBins: OrbitalDistributionBin[];
  inclinationBins: OrbitalDistributionBin[];
  populationCells: OrbitalPopulationCell[];
  categoryCounts: Array<{ category: RealSatelliteCategory; count: number; satelliteIds: string[] }>;
  orbitClassCounts: Array<{ orbitClass: OrbitClassification; count: number; satelliteIds: string[] }>;
}

/** A design configuration created for comparison or Digital Twin testing. */
export interface CustomOrbitalConfiguration {
  id: string;
  name: string;
  satelliteCount: number;
  altitudeKm: number;
  inclinationDeg: number;
  raanDeg: number;
}

export interface RealWorldComparisonSide {
  id: string;
  name: string;
  kind: "real-world" | "saved-design" | "custom";
  satellites: number;
  altitudeMeanKm: number | null;
  altitudeMinKm: number | null;
  altitudeMaxKm: number | null;
  inclinationMeanDeg: number | null;
  inclinationMinDeg: number | null;
  inclinationMaxDeg: number | null;
  periodMeanMinutes: number | null;
  periodMinMinutes: number | null;
  periodMaxMinutes: number | null;
  orbitalPlaneCount: number;
  orbitClassCounts: Partial<Record<OrbitClassification, number>>;
  coverageFractionGlobal: number | null;
  coverageLabel: string;
  densityByRegion: {
    leo: number;
    meo: number;
    geo: number;
    heo: number;
  };
  provenanceNote: string;
}

export interface RealWorldComparisonResult {
  generatedAtUnixSeconds: number;
  comparisonTimeUnixSeconds: number;
  sides: [RealWorldComparisonSide, RealWorldComparisonSide];
  deltas: {
    satellites: number;
    altitudeMeanKm: number | null;
    inclinationMeanDeg: number | null;
    periodMeanMinutes: number | null;
    orbitalPlaneCount: number;
    coverageFractionGlobal: number | null;
  };
  notes: string[];
  limitations: string[];
}

/** Hypothetical capabilities and ground-station assumptions for Digital Twin Mode. */
export interface DigitalTwinAssumptions {
  communicationCapacityMbps: number;
  communicationRangeKm: number;
  powerCapacityWh: number;
  powerConsumptionWatts: number;
  powerGenerationWatts: number;
  operationalPowerThresholdWh: number;
  stationCapacityMbps: number;
  stationRangeKm: number;
  stationMinimumElevationDeg: number;
  interSatelliteLinksEnabled: boolean;
  satelliteStatus: "operational";
}

export interface DigitalTwinGroundStationInput {
  id: string;
  name: string;
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeMeters: number;
}

export interface DigitalTwinConfig {
  name: string;
  realSatelliteIds: string[];
  groundStations: DigitalTwinGroundStationInput[];
  assumptions: DigitalTwinAssumptions;
  epochUnixSeconds: number;
  fixedStepSeconds: number;
}

export interface DigitalTwinMaterializedSatellite {
  id: string;
  noradCatalogId: number;
  name: string;
  sourceRecordId: string;
  category: RealSatelliteCategory;
  /** Equivalent circular elements used by the existing CONFLUX engine. */
  circularOrbit: {
    semiMajorAxisMeters: number;
    inclinationRad: number;
    raanRad: number;
    meanAnomalyAtEpochRad: number;
    epochUnixSeconds: number;
  };
  assumptions: {
    communicationCapacityMbps: RealWorldDataLabel;
    communicationRangeMeters: RealWorldDataLabel;
    powerCapacityWh: RealWorldDataLabel;
  };
  notes: string[];
}

export interface DigitalTwinSnapshot {
  name: string;
  createdAtIso: string;
  simulationTimeSeconds: number;
  unixSeconds: number;
  clockRunning: boolean;
  speedMultiplier: number;
  state: import("./simulation").SimulationState;
  assumptions: DigitalTwinAssumptions;
  satellites: DigitalTwinMaterializedSatellite[];
  groundStationIds: string[];
  activity: {
    disableCount: number;
    restoreCount: number;
    stationDisableCount: number;
    stepsRun: number;
  };
  isolationNote: string;
}

/** Evidence recorded from real user actions for guided experiment progress. */
export interface RealWorldActivity {
  inspectedNoradIds: number[];
  categoriesExplored: RealSatelliteCategory[];
  searched: boolean;
  filtered: boolean;
  passPredictedFor: number[];
  comparedRealIds: string[];
  comparedDesign: boolean;
  comparedCustom: boolean;
  twinLoaded: boolean;
  twinDisableCount: number;
  twinRestoreCount: number;
  twinStepCount: number;
}

export type RealWorldExperimentId =
  | "rw-explore-infrastructure"
  | "rw-predict-pass"
  | "rw-real-orbits-hypothetical-networks"
  | "rw-build-better-constellation";

export interface RealWorldExperimentCriterion {
  id: string;
  label: string;
  detail: string;
  complete: boolean;
}

export interface RealWorldExperimentProgress {
  experimentId: RealWorldExperimentId;
  criteria: RealWorldExperimentCriterion[];
  completed: boolean;
  completedCount: number;
  totalCount: number;
}

export interface RealWorldExperimentDefinition {
  id: RealWorldExperimentId;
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
