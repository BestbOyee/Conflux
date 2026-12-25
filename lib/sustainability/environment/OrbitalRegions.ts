/**
 * Documented orbital region definitions used by the Space Sustainability
 * workspace. Regions are altitude-based exploration bands only. Objects in
 * the same band can have very different inclinations, eccentricities and
 * behavior; a region is not a collision-risk classification.
 */

import type { DerivedOrbitalElements } from "@/types/realWorld";
import type { OrbitalRegionDefinition, OrbitalRegionId, SustainabilityRegionId } from "@/types/sustainability";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";

export const ORBITAL_REGION_DEFINITIONS: readonly OrbitalRegionDefinition[] = [
  {
    id: "leo",
    label: "LEO · low Earth orbit",
    shortLabel: "LEO",
    approximationMinKm: 160,
    approximationMaxKm: 2_000,
    description:
      "Exploration band from the surface to 2,000 km mean altitude (objects with apogee at or below 2,000 km and non-elliptical geometry).",
  },
  {
    id: "meo",
    label: "MEO · medium Earth orbit",
    shortLabel: "MEO",
    approximationMinKm: 2_000,
    approximationMaxKm: 35_586,
    description:
      "Exploration band above LEO and below the geostationary belt (mean altitude 2,000 km to 35,586 km, non-elliptical geometry).",
  },
  {
    id: "geo",
    label: "GEO belt · geosynchronous altitude",
    shortLabel: "GEO",
    approximationMinKm: 35_586,
    approximationMaxKm: 35_986,
    description:
      "Geosynchronous altitude band 35,586–35,986 km mean altitude (35,786 km ± 200 km). Orbital period is near one sidereal day; the band does not by itself imply geostationary behavior.",
  },
  {
    id: "high",
    label: "High / highly elliptical orbit",
    shortLabel: "High / HEO",
    approximationMinKm: 35_986,
    approximationMaxKm: null,
    description:
      "Objects above the GEO belt or with highly elliptical geometry (eccentricity ≥ 0.25 or apogee–perigee spread > 5,000 km).",
  },
  {
    id: "unclassified",
    label: "Unclassified",
    shortLabel: "Unclassified",
    approximationMinKm: null,
    approximationMaxKm: null,
    description: "Objects without usable derived orbital geometry.",
  },
];

const REGION_BY_ID = new Map(ORBITAL_REGION_DEFINITIONS.map((definition) => [definition.id, definition]));

export const SUSTAINABILITY_REGION_IDS: readonly SustainabilityRegionId[] = ["leo", "meo", "geo", "high"];

export const REGION_BOUNDARY_NOTE =
  "Altitude regions are exploration bands, not uniform physical environments. Eccentric and inclined objects can cross several altitude bands during each orbit. Region assignment uses derived apogee/perigee and mean altitude only, never operational status or collision risk.";

export function regionDefinition(regionId: OrbitalRegionId): OrbitalRegionDefinition {
  const definition = REGION_BY_ID.get(regionId);
  if (definition === undefined) throw new RangeError(`Unknown orbital region "${regionId}".`);
  return definition;
}

export function regionLabel(regionId: OrbitalRegionId): string {
  return regionDefinition(regionId).label;
}

export function regionShortLabel(regionId: OrbitalRegionId): string {
  return regionDefinition(regionId).shortLabel;
}

/**
 * Assign an object to an exploration region from derived orbital geometry.
 * Rules are deterministic and documented:
 * 1. Missing/non-finite derived geometry -> unclassified.
 * 2. Eccentricity >= 0.25 or (apogee - perigee) > 5,000 km -> high.
 * 3. Apogee altitude <= 2,000 km -> leo.
 * 4. Mean altitude in [35,586, 35,986] km -> geo.
 * 5. Apogee altitude < 35,586 km -> meo.
 * 6. Otherwise -> high.
 */
export function assignOrbitalRegion(derived: DerivedOrbitalElements | null | undefined): OrbitalRegionId {
  if (derived === null || derived === undefined) return "unclassified";
  const a = derived.semiMajorAxisMeters;
  const apogee = derived.apogeeAltitudeMeters;
  const perigee = derived.perigeeAltitudeMeters;
  if (!Number.isFinite(apogee) || !Number.isFinite(perigee) || !Number.isFinite(a) || a <= 0) {
    return "unclassified";
  }
  const meanAltitudeKm = (a - EARTH_MEAN_RADIUS_METERS) / 1_000;
  const apogeeKm = apogee / 1_000;
  const perigeeKm = perigee / 1_000;
  const spreadKm = apogeeKm - perigeeKm;
  // DerivedOrbitalElements does not carry eccentricity; recover it from a, apogee and perigee.
  const derivedEccentricity = (apogeeKm - perigeeKm) / (2 * (a / 1_000));
  if (derivedEccentricity >= 0.25 || spreadKm > 5_000) return "high";
  if (apogeeKm <= 2_000) return "leo";
  if (meanAltitudeKm >= 35_586 && meanAltitudeKm <= 35_986) return "geo";
  if (apogeeKm < 35_586) return "meo";
  return "high";
}

/** Radii bounds in meters for an orbital region band (used by density shells). */
export function regionMeanAltitudeRangeKm(regionId: SustainabilityRegionId): { minKm: number; maxKm: number } {
  switch (regionId) {
    case "leo":
      return { minKm: 160, maxKm: 2_000 };
    case "meo":
      return { minKm: 2_000, maxKm: 35_586 };
    case "geo":
      return { minKm: 35_586, maxKm: 35_986 };
    case "high":
    default:
      return { minKm: 35_986, maxKm: 500_000 };
  }
}
