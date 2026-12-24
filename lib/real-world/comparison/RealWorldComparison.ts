/**
 * Real-world infrastructure comparison with saved CONFLUX designs and custom
 * circular configurations.
 *
 * Coverage reuses the existing `calculateGeographicCoverage` geometry model.
 * Real-world orbital elements only determine position; communication capacity,
 * power, availability and network connectivity are NOT known for real
 * satellites and are never inferred here.
 */

import { calculateGeographicCoverage } from "@/lib/simulation/analysis/resilience";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { propagateSatelliteRecord } from "@/lib/real-world/propagation/PropagationService";
import { classifyOrbit } from "@/lib/real-world/catalog/SatelliteRecord";
import { orbitClassForCircularAltitude } from "@/lib/real-world/analytics/CatalogAnalytics";
import type {
  CustomOrbitalConfiguration,
  OrbitClassification,
  RealSatelliteRecord,
  RealWorldComparisonResult,
  RealWorldComparisonSide,
} from "@/types/realWorld";
import type { EngineeringDesign } from "@/types/design";
import type { OrbitalElements, Satellite } from "@/types/space";

export const COMPARISON_COVERAGE_OPTIONS = {
  definition: "geometric-visibility" as const,
  minimumElevationDeg: 10,
  samplingStepDeg: 30,
  region: "global" as const,
};

interface GeometryPoint {
  id: string;
  positionEciMeters: { x: number; y: number; z: number };
}

/** Build minimal Satellite objects only for the existing geometric coverage calculation. */
function geometrySatellites(points: readonly GeometryPoint[]): Satellite[] {
  return points.map((point) => ({
    id: point.id,
    name: point.id,
    category: "communication",
    orbit: {
      semiMajorAxisMeters: 7_000_000,
      eccentricity: 0,
      inclinationRad: 0,
      raanRad: 0,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: 0,
      epochUnixSeconds: 0,
    },
    communicationRangeMeters: 0,
    communicationCapacityMbps: 0,
    powerCapacityWh: 0,
    powerConsumptionRateWatts: 0,
    powerGenerationRateWatts: 0,
    operationalPowerThresholdWh: 0,
    status: "operational",
    currentPowerWh: 0,
    positionEciMeters: point.positionEciMeters,
    velocityEciMetersPerSecond: { x: 0, y: 0, z: 0 },
  }));
}

function geometricCoverageFraction(points: readonly GeometryPoint[], unixSeconds: number): number | null {
  if (points.length === 0) return null;
  try {
    const metrics = calculateGeographicCoverage({
      satellites: geometrySatellites(points),
      groundStations: [],
      links: [],
      unixSeconds,
      options: COMPARISON_COVERAGE_OPTIONS,
    });
    return metrics.geometricCoverageFraction;
  } catch {
    return null;
  }
}

