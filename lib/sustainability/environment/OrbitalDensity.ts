/**
 * Orbital density analysis.
 *
 * Density is NOT a visual particle count and NOT a collision probability.
 * It is a transparent count per modeled altitude-shell volume:
 *
 *   mean orbital altitude = semiMajorAxis − 6,371 km
 *   shell volume = 4π × outer radius³ ÷ 3 − 4π × inner radius³ ÷ 3
 *   density = objects in shell ÷ shell volume, in objects per million km³
 *
 * Eccentric objects are assigned to the shell containing their mean altitude,
 * not to the time they spend at each radius. Inclination and altitude grids
 * count actual selected objects. The visualization never substitutes
 * particle density for these calculations.
 */

import type { OrbitalObject, OrbitalDensityAnalysis, OrbitalRegionId, SustainabilityRegionId } from "@/types/sustainability";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { objectOrbitalParameters } from "@/lib/sustainability/propagation/ObjectPropagation";
import { SUSTAINABILITY_REGION_IDS, regionMeanAltitudeRangeKm, regionLabel } from "./OrbitalRegions";
import { regionForObject } from "./OrbitalEnvironment";

export interface AltitudeShellDefinition {
  minAltitudeKm: number;
  maxAltitudeKm: number;
  label: string;
}

export const ALTITUDE_SHELLS: readonly AltitudeShellDefinition[] = [
  { minAltitudeKm: 0, maxAltitudeKm: 500, label: "0–500 km" },
  { minAltitudeKm: 500, maxAltitudeKm: 1_000, label: "500–1,000 km" },
  { minAltitudeKm: 1_000, maxAltitudeKm: 1_500, label: "1,000–1,500 km" },
  { minAltitudeKm: 1_500, maxAltitudeKm: 2_000, label: "1,500–2,000 km" },
  { minAltitudeKm: 2_000, maxAltitudeKm: 5_000, label: "2,000–5,000 km" },
  { minAltitudeKm: 5_000, maxAltitudeKm: 10_000, label: "5,000–10,000 km" },
  { minAltitudeKm: 10_000, maxAltitudeKm: 20_000, label: "10,000–20,000 km" },
  { minAltitudeKm: 20_000, maxAltitudeKm: 35_786, label: "20,000–35,786 km" },
  { minAltitudeKm: 35_786, maxAltitudeKm: 35_986, label: "GEO belt · 35,786–35,986 km" },
  { minAltitudeKm: 35_986, maxAltitudeKm: 1_000_000, label: "above GEO · 35,986–1,000,000 km" },
];

export const INCLINATION_BANDS: readonly { minDeg: number; maxDeg: number; label: string }[] = Array.from(
  { length: 12 },
  (_, index) => {
    const minDeg = index * 15;
    const maxDeg = index === 11 ? 180 : (index + 1) * 15;
    return { minDeg, maxDeg, label: `${minDeg}–${maxDeg}°` };
  },
);

export const DENSITY_DEFINITION =
  "Objects per million cubic kilometers in modeled mean-altitude shells: count divided by shell volume, where shell volume = 4π × outer radius³ ÷ 3 − 4π × inner radius³ ÷ 3 and Earth radius R = 6,371 km. Eccentric objects are counted in the shell of their mean altitude.";

export const DENSITY_LIMITATION =
  "This is an object-count-per-volume indicator from the loaded objects, not a spatial flux model and not a collision probability. Orbital objects are not uniformly distributed inside a shell; eccentric objects cross several shells during an orbit. The loaded catalog is usually a sample, not the complete orbital population.";

export function shellVolumeKm3(minAltitudeKm: number, maxAltitudeKm: number): number {
  const earthRadiusKm = EARTH_MEAN_RADIUS_METERS / 1_000;
  const inner = earthRadiusKm + minAltitudeKm;
  const outer = earthRadiusKm + maxAltitudeKm;
  return (4 / 3) * Math.PI * (outer ** 3 - inner ** 3);
}

export function objectsPerMillionKm3(count: number, minAltitudeKm: number, maxAltitudeKm: number): number {
  const volume = shellVolumeKm3(minAltitudeKm, maxAltitudeKm);
  if (!Number.isFinite(volume) || volume <= 0) return 0;
  return count / (volume / 1_000_000);
}

