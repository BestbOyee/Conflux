/**
 * Phase 7 environmental effects and orbital congestion domain types.
 *
 * These are simplified engineering approximations. They are not physical
 * space-weather, radio-propagation, or collision-risk models.
 */

export type EnvironmentalEventSource = "user" | "scenario" | "automatic";

/**
 * Simplified space-weather event. While active it reduces power generation,
 * increases power consumption, reduces communication capacity, and can degrade
 * operational availability for the selected satellites.
 */
export interface SpaceWeatherEffect {
  id: string;
  kind: "space-weather";
  label: string;
  startedAtSimSeconds: number;
  endsAtSimSeconds: number;
  /** Selected satellites, or null for every satellite in the scenario. */
  affectedSatelliteIds: string[] | null;
  /** Power generation multiplier, in [0, 2]. 1 = no change. */
  powerGenerationMultiplier: number;
  /** Power consumption multiplier, in [0, 5]. 1 = no change. */
  powerConsumptionMultiplier: number;
  /** Satellite communication capacity multiplier, in [0, 1]. 1 = no change. */
  communicationCapacityMultiplier: number;
  /** When true, affected available satellites become `degraded` while active. */
  degradeAvailability: boolean;
  startedByEventId: string;
  source: EnvironmentalEventSource;
}

/**
 * Simplified communication interference. It degrades or temporarily blocks the
 * selected links (by link id, ground station, region, or all links).
 */
export interface CommunicationInterferenceEffect {
  id: string;
  kind: "communication-interference";
  label: string;
  startedAtSimSeconds: number;
  endsAtSimSeconds: number;
  affectedLinkIds: string[];
  affectedGroundStationIds: string[];
  /** Ground-station region labels (for example "Europe"). */
  affectedRegions: string[];
  allLinks: boolean;
  /** Link capacity multiplier, in [0, 1]. 1 = no change. */
  capacityMultiplier: number;
  /** When true, matching links become temporarily unavailable. */
  unavailable: boolean;
  startedByEventId: string;
  source: EnvironmentalEventSource;
}

/**
 * Regional or node-level demand surge layered on top of the existing demand
 * overrides and default link demand.
 */
export interface DemandSurgeEffect {
  id: string;
  kind: "demand-surge";
  label: string;
  startedAtSimSeconds: number;
  endsAtSimSeconds: number;
  affectedRegions: string[];
  affectedNodeKeys: string[];
  allNodes: boolean;
  /** Multiplier applied to offered demand, >= 0. */
  demandMultiplier: number;
  /** Additional offered demand added after multiplication. Mbps. */
  addedDemandMbps: number;
  startedByEventId: string;
  source: EnvironmentalEventSource;
}

export type EnvironmentalEffect =
  | SpaceWeatherEffect
  | CommunicationInterferenceEffect
  | DemandSurgeEffect;

export interface OrbitalCongestionRegionConfig {
  id: string;
  label: string;
  minAltitudeMeters: number;
  maxAltitudeMeters: number;
}

export interface OrbitalCongestionThresholds {
  /** Density warning threshold in satellites per billion cubic kilometres. */
  densityWarningPerBillionKm3: number;
  /** Density high threshold in satellites per billion cubic kilometres. */
  densityHighPerBillionKm3: number;
  /** Satellites sharing one orbital plane within a region that trigger warning. */
  planeWarningSatellites: number;
  /** Satellites sharing one orbital plane within a region that trigger high. */
  planeHighSatellites: number;
}

export interface OrbitalCongestionConfig extends OrbitalCongestionThresholds {
  regions: OrbitalCongestionRegionConfig[];
}

export type CongestionStatus = "low" | "moderate" | "high";

export interface OrbitalCongestionPlaneOccupancy {
  planeKey: string;
  satelliteCount: number;
}

export interface OrbitalCongestionRegionAssessment {
  id: string;
  label: string;
  minAltitudeMeters: number;
  maxAltitudeMeters: number;
  satelliteCount: number;
  volumeKm3: number;
  /** Satellites per billion cubic kilometres of the simplified shell. */
  densityPerBillionKm3: number;
  planeCount: number;
  busiestPlaneSatelliteCount: number;
  planes: OrbitalCongestionPlaneOccupancy[];
  status: CongestionStatus;
  densityExceeded: boolean;
  planeExceeded: boolean;
}

export interface OrbitalCongestionAssessment {
  regions: OrbitalCongestionRegionAssessment[];
  thresholds: OrbitalCongestionThresholds;
  totalSatellitesAssessed: number;
  congestedRegionIds: string[];
  highestDensityRegionId: string | null;
  highestDensityPerBillionKm3: number;
  /**
   * Explicitly false. Density indicators are not collision probability or
   * conjunction predictions.
   */
  collisionRiskModeled: false;
  limitations: string;
}