function distribution(values: readonly number[]): { mean: number | null; min: number | null; max: number | null } {
  if (values.length === 0) return { mean: null, min: null, max: null };
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    mean: sum / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

function densityByRegion(classes: readonly OrbitClassification[]): RealWorldComparisonSide["densityByRegion"] {
  const counts = { leo: 0, meo: 0, geo: 0, heo: 0 };
  for (const orbitClass of classes) {
    if (orbitClass === "LEO") counts.leo += 1;
    else if (orbitClass === "MEO") counts.meo += 1;
    else if (orbitClass === "GEO") counts.geo += 1;
    else if (orbitClass === "HEO") counts.heo += 1;
  }
  return counts;
}

function planeCountFor(planes: readonly string[]): number {
  return new Set(planes).size;
}

function coverageLabelText(satellites: number): string {
  if (satellites === 0) return "No satellites selected";
  return "CALCULATED geometric global coverage at one snapshot time (≥10°, 30° grid)";
}

export interface RealWorldGroup {
  id: string;
  name: string;
  records: readonly RealSatelliteRecord[];
}

export function buildRealWorldComparisonSide(
  group: RealWorldGroup,
  comparisonTimeUnixSeconds: number,
): { side: RealWorldComparisonSide; positionsAtTime: GeometryPoint[]; errors: string[] } {
  const records = group.records;
  const altitudesKm: number[] = [];
  const inclinations: number[] = [];
  const periodsMinutes: number[] = [];
  const classes: OrbitClassification[] = [];
  const planes: string[] = [];
  const positions: GeometryPoint[] = [];
  const errors: string[] = [];

  for (const record of records) {
    altitudesKm.push(record.derived.semiMajorAxisMeters / 1_000 - EARTH_MEAN_RADIUS_METERS / 1_000);
    inclinations.push(record.elements.inclinationDeg);
    periodsMinutes.push(record.derived.orbitalPeriodSeconds / 60);
    classes.push(record.orbitClassification);
    planes.push(`${record.elements.inclinationDeg.toFixed(2)}|${(record.elements.raanDeg % 360).toFixed(2)}`);
    try {
      const state = propagateSatelliteRecord(record, comparisonTimeUnixSeconds);
      positions.push({ id: record.id, positionEciMeters: state.positionEciMeters });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `Could not propagate ${record.name}.`);
    }
  }

  const altitude = distribution(altitudesKm);
  const inclination = distribution(inclinations);
  const period = distribution(periodsMinutes);
  const orbitClassCounts: Partial<Record<OrbitClassification, number>> = {};
  for (const orbitClass of classes) {
    orbitClassCounts[orbitClass] = (orbitClassCounts[orbitClass] ?? 0) + 1;
  }
  const coverageFractionGlobal = geometricCoverageFraction(positions, comparisonTimeUnixSeconds);

  return {
    side: {
      id: group.id,
      name: group.name,
      kind: "real-world",
      satellites: records.length,
      altitudeMeanKm: altitude.mean,
      altitudeMinKm: altitude.min,
      altitudeMaxKm: altitude.max,
      inclinationMeanDeg: inclination.mean,
      inclinationMinDeg: inclination.min,
      inclinationMaxDeg: inclination.max,
      periodMeanMinutes: period.mean,
      periodMinMinutes: period.min,
      periodMaxMinutes: period.max,
      orbitalPlaneCount: planeCountFor(planes),
      orbitClassCounts,
      coverageFractionGlobal,
      coverageLabel: coverageLabelText(records.length),
      densityByRegion: densityByRegion(classes),
      provenanceNote:
        "REAL DATA: sourced GP mean elements. CALCULATED: SGP4 positions, altitudes, periods, plane grouping and single-snapshot geometric coverage. Operational capability, power, availability and actual network links are unavailable and not modeled.",
    },
    positionsAtTime: positions,
    errors,
  };
}

