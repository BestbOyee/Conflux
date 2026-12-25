/**
 * Catalog record construction and documented derivation of orbital properties
 * from sourced GP mean elements.
 *
 * Formulas (Keplerian two-body, WGS-84 μ and mean Earth radius):
 *   n = meanMotionRevPerDay × 2π / 86400            [rad/s]
 *   a = (μ / n²)^(1/3)                              [m]
 *   period = 86400 / meanMotionRevPerDay            [s]
 *   apogee altitude = a(1 + e) - R_E
 *   perigee altitude = a(1 - e) - R_E
 *
 * These are labeled CALCULATED. They are not direct measurements and do not
 * describe operational status, communication capability or power.
 */

import {
  EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2,
  EARTH_MEAN_RADIUS_METERS,
  SECONDS_PER_DAY,
} from "@/lib/simulation/shared/constants";
import type {
  DataFreshnessInfo,
  DataQualitySummary,
  DerivedOrbitalElements,
  GpElements,
  OperationalStatus,
  OrbitClassification,
  OrbitalObjectCategory,
  OrbitalPhysicalProperties,
  RealSatelliteCategory,
  RealSatelliteRecord,
  SourceProvenance,
} from "@/types/realWorld";
import { evaluateDataFreshness } from "@/lib/real-world/provenance/DataFreshness";

export const REAL_WORLD_CATEGORY_LABELS: Record<RealSatelliteCategory, string> = {
  communication: "Communication",
  navigation: "Navigation",
  "earth-observation": "Earth observation",
  weather: "Weather",
  "scientific-research": "Scientific research",
  "space-station": "Space station",
  "cataloged-debris": "Cataloged debris",
  "rocket-body": "Rocket body",
  "inactive-satellite": "Inactive satellite",
  "other-object": "Other orbital object",
};

export const ORBITAL_OBJECT_CATEGORY_LABELS: Record<OrbitalObjectCategory, string> = {
  "active-satellite": "Active satellite",
  "inactive-satellite": "Inactive satellite",
  "rocket-body": "Rocket body",
  "cataloged-debris": "Cataloged debris",
  "other-object": "Other orbital object",
};

export const OPERATIONAL_STATUS_LABELS: Record<OperationalStatus, string> = {
  active: "Active",
  inactive: "Inactive / non-operational",
  unknown: "Unknown",
  "not-applicable": "Not applicable (not an operational satellite)",
};

/**
 * Object classification from the catalog category and its source. Orbital
 * elements are never used to infer operational status. Mission categories
 * from the curated snapshot or an "active" source group are classified as
 * active satellites with an explicit assumption note; debris and rocket
 * bodies come from a named source/curated classification.
 */
export function classificationForCategory(
  category: RealSatelliteCategory,
  input: { dataMode?: string; classificationSource?: string },
): {
  objectCategory: OrbitalObjectCategory;
  operationalStatus: OperationalStatus;
  operationalStatusSource: string | null;
  classificationSource: string;
} {
  const classificationSource = input.classificationSource ?? "curated-catalog-grouping";
  switch (category) {
    case "cataloged-debris":
      return {
        objectCategory: "cataloged-debris",
        operationalStatus: "not-applicable",
        operationalStatusSource: classificationSource,
        classificationSource,
      };
    case "rocket-body":
      return {
        objectCategory: "rocket-body",
        operationalStatus: "not-applicable",
        operationalStatusSource: classificationSource,
        classificationSource,
      };
    case "inactive-satellite":
      return {
        objectCategory: "inactive-satellite",
        operationalStatus: "inactive",
        operationalStatusSource: classificationSource,
        classificationSource,
      };
    case "other-object":
      return {
        objectCategory: "other-object",
        operationalStatus: "unknown",
        operationalStatusSource: null,
        classificationSource,
      };
    default:
      return {
        objectCategory: "active-satellite",
        operationalStatus: input.dataMode === "imported" ? "unknown" : "active",
        operationalStatusSource:
          input.dataMode === "imported"
            ? "Not provided by TLE import; object type is a user assumption."
            : `${classificationSource} (assumed active satellite; orbit alone never establishes status)`,
        classificationSource,
      };
  }
}

