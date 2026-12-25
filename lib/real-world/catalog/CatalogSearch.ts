/**
 * Catalog search, filtering, sorting and category/orbit labels.
 * Pure functions so the store and analytics can reuse them and tests can call
 * them directly. Search matches satellite name, NORAD id (including partial
 * prefix/substring) and international designator.
 */

import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import type {
  OrbitClassification,
  RealSatelliteCategory,
  RealSatelliteRecord,
  SatelliteCatalog,
} from "@/types/realWorld";

export type CatalogSortKey = "name" | "norad" | "altitude" | "inclination" | "period";
export type SortDirection = "asc" | "desc";

export interface CatalogQuery {
  searchQuery: string;
  category: RealSatelliteCategory | "all";
  orbitClass: OrbitClassification | "all";
  sortBy: CatalogSortKey;
  sortDirection: SortDirection;
}

export const DEFAULT_CATALOG_QUERY: CatalogQuery = {
  searchQuery: "",
  category: "all",
  orbitClass: "all",
  sortBy: "name",
  sortDirection: "asc",
};

export const SORT_OPTION_DEFINITIONS: ReadonlyArray<{ value: CatalogSortKey; label: string }> = [
  { value: "name", label: "Name" },
  { value: "norad", label: "NORAD ID" },
  { value: "altitude", label: "Altitude" },
  { value: "inclination", label: "Inclination" },
  { value: "period", label: "Orbital period" },
];

export const CATEGORY_OPTIONS: ReadonlyArray<{ value: RealSatelliteCategory; label: string; color: string }> = [
  { value: "communication", label: "Communication", color: "#7aa7ff" },
  { value: "navigation", label: "Navigation", color: "#ffd166" },
  { value: "earth-observation", label: "Earth observation", color: "#5fe0c0" },
  { value: "weather", label: "Weather", color: "#ffb069" },
  { value: "scientific-research", label: "Scientific research", color: "#e58bff" },
  { value: "space-station", label: "Space station", color: "#f472b6" },
  { value: "cataloged-debris", label: "Cataloged debris", color: "#fb7185" },
  { value: "rocket-body", label: "Rocket body", color: "#f97316" },
  { value: "inactive-satellite", label: "Inactive satellite", color: "#94a3b8" },
  { value: "other-object", label: "Other orbital object", color: "#cbd5e1" },
];

export const ORBIT_CLASS_OPTIONS: ReadonlyArray<{ value: OrbitClassification; label: string; color: string }> = [
  { value: "LEO", label: "LEO", color: "#4ade80" },
  { value: "MEO", label: "MEO", color: "#facc15" },
  { value: "GEO", label: "GEO", color: "#f472b6" },
  { value: "HEO", label: "HEO", color: "#c084fc" },
  { value: "UNKNOWN", label: "Unclassified", color: "#94a3b8" },
];

export function categoryColor(category: RealSatelliteCategory): string {
  return CATEGORY_OPTIONS.find((option) => option.value === category)?.color ?? "#94a3b8";
}

export function categoryOptionsLabel(category: RealSatelliteCategory): string {
  return CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? category;
}

export function orbitClassColor(orbitClass: OrbitClassification): string {
  return ORBIT_CLASS_OPTIONS.find((option) => option.value === orbitClass)?.color ?? "#94a3b8";
}

export function orbitClassLabel(orbitClass: OrbitClassification): string {
  switch (orbitClass) {
    case "LEO":
      return "LEO · low Earth orbit";
    case "MEO":
      return "MEO · medium Earth orbit";
    case "GEO":
      return "GEO · geosynchronous";
    case "HEO":
      return "HEO · high/elliptical orbit";
    default:
      return "Unclassified";
  }
}

export function meanAltitudeKm(record: RealSatelliteRecord): number {
  return (record.derived.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS) / 1_000;
}

export function matchesCatalogQuery(record: RealSatelliteRecord, query: CatalogQuery): boolean {
  if (query.category !== "all" && record.category !== query.category) return false;
  if (query.orbitClass !== "all" && record.orbitClassification !== query.orbitClass) return false;
  const search = query.searchQuery.trim().toLowerCase();
  if (search.length === 0) return true;
  const nameMatch = record.name.toLowerCase().includes(search);
  const noradMatch = String(record.noradCatalogId).includes(search.replace(/^#/, ""));
  const designatorMatch = (record.internationalDesignator ?? "").toLowerCase().includes(search);
  return nameMatch || noradMatch || designatorMatch;
}

export function sortCatalogRecords(
  records: readonly RealSatelliteRecord[],
  sortBy: CatalogSortKey,
  direction: SortDirection,
): RealSatelliteRecord[] {
  const factor = direction === "asc" ? 1 : -1;
  const valueFor = (record: RealSatelliteRecord): number | string => {
    switch (sortBy) {
      case "norad":
        return record.noradCatalogId;
      case "altitude":
        return meanAltitudeKm(record);
      case "inclination":
        return record.elements.inclinationDeg;
      case "period":
        return record.derived.orbitalPeriodSeconds;
      case "name":
      default:
        return record.name.toLowerCase();
    }
  };
  return [...records].sort((left, right) => {
    const a = valueFor(left);
    const b = valueFor(right);
    if (typeof a === "number" && typeof b === "number") {
      return (a - b) * factor || left.noradCatalogId - right.noradCatalogId;
    }
    return String(a).localeCompare(String(b)) * factor || left.noradCatalogId - right.noradCatalogId;
  });
}

export function queryCatalogRecords(
  catalog: SatelliteCatalog | null,
  query: CatalogQuery,
): RealSatelliteRecord[] {
  if (catalog === null) return [];
  const filtered = catalog.records.filter((record) => matchesCatalogQuery(record, query));
  return sortCatalogRecords(filtered, query.sortBy, query.sortDirection);
}

export function recordById(catalog: SatelliteCatalog | null, id: string | null): RealSatelliteRecord | null {
  if (catalog === null || id === null) return null;
  return catalog.records.find((record) => record.id === id) ?? null;
}