export function buildSavedDesignComparisonSide(
  design: EngineeringDesign,
  comparisonTimeUnixSeconds: number,
): RealWorldComparisonSide {
  const altitudesKm: number[] = [];
  const inclinations: number[] = [];
  const periodsMinutes: number[] = [];
  const planes: string[] = [];
  const classes: OrbitClassification[] = [];
  const positions: GeometryPoint[] = [];

  for (const satellite of design.satellites) {
    const orbit = satellite.orbit;
    const altitudeMeters = orbit.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS;
    const periodSeconds = 2 * Math.PI * Math.sqrt((orbit.semiMajorAxisMeters ** 3) / 3.986004418e14);
    altitudesKm.push(altitudeMeters / 1_000);
    inclinations.push((orbit.inclinationRad * 180) / Math.PI);
    periodsMinutes.push(periodSeconds / 60);
    planes.push(
      `${((((orbit.inclinationRad * 180) / Math.PI) % 180).toFixed(2))}|${(
        ((((orbit.raanRad * 180) / Math.PI) % 360) + 360) %
        360
      ).toFixed(2)}`,
    );
    classes.push(
      classifyOrbit({
        periodSeconds,
        apogeeAltitudeMeters: altitudeMeters,
        perigeeAltitudeMeters: altitudeMeters,
        eccentricity: orbit.eccentricity,
      }),
    );
    if (orbit.eccentricity === 0) {
      try {
        const state = propagateOrbit(orbit, comparisonTimeUnixSeconds);
        positions.push({ id: satellite.id, positionEciMeters: state.positionEciMeters });
      } catch {
        // Circular engine orbits should not fail; ignore any invalid record.
      }
    }
  }

  const altitude = distribution(altitudesKm);
  const inclination = distribution(inclinations);
  const period = distribution(periodsMinutes);
  const orbitClassCounts: Partial<Record<OrbitClassification, number>> = {};
  for (const orbitClass of classes) orbitClassCounts[orbitClass] = (orbitClassCounts[orbitClass] ?? 0) + 1;

  return {
    id: design.id,
    name: design.name,
    kind: "saved-design",
    satellites: design.satellites.length,
    altitudeMeanKm: altitude.mean,
    altitudeMinKm: altitude.min,
    altitudeMaxKm: altitude.max,
    inclinationMeanDeg: inclination.mean,
    inclinationMinDeg: inclination.min,
    inclinationMaxDeg: inclination.max,
    periodMeanMinutes: period.mean,
    periodMinMinutes: period.min,
    periodMaxMinutes: period.max,
    orbitalPlaneCount: planeCountFor(planes),
    orbitClassCounts,
    coverageFractionGlobal: geometricCoverageFraction(positions, comparisonTimeUnixSeconds),
    coverageLabel: coverageLabelText(design.satellites.length),
    densityByRegion: densityByRegion(classes),
    provenanceNote:
      "SIMULATED: user-saved CONFLUX Engineering Design Laboratory constellation using circular orbit propagation and a single-snapshot geometric coverage check. Not real-world data.",
  };
}

export function customConfigurationToCircularOrbits(
  config: CustomOrbitalConfiguration,
): Array<{ id: string; orbit: OrbitalElements }> {
  const count = Math.max(1, Math.min(64, Math.floor(config.satelliteCount)));
  const semiMajorAxisMeters = EARTH_MEAN_RADIUS_METERS + Math.max(0, config.altitudeKm) * 1_000;
  const inclinationRad = (config.inclinationDeg * Math.PI) / 180;
  const raanRad = (config.raanDeg * Math.PI) / 180;
  return Array.from({ length: count }, (_, index) => ({
    id: `${config.id}-sat-${(index + 1).toString().padStart(2, "0")}`,
    orbit: {
      semiMajorAxisMeters,
      eccentricity: 0,
      inclinationRad,
      raanRad,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: (2 * Math.PI * index) / count,
      epochUnixSeconds: 0,
    },
  }));
}

export function buildCustomComparisonSide(
  config: CustomOrbitalConfiguration,
  comparisonTimeUnixSeconds: number,
): RealWorldComparisonSide {
  const satellites = customConfigurationToCircularOrbits(config);
  const altitudeKm = Math.max(0, config.altitudeKm);
  const periodsMinutes = satellites.map(({ orbit }) => {
    const periodSeconds = 2 * Math.PI * Math.sqrt((orbit.semiMajorAxisMeters ** 3) / 3.986004418e14);
    return periodSeconds / 60;
  });
  const period = distribution(periodsMinutes);
  const positions: GeometryPoint[] = [];
  for (const satellite of satellites) {
    try {
      const state = propagateOrbit(satellite.orbit, comparisonTimeUnixSeconds);
      positions.push({ id: satellite.id, positionEciMeters: state.positionEciMeters });
    } catch {
      // ignore invalid synthetic orbit
    }
  }
  const orbitClass = orbitClassForCircularAltitude(altitudeKm * 1_000);
  return {
    id: config.id,
    name: config.name,
    kind: "custom",
    satellites: satellites.length,
    altitudeMeanKm: altitudeKm,
    altitudeMinKm: altitudeKm,
    altitudeMaxKm: altitudeKm,
    inclinationMeanDeg: config.inclinationDeg,
    inclinationMinDeg: config.inclinationDeg,
    inclinationMaxDeg: config.inclinationDeg,
    periodMeanMinutes: period.mean,
    periodMinMinutes: period.min,
    periodMaxMinutes: period.max,
    orbitalPlaneCount: 1,
    orbitClassCounts: { [orbitClass]: satellites.length },
    coverageFractionGlobal: geometricCoverageFraction(positions, comparisonTimeUnixSeconds),
    coverageLabel: coverageLabelText(satellites.length),
    densityByRegion: densityByRegion(satellites.map(() => orbitClass)),
    provenanceNote:
      "ASSUMED / SIMULATED: user-defined circular experimental constellation (one orbital plane, evenly spaced satellites). Not a real-world configuration. Single-snapshot geometric coverage.",
  };
}