export function computeOrbitalDensity(
  objects: readonly OrbitalObject[],
  options: { sampledDataset?: boolean; sampledNote?: string } = {},
): OrbitalDensityAnalysis {
  const altitudeShellCounts = ALTITUDE_SHELLS.map(() => [] as string[]);
  const inclinationBandCounts = INCLINATION_BANDS.map(() => [] as string[]);
  const cellMap = new Map<string, string[]>();
  const objectsByRegion = new Map<OrbitalRegionId, OrbitalObject[]>();
  let objectsWithOrbitalData = 0;
  let objectsWithoutOrbitalData = 0;

  for (const object of objects) {
    const parameters = objectOrbitalParameters(object);
    if (parameters === null) {
      objectsWithoutOrbitalData += 1;
      continue;
    }
    objectsWithOrbitalData += 1;
    const region = regionForObject(object);
    const regionList = objectsByRegion.get(region) ?? [];
    regionList.push(object);
    objectsByRegion.set(region, regionList);

    const altitudeKm = parameters.meanAltitudeKm;
    const altitudeIndex = ALTITUDE_SHELLS.findIndex(
      (shell) => altitudeKm >= shell.minAltitudeKm && altitudeKm < shell.maxAltitudeKm,
    );
    const resolvedAltitudeIndex =
      altitudeIndex === -1 ? ALTITUDE_SHELLS.length - 1 : altitudeIndex;
    altitudeShellCounts[resolvedAltitudeIndex]?.push(object.id);

    const inclinationDeg = Math.max(0, Math.min(180, parameters.inclinationDeg));
    const inclinationIndex = Math.min(
      INCLINATION_BANDS.length - 1,
      Math.floor(inclinationDeg / 15),
    );
    inclinationBandCounts[inclinationIndex]?.push(object.id);

    const shellLabel = ALTITUDE_SHELLS[resolvedAltitudeIndex]?.label ?? "";
    const bandLabel = INCLINATION_BANDS[inclinationIndex]?.label ?? "";
    const cellKey = `${shellLabel}|${bandLabel}`;
    const cellList = cellMap.get(cellKey) ?? [];
    cellList.push(object.id);
    cellMap.set(cellKey, cellList);
  }

  const altitudeShells = ALTITUDE_SHELLS.map((shell, index) => {
    const objectIds = altitudeShellCounts[index] ?? [];
    const volume = shellVolumeKm3(shell.minAltitudeKm, shell.maxAltitudeKm);
    return {
      minAltitudeKm: shell.minAltitudeKm,
      maxAltitudeKm: shell.maxAltitudeKm,
      label: shell.label,
      count: objectIds.length,
      objectIds,
      shellVolumeKm3: volume,
      objectsPerMillionKm3: objectIds.length / (volume / 1_000_000),
    };
  });

  const inclinationBands = INCLINATION_BANDS.map((band, index) => {
    const objectIds = inclinationBandCounts[index] ?? [];
    return {
      minDeg: band.minDeg,
      maxDeg: band.maxDeg,
      label: band.label,
      count: objectIds.length,
      objectIds,
    };
  });

  const cells = [...cellMap.entries()]
    .map(([key, objectIds]) => {
      const [altitudeBandLabel = "", inclinationBandLabel = ""] = key.split("|");
      return { altitudeBandLabel, inclinationBandLabel, count: objectIds.length, objectIds };
    })
    .sort(
      (left, right) =>
        left.altitudeBandLabel.localeCompare(right.altitudeBandLabel) ||
        left.inclinationBandLabel.localeCompare(right.inclinationBandLabel),
    );

  const densityByRegion = (["leo", "meo", "geo", "high"] as SustainabilityRegionId[]).map((regionId) => {
    const count = (objectsByRegion.get(regionId) ?? []).length;
    const range = regionMeanAltitudeRangeKm(regionId);
    return {
      regionId,
      label: regionLabel(regionId),
      count,
      objectsPerMillionKm3: objectsPerMillionKm3(count, range.minKm, range.maxKm),
    };
  });

  return {
    label: "CALCULATED",
    definitionNote: DENSITY_DEFINITION,
    limitationNote: DENSITY_LIMITATION,
    sampledDataset: options.sampledDataset ?? false,
    sampledNote:
      options.sampledNote ??
      "Density uses only the loaded objects. If the source catalog is sampled, the numbers describe that sample, not all of Earth orbit.",
    totalObjects: objects.length,
    objectsWithOrbitalData,
    objectsWithoutOrbitalData,
    altitudeShells,
    inclinationBands,
    cells,
    densityByRegion,
  };
}

export function densityForRegion(count: number, regionId: SustainabilityRegionId): number {
  const range = regionMeanAltitudeRangeKm(regionId);
  return objectsPerMillionKm3(count, range.minKm, range.maxKm);
}

export function regionDensityAtMeanAltitude(count: number, regionId: SustainabilityRegionId): number {
  void SUSTAINABILITY_REGION_IDS;
  void regionId;
  void count;
  return 0;
}
