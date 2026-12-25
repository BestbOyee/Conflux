/**
 * Orbital data exploration analytics. Every statistic is calculated from the
 * currently loaded catalog records; nothing is fabricated or extrapolated to
 * the whole orbital population.
 */

import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { classifyOrbit } from "@/lib/real-world/catalog/SatelliteRecord";
import type {
  OrbitalDataAnalytics,
  OrbitalDistributionBin,
  OrbitalPopulationCell,
  OrbitClassification,
  RealSatelliteCategory,
  RealSatelliteRecord,
  RealWorldCatalogStats,
  SatelliteCatalog,
} from "@/types/realWorld";

export const ALTITUDE_BIN_SPECS: ReadonlyArray<{ label: string; min: number; max: number | null }> = [
  { label: "< 500 km", min: 0, max: 500_000 },
  { label: "500–1,000 km", min: 500_000, max: 1_000_000 },
  { label: "1,000–2,000 km", min: 1_000_000, max: 2_000_000 },
  { label: "2,000–10,000 km", min: 2_000_000, max: 10_000_000 },
  { label: "10,000–20,000 km", min: 10_000_000, max: 20_000_000 },
  { label: "20,000–30,000 km", min: 20_000_000, max: 30_000_000 },
  { label: "30,000–36,000 km", min: 30_000_000, max: 36_000_000 },
  { label: "36,000–40,000 km", min: 36_000_000, max: 40_000_000 },
  { label: "≥ 40,000 km", min: 40_000_000, max: null },
];

export const INCLINATION_BIN_SPECS: ReadonlyArray<{ label: string; min: number; max: number | null }> = Array.from(
  { length: 12 },
  (_, index) => {
    const min = index * 15;
    const max = index === 11 ? null : (index + 1) * 15;
    return {
      label: index === 11 ? "165–180°" : `${min}–${max}°`,
      min,
      max,
    };
  },
);

/** Mean orbital altitude from semi-major axis: a − R, in meters. CALCULATED. */
export function meanAltitudeMetersForRecord(record: RealSatelliteRecord): number {
  return record.derived.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS;
}

export function altitudeBinIndexFor(altitudeMeters: number): number {
  for (let index = 0; index < ALTITUDE_BIN_SPECS.length; index += 1) {
    const spec = ALTITUDE_BIN_SPECS[index]!;
    const aboveMin = altitudeMeters >= spec.min;
    const belowMax = spec.max === null || altitudeMeters < spec.max;
    if (aboveMin && belowMax) return index;
  }
  return ALTITUDE_BIN_SPECS.length - 1;
}

export function inclinationBinIndexFor(inclinationDeg: number): number {
  const clamped = Math.max(0, Math.min(180, inclinationDeg));
  if (clamped >= 180) return INCLINATION_BIN_SPECS.length - 1;
  return Math.min(INCLINATION_BIN_SPECS.length - 1, Math.floor(clamped / 15));
}

export function buildCatalogStats(catalog: SatelliteCatalog | null): RealWorldCatalogStats {
  const emptyCategories: Record<RealSatelliteCategory, number> = {
    communication: 0,
    navigation: 0,
    "earth-observation": 0,
    weather: 0,
    "scientific-research": 0,
    "space-station": 0,
    "cataloged-debris": 0,
    "rocket-body": 0,
    "inactive-satellite": 0,
    "other-object": 0,
  };
  const emptyClasses: Record<OrbitClassification, number> = {
    LEO: 0,
    MEO: 0,
    GEO: 0,
    HEO: 0,
    UNKNOWN: 0,
  };
  if (catalog === null) {
    return {
      loadedCount: 0,
      validCount: 0,
      rejectedCount: 0,
      duplicatesRemoved: 0,
      categoryCounts: emptyCategories,
      orbitClassCounts: emptyClasses,
    };
  }
  const categoryCounts = { ...emptyCategories };
  const orbitClassCounts = { ...emptyClasses };
  for (const record of catalog.records) {
    categoryCounts[record.category] += 1;
    orbitClassCounts[record.orbitClassification] += 1;
  }
  return {
    loadedCount: catalog.records.length,
    validCount: catalog.records.length,
    rejectedCount: catalog.rejected.length,
    duplicatesRemoved: catalog.duplicatesRemoved,
    categoryCounts,
    orbitClassCounts,
  };
}