function subtractNullable(left: number | null, right: number | null): number | null {
  if (left === null || right === null) return null;
  return left - right;
}

export function compareSides(
  left: RealWorldComparisonSide,
  right: RealWorldComparisonSide,
  comparisonTimeUnixSeconds: number,
  extraNotes: string[] = [],
): RealWorldComparisonResult {
  return {
    generatedAtUnixSeconds: Math.floor(Date.now() / 1_000),
    comparisonTimeUnixSeconds,
    sides: [left, right],
    deltas: {
      satellites: left.satellites - right.satellites,
      altitudeMeanKm: subtractNullable(left.altitudeMeanKm, right.altitudeMeanKm),
      inclinationMeanDeg: subtractNullable(left.inclinationMeanDeg, right.inclinationMeanDeg),
      periodMeanMinutes: subtractNullable(left.periodMeanMinutes, right.periodMeanMinutes),
      orbitalPlaneCount: left.orbitalPlaneCount - right.orbitalPlaneCount,
      coverageFractionGlobal: subtractNullable(left.coverageFractionGlobal, right.coverageFractionGlobal),
    },
    notes: [
      "Deltas are left side minus right side.",
      "Altitude is mean semi-major-axis altitude above the spherical Earth.",
      "Coverage is a single-time geometric snapshot using the existing CONFLUX grid visibility model (≥10° minimum elevation, 30° sampling step); it ignores operational status, power, capacity and link budgets.",
      "Real orbital plane count groups satellites by rounded inclination and RAAN; it is an approximation of physical orbital planes.",
      ...extraNotes,
    ],
    limitations: [
      "Public orbital elements do not reveal communication capacity, power reserves, operational availability, mission priorities, actual connectivity or internal failures.",
      "Real satellite positions use SGP4 TEME converted with CONFLUX's GMST rotation; saved designs use CONFLUX's simplified circular two-body model, so models are not identical.",
      "A real satellite group is not a communication network unless the user assigns clearly labeled hypothetical capabilities in Digital Twin Mode.",
    ],
  };
}

export function compareRealWorldWithSavedDesign(
  group: RealWorldGroup,
  design: EngineeringDesign,
  comparisonTimeUnixSeconds: number,
): RealWorldComparisonResult {
  const realResult = buildRealWorldComparisonSide(group, comparisonTimeUnixSeconds);
  const designSide = buildSavedDesignComparisonSide(design, comparisonTimeUnixSeconds);
  return compareSides(realResult.side, designSide, comparisonTimeUnixSeconds, realResult.errors);
}

export function compareRealWorldWithCustom(
  group: RealWorldGroup,
  custom: CustomOrbitalConfiguration,
  comparisonTimeUnixSeconds: number,
): RealWorldComparisonResult {
  const realResult = buildRealWorldComparisonSide(group, comparisonTimeUnixSeconds);
  const customSide = buildCustomComparisonSide(custom, comparisonTimeUnixSeconds);
  return compareSides(realResult.side, customSide, comparisonTimeUnixSeconds, realResult.errors);
}
