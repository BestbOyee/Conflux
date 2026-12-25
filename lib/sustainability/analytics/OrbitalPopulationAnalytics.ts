/**
 * Orbital population analytics wrapper combining environment summary and
 * density analysis. Shared between the sustainability workspace and analytics
 * integration so both use the same computed metrics.
 */

import type {
  OrbitalDensityAnalysis,
  OrbitalEnvironmentSummary,
  OrbitalObject,
} from "@/types/sustainability";
import {
  catalogIsSampled,
  catalogSamplingNote,
  summarizeOrbitalEnvironment,
} from "@/lib/sustainability/environment/OrbitalEnvironment";
import { computeOrbitalDensity } from "@/lib/sustainability/environment/OrbitalDensity";
import type { SatelliteCatalog } from "@/types/realWorld";

export interface OrbitalPopulationAnalytics {
  environment: OrbitalEnvironmentSummary;
  density: OrbitalDensityAnalysis;
  notes: string[];
}

export function buildOrbitalPopulationAnalytics(
  objects: readonly OrbitalObject[],
  options: {
    catalog?: SatelliteCatalog | null;
    atUnixSeconds?: number;
    sampledDataset?: boolean;
    sampledNote?: string;
  } = {},
): OrbitalPopulationAnalytics {
  const sampledDataset = options.sampledDataset ?? catalogIsSampled(options.catalog ?? null);
  const sampledNote =
    options.sampledNote ??
    (options.catalog !== undefined
      ? catalogSamplingNote(options.catalog ?? null)
      : "Population metrics use only the loaded objects.");
  const environment = summarizeOrbitalEnvironment(objects, {
    atUnixSeconds: options.atUnixSeconds,
    sampledDataset,
    sampledNote,
  });
  const density = computeOrbitalDensity(objects, {
    sampledDataset,
    sampledNote,
  });
  const notes: string[] = [];
  if (objects.length === 0) notes.push("No orbital objects are loaded. Population metrics are empty.");
  if (sampledDataset) notes.push("The loaded catalog is a sampled dataset; population numbers describe only that sample.");
  if (environment.unclassifiedObjects > 0) {
    notes.push(`${environment.unclassifiedObjects} object(s) have no usable orbital region and are not included in region/density statistics.`);
  }
  return { environment, density, notes };
}
