"use client";

import { useMemo } from "react";
import { queryCatalogRecords } from "@/lib/real-world/catalog/CatalogSearch";
import { useRealWorldStore } from "@/store/realWorldStore";
import type { RealSatelliteRecord } from "@/types/realWorld";

/**
 * Derived catalog list for UI components. Computed with useMemo from stable
 * store primitives so selectors never return a fresh array on every call.
 */
export function useQueriedRecords(): RealSatelliteRecord[] {
  const catalog = useRealWorldStore((state) => state.catalog);
  const searchQuery = useRealWorldStore((state) => state.searchQuery);
  const categoryFilter = useRealWorldStore((state) => state.categoryFilter);
  const orbitClassFilter = useRealWorldStore((state) => state.orbitClassFilter);
  const sortBy = useRealWorldStore((state) => state.sortBy);
  const sortDirection = useRealWorldStore((state) => state.sortDirection);
  return useMemo(
    () =>
      queryCatalogRecords(catalog, {
        searchQuery,
        category: categoryFilter,
        orbitClass: orbitClassFilter,
        sortBy,
        sortDirection,
      }),
    [catalog, searchQuery, categoryFilter, orbitClassFilter, sortBy, sortDirection],
  );
}