/** Default physical properties: unavailable unless a source supplies them. */
export const UNAVAILABLE_PHYSICAL_PROPERTIES: OrbitalPhysicalProperties = Object.freeze({
  estimatedMassKg: null,
  dimensionsMeters: null,
  crossSectionAreaM2: null,
  radarCrossSectionM2: null,
  sourceNote: "Physical properties are not provided by public GP orbital elements and are not estimated.",
});

export const ORBIT_CLASS_LABELS: Record<OrbitClassification, string> = {
  LEO: "LEO · low Earth orbit",
  MEO: "MEO · medium Earth orbit",
  GEO: "GEO · geosynchronous",
  HEO: "HEO · high/elliptical orbit",
  UNKNOWN: "Unclassified",
};

export function realSatelliteIdForNorad(noradCatalogId: number): string {
  return `real-${noradCatalogId}`;
}

export function deriveOrbitalElements(elements: GpElements): DerivedOrbitalElements {
  const periodSeconds = SECONDS_PER_DAY / elements.meanMotionRevPerDay;
  const meanMotionRadPerSecond = (elements.meanMotionRevPerDay * 2 * Math.PI) / SECONDS_PER_DAY;
  const semiMajorAxisMeters = Math.cbrt(
    EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 / (meanMotionRadPerSecond * meanMotionRadPerSecond),
  );
  const apogeeAltitudeMeters = semiMajorAxisMeters * (1 + elements.eccentricity) - EARTH_MEAN_RADIUS_METERS;
  const perigeeAltitudeMeters = semiMajorAxisMeters * (1 - elements.eccentricity) - EARTH_MEAN_RADIUS_METERS;
  const orbitClassification = classifyOrbit({
    periodSeconds,
    apogeeAltitudeMeters,
    perigeeAltitudeMeters,
    eccentricity: elements.eccentricity,
  });
  return {
    semiMajorAxisMeters,
    apogeeAltitudeMeters,
    perigeeAltitudeMeters,
    orbitalPeriodSeconds: periodSeconds,
    orbitClassification,
    formulaNote:
      "Derived from sourced mean motion and eccentricity with Kepler's third law using μ = 3.986004418e14 m³/s² and mean Earth radius 6,371,000 m (spherical Earth).",
    label: "CALCULATED",
  };
}

export function classifyOrbit(input: {
  periodSeconds: number;
  apogeeAltitudeMeters: number;
  perigeeAltitudeMeters: number;
  eccentricity: number;
}): OrbitClassification {
  const { periodSeconds, apogeeAltitudeMeters, perigeeAltitudeMeters, eccentricity } = input;
  if (
    !Number.isFinite(periodSeconds) ||
    !Number.isFinite(apogeeAltitudeMeters) ||
    !Number.isFinite(perigeeAltitudeMeters)
  ) {
    return "UNKNOWN";
  }
  const apogeeKm = apogeeAltitudeMeters / 1_000;
  const perigeeKm = perigeeAltitudeMeters / 1_000;
  const periodHours = periodSeconds / 3_600;
  if (apogeeKm <= 2_000) return "LEO";
  if (apogeeKm - perigeeKm > 5_000 || eccentricity >= 0.25) return "HEO";
  if (periodHours >= 20 && periodHours <= 28 && perigeeKm >= 25_000) return "GEO";
  if (perigeeKm >= 2_000) return "MEO";
  return "UNKNOWN";
}