export function computeOrbitalAnalytics(catalog: SatelliteCatalog | null): OrbitalDataAnalytics {
  const records = catalog?.records ?? [];
  const altitudeBins: OrbitalDistributionBin[] = ALTITUDE_BIN_SPECS.map((spec) => ({ ...spec, count: 0 }));
  const inclinationBins: OrbitalDistributionBin[] = INCLINATION_BIN_SPECS.map((spec) => ({ ...spec, count: 0 }));
  const cells = new Map<string, OrbitalPopulationCell>();
  const categoryMap = new Map<RealSatelliteCategory, string[]>();
  const classMap = new Map<OrbitClassification, string[]>();

  for (const record of records) {
    const altitudeIndex = altitudeBinIndexFor(meanAltitudeMetersForRecord(record));
    const inclinationIndex = inclinationBinIndexFor(record.elements.inclinationDeg);
    altitudeBins[altitudeIndex]!.count += 1;
    inclinationBins[inclinationIndex]!.count += 1;

    const cellKey = `${altitudeIndex}:${inclinationIndex}`;
    const cell = cells.get(cellKey);
    if (cell === undefined) {
      cells.set(cellKey, {
        altitudeBinIndex: altitudeIndex,
        inclinationBinIndex: inclinationIndex,
        count: 1,
        satelliteIds: [record.id],
      });
    } else {
      cell.count += 1;
      cell.satelliteIds.push(record.id);
    }

    const categoryIds = categoryMap.get(record.category) ?? [];
    categoryIds.push(record.id);
    categoryMap.set(record.category, categoryIds);

    const classIds = classMap.get(record.orbitClassification) ?? [];
    classIds.push(record.id);
    classMap.set(record.orbitClassification, classIds);
  }

  const categoryOrder: RealSatelliteCategory[] = [
    "communication",
    "navigation",
    "earth-observation",
    "weather",
    "scientific-research",
    "space-station",
  ];
  const classOrder: OrbitClassification[] = ["LEO", "MEO", "GEO", "HEO", "UNKNOWN"];

  return {
    label: "CALCULATED",
    totalRecords: records.length,
    altitudeBins,
    inclinationBins,
    populationCells: [...cells.values()].sort(
      (left, right) =>
        left.altitudeBinIndex - right.altitudeBinIndex ||
        left.inclinationBinIndex - right.inclinationBinIndex,
    ),
    categoryCounts: categoryOrder.map((category) => ({
      category,
      count: categoryMap.get(category)?.length ?? 0,
      satelliteIds: categoryMap.get(category) ?? [],
    })),
    orbitClassCounts: classOrder.map((orbitClass) => ({
      orbitClass,
      count: classMap.get(orbitClass)?.length ?? 0,
      satelliteIds: classMap.get(orbitClass) ?? [],
    })),
  };
}

export function satelliteIdsInAltitudeBin(records: readonly RealSatelliteRecord[], binIndex: number): string[] {
  return records
    .filter((record) => altitudeBinIndexFor(meanAltitudeMetersForRecord(record)) === binIndex)
    .map((record) => record.id);
}

export function satelliteIdsInInclinationBin(records: readonly RealSatelliteRecord[], binIndex: number): string[] {
  return records
    .filter((record) => inclinationBinIndexFor(record.elements.inclinationDeg) === binIndex)
    .map((record) => record.id);
}

export function satelliteIdsInCell(
  records: readonly RealSatelliteRecord[],
  altitudeBinIndex: number,
  inclinationBinIndex: number,
): string[] {
  return records
    .filter(
      (record) =>
        altitudeBinIndexFor(meanAltitudeMetersForRecord(record)) === altitudeBinIndex &&
        inclinationBinIndexFor(record.elements.inclinationDeg) === inclinationBinIndex,
    )
    .map((record) => record.id);
}

/** Classify a hypothetical/circular design orbit with the same documented rules. */
export function orbitClassForCircularAltitude(altitudeMeters: number): OrbitClassification {
  const radius = EARTH_MEAN_RADIUS_METERS + altitudeMeters;
  const periodSeconds = 2 * Math.PI * Math.sqrt((radius * radius * radius) / 3.986004418e14);
  return classifyOrbit({
    periodSeconds,
    apogeeAltitudeMeters: altitudeMeters,
    perigeeAltitudeMeters: altitudeMeters,
    eccentricity: 0,
  });
}
