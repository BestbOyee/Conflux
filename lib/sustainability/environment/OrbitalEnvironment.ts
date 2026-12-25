/**
 * Orbital environment summaries and population analysis.
 * Every count is computed from the selected orbital objects only. Missing or
 * unclassified data is reported explicitly, never silently redistributed.
 */

import type { RealSatelliteCategory, SatelliteCatalog } from "@/types/realWorld";
import type {
  OrbitalEnvironmentSummary,
  OrbitalObject,
  OrbitalRegionId,
  PopulationCounts,
  SustainabilityObjectCategory,
  SustainabilityRegionId,
} from "@/types/sustainability";
import { ORBITAL_REGION_DEFINITIONS, SUSTAINABILITY_REGION_IDS, assignOrbitalRegion } from "./OrbitalRegions";
import { freshnessForObjectAt, objectOrbitalParameters } from "@/lib/sustainability/propagation/ObjectPropagation";

export function regionForObject(object: OrbitalObject): OrbitalRegionId {
  if (object.derived !== null) return assignOrbitalRegion(object.derived);
  return objectOrbitalParameters(object)?.regionId ?? "unclassified";
}

export function catalogIsSampled(catalog: SatelliteCatalog | null): boolean {
  if (catalog === null) return false;
  return catalog.warnings.some((warning) => warning.toLowerCase().includes("sampled dataset"));
}

export function catalogSamplingNote(catalog: SatelliteCatalog | null): string {
  if (catalog === null) return "No catalog loaded.";
  const warning = catalog.warnings.find((entry) => entry.toLowerCase().includes("sampled dataset"));
  return warning ?? "All valid records returned by the source are included in the loaded catalog.";
}

export function summarizeOrbitalEnvironment(
  objects: readonly OrbitalObject[],
  options: { atUnixSeconds?: number; sampledDataset?: boolean; sampledNote?: string } = {},
): OrbitalEnvironmentSummary {
  const regionMap = new Map<OrbitalRegionId, string[]>();
  for (const definition of ORBITAL_REGION_DEFINITIONS) regionMap.set(definition.id, []);
  const categoryMap = new Map<SustainabilityObjectCategory, string[]>();
  const realCategoryMap = new Map<RealSatelliteCategory, number>();
  const freshnessCounts: OrbitalEnvironmentSummary["freshnessCounts"] = {
    current: 0,
    aging: 0,
    stale: 0,
    unavailable: 0,
  };
  let unclassifiedObjects = 0;
  let realCatalogObjects = 0;
  let hypotheticalObjects = 0;

  for (const object of objects) {
    const region = regionForObject(object);
    if (region === "unclassified") unclassifiedObjects += 1;
    regionMap.get(region)?.push(object.id);
    const categoryList = categoryMap.get(object.objectCategory) ?? [];
    categoryList.push(object.id);
    categoryMap.set(object.objectCategory, categoryList);
    if (object.origin === "real-catalog") {
      realCatalogObjects += 1;
      if (object.realRecord !== null) {
        realCategoryMap.set(
          object.realRecord.category,
          (realCategoryMap.get(object.realRecord.category) ?? 0) + 1,
        );
      }
    } else {
      hypotheticalObjects += 1;
    }
    const freshness =
      options.atUnixSeconds !== undefined
        ? freshnessForObjectAt(object, options.atUnixSeconds).status
        : object.freshness.status;
    freshnessCounts[freshness] += 1;
  }

  return {
    label: "CALCULATED",
    totalObjects: objects.length,
    realCatalogObjects,
    hypotheticalObjects,
    unclassifiedObjects,
    regionCounts: ORBITAL_REGION_DEFINITIONS.map((definition) => ({
      regionId: definition.id,
      label: definition.label,
      count: regionMap.get(definition.id)?.length ?? 0,
      objectIds: regionMap.get(definition.id) ?? [],
    })),
    categoryCounts: [...categoryMap.entries()]
      .map(([category, objectIds]) => ({ category, count: objectIds.length, objectIds }))
      .sort((left, right) => right.count - left.count || left.category.localeCompare(right.category)),
    realCategoryCounts: [...realCategoryMap.entries()]
      .map(([category, count]) => ({ category, count }))
      .sort((left, right) => right.count - left.count || left.category.localeCompare(right.category)),
    originCounts: { real: realCatalogObjects, hypothetical: hypotheticalObjects },
    freshnessCounts,
    sampledDataset: options.sampledDataset ?? false,
    sampledNote:
      options.sampledNote ??
      "Density and population numbers use only the loaded objects. They are not a complete census of Earth orbit.",
  };
}

function emptyRegionCounts() {
  return {
    activeSatellites: 0,
    inactiveSatellites: 0,
    rocketBodies: 0,
    debris: 0,
    otherObjects: 0,
  };
}

/**
 * Build sustainability baseline counts from actual selected objects, grouped
 * by exploration region. Objects without a region are reported in the
 * returned `excludedObjectIds`.
 */
export function buildPopulationCountsFromObjects(objects: readonly OrbitalObject[]): {
  counts: PopulationCounts;
  includedObjectCount: number;
  excludedObjectIds: string[];
  regionByObjectId: Record<string, OrbitalRegionId>;
  notes: string[];
} {
  const counts: PopulationCounts = {
    leo: emptyRegionCounts(),
    meo: emptyRegionCounts(),
    geo: emptyRegionCounts(),
    high: emptyRegionCounts(),
  };
  const regionByObjectId: Record<string, OrbitalRegionId> = {};
  const excludedObjectIds: string[] = [];
  const notes: string[] = [];

  for (const object of objects) {
    const region = regionForObject(object);
    regionByObjectId[object.id] = region;
    if (region === "unclassified" || !SUSTAINABILITY_REGION_IDS.includes(region as SustainabilityRegionId)) {
      excludedObjectIds.push(object.id);
      continue;
    }
    const bucket = counts[region as SustainabilityRegionId];
    switch (object.objectCategory) {
      case "active-satellite":
      case "hypothetical-satellite":
        bucket.activeSatellites += 1;
        break;
      case "inactive-satellite":
        bucket.inactiveSatellites += 1;
        break;
      case "rocket-body":
        bucket.rocketBodies += 1;
        break;
      case "cataloged-debris":
      case "hypothetical-fragment":
        bucket.debris += 1;
        break;
      case "other-object":
      default:
        bucket.otherObjects += 1;
        break;
    }
  }
  if (excludedObjectIds.length > 0) {
    notes.push(`${excludedObjectIds.length} object(s) have no usable orbital region and are excluded from the baseline counts.`);
  }
  return {
    counts,
    includedObjectCount: objects.length - excludedObjectIds.length,
    excludedObjectIds,
    regionByObjectId,
    notes,
  };
}

export function totalObjectsInCounts(counts: PopulationCounts): number {
  let total = 0;
  for (const region of SUSTAINABILITY_REGION_IDS) {
    const bucket = counts[region];
    total +=
      bucket.activeSatellites +
      bucket.inactiveSatellites +
      bucket.rocketBodies +
      bucket.debris +
      bucket.otherObjects;
  }
  return total;
}