export function createDataQualitySummary(
  elements: GpElements,
  provenance: SourceProvenance,
): DataQualitySummary {
  const issues = [...provenance.validationMessages];
  if (elements.ephemerisType !== null && elements.ephemerisType !== 0) {
    issues.push(`Ephemeris type ${elements.ephemerisType} is not SGP4.`);
  }
  if (elements.internationalDesignator === null) {
    issues.push("International designator is unavailable.");
  }
  if (elements.objectName.startsWith("UNNAMED") || elements.objectName.startsWith("NORAD ")) {
    issues.push("Object name was not supplied by the source; display name uses a catalog fallback.");
  }
  return {
    status: issues.length > 0 ? "warning" : "valid",
    issues,
  };
}

export function createRealSatelliteRecord(input: {
  elements: GpElements;
  category: RealSatelliteCategory;
  provenance: SourceProvenance;
  builtAtUnixSeconds: number;
  categorySource?: RealSatelliteRecord["categorySource"];
  classificationSource?: string;
  objectCategory?: OrbitalObjectCategory;
  operationalStatus?: OperationalStatus;
  operationalStatusSource?: string | null;
  physicalProperties?: OrbitalPhysicalProperties | null;
}): RealSatelliteRecord {
  const classification = classificationForCategory(input.category, {
    dataMode: input.provenance.dataMode,
    classificationSource: input.classificationSource,
  });
  const derived = deriveOrbitalElements(input.elements);
  const provenance: SourceProvenance = {
    ...input.provenance,
    transformations: [...input.provenance.transformations, "Orbital properties derived from mean elements with Kepler's third law."],
  };
  const quality = createDataQualitySummary(input.elements, provenance);
  if (quality.status === "warning" && provenance.validationStatus === "valid") {
    provenance.validationStatus = "warning";
  }
  const freshness: DataFreshnessInfo = evaluateDataFreshness({
    sourceEpochUnixSeconds: input.elements.epochUnixSeconds,
    retrievedAtUnixSeconds: provenance.retrievedAtUnixSeconds,
    atUnixSeconds: input.builtAtUnixSeconds,
    dataMode: provenance.dataMode,
  });
  return {
    id: realSatelliteIdForNorad(input.elements.noradCatalogId),
    noradCatalogId: input.elements.noradCatalogId,
    name: input.elements.objectName,
    internationalDesignator: input.elements.internationalDesignator,
    category: input.category,
    categorySource: input.categorySource ?? "curated-catalog-grouping",
    orbitClassification: derived.orbitClassification,
    elements: input.elements,
    derived,
    source: provenance,
    freshness,
    quality,
    objectCategory: input.objectCategory ?? classification.objectCategory,
    operationalStatus: input.operationalStatus ?? classification.operationalStatus,
    operationalStatusSource:
      input.operationalStatusSource !== undefined
        ? input.operationalStatusSource
        : classification.operationalStatusSource,
    classificationSource: classification.classificationSource,
    physicalProperties: input.physicalProperties ?? { ...UNAVAILABLE_PHYSICAL_PROPERTIES },
  };
}

/** Convert a real record's orbital geometry to an equivalent circular orbit. */
export function equivalentCircularOrbit(elements: GpElements): {
  semiMajorAxisMeters: number;
  eccentricity: 0;
  inclinationRad: number;
  raanRad: number;
  argumentOfPeriapsisRad: number;
  meanAnomalyAtEpochRad: number;
  epochUnixSeconds: number;
} {
  const derived = deriveOrbitalElements(elements);
  return {
    semiMajorAxisMeters: derived.semiMajorAxisMeters,
    eccentricity: 0,
    inclinationRad: (elements.inclinationDeg * Math.PI) / 180,
    raanRad: (elements.raanDeg * Math.PI) / 180,
    argumentOfPeriapsisRad: (elements.argumentOfPeriapsisDeg * Math.PI) / 180,
    meanAnomalyAtEpochRad: (elements.meanAnomalyDeg * Math.PI) / 180,
    epochUnixSeconds: elements.epochUnixSeconds,
  };
}

export function categoryLabel(category: RealSatelliteCategory): string {
  return REAL_WORLD_CATEGORY_LABELS[category];
}
