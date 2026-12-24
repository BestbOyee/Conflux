"use client";

import { useMemo } from "react";
import { Plus, Search, SlidersHorizontal, X } from "lucide-react";
import {
  CATEGORY_OPTIONS,
  ORBIT_CLASS_OPTIONS,
  SORT_OPTION_DEFINITIONS,
  categoryColor,
  categoryOptionsLabel,
  meanAltitudeKm,
  orbitClassLabel,
} from "@/lib/real-world/catalog/CatalogSearch";
import { useQueriedRecords } from "./useQueriedRecords";
import { useRealWorldStore } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import { EmptyNote, FreshnessBadge, formatKm, smallButtonClass, smallInputClass } from "./ui";
import type { RealSatelliteRecord } from "@/types/realWorld";

function CatalogRow({ record }: { record: RealSatelliteRecord }) {
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);
  const compareIds = useRealWorldStore((state) => state.compareRealIds);
  const selectSatellite = useRealWorldStore((state) => state.selectSatellite);
  const toggleCompare = useRealWorldStore((state) => state.toggleCompareRealId);
  const selected = selectedId === record.id;
  const inCompare = compareIds.includes(record.id);
  return (
    <li>
      <div
        className={cn(
          "flex items-start gap-2 rounded-md border px-2 py-1.5 transition-colors",
          selected
            ? "border-accent/50 bg-accent/[0.08]"
            : "border-transparent hover:border-line hover:bg-white/[0.025]",
        )}
      >
        <button
          type="button"
          onClick={() => selectSatellite(record.id)}
          className="min-w-0 flex-1 cursor-pointer text-left"
          aria-pressed={selected}
        >
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: categoryColor(record.category) }}
            />
            <span className="truncate text-[11px] font-medium text-ink">{record.name}</span>
            <span className="ml-auto shrink-0 font-mono text-[9px] text-ink-faint">#{record.noradCatalogId}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-ink-faint">
            <span>{categoryOptionsLabel(record.category)}</span>
            <span style={{ color: categoryColor(record.category) }}>{record.orbitClassification}</span>
            <span>{formatKm(meanAltitudeKm(record) * 1_000)}</span>
            <span>i {record.elements.inclinationDeg.toFixed(1)}°</span>
            <FreshnessBadge status={record.freshness.status} />
          </div>
        </button>
        <button
          type="button"
          onClick={() => toggleCompare(record.id)}
          aria-label={inCompare ? `Remove ${record.name} from comparison` : `Add ${record.name} to comparison`}
          aria-pressed={inCompare}
          title={inCompare ? "Remove from comparison group" : "Add to comparison group"}
          className={cn(
            "mt-0.5 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors",
            inCompare
              ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
              : "border-line text-ink-faint hover:text-ink",
          )}
        >
          {inCompare ? <X aria-hidden="true" className="h-3 w-3" /> : <Plus aria-hidden="true" className="h-3 w-3" />}
        </button>
      </div>
    </li>
  );
}

export function CatalogPanel() {
  const records = useQueriedRecords();
  const catalog = useRealWorldStore((state) => state.catalog);
  const searchQuery = useRealWorldStore((state) => state.searchQuery);
  const categoryFilter = useRealWorldStore((state) => state.categoryFilter);
  const orbitClassFilter = useRealWorldStore((state) => state.orbitClassFilter);
  const sortBy = useRealWorldStore((state) => state.sortBy);
  const sortDirection = useRealWorldStore((state) => state.sortDirection);
  const setSearchQuery = useRealWorldStore((state) => state.setSearchQuery);
  const setCategoryFilter = useRealWorldStore((state) => state.setCategoryFilter);
  const setOrbitClassFilter = useRealWorldStore((state) => state.setOrbitClassFilter);
  const setSort = useRealWorldStore((state) => state.setSort);
  const resetCatalogQuery = useRealWorldStore((state) => state.resetCatalogQuery);
  const compareCount = useRealWorldStore((state) => state.compareRealIds.length);

  const hasFilters = searchQuery.trim().length > 0 || categoryFilter !== "all" || orbitClassFilter !== "all";
  const summary = useMemo(() => {
    if (catalog === null) return "";
    return `${records.length} of ${catalog.records.length} loaded objects shown`;
  }, [catalog, records.length]);

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="rw-catalog-search" className="mb-1 flex items-center gap-1.5 text-[10px] font-medium text-ink-muted">
          <Search aria-hidden="true" className="h-3 w-3" /> Search name or NORAD ID
        </label>
        <input
          id="rw-catalog-search"
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="e.g. ISS, Landsat, 25544"
          className={smallInputClass()}
          autoComplete="off"
        />
      </div>

      <div>
        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium text-ink-muted">
          <SlidersHorizontal aria-hidden="true" className="h-3 w-3" /> Category
        </div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={smallButtonClass(categoryFilter === "all")}
          >
            All
          </button>
          {CATEGORY_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setCategoryFilter(categoryFilter === option.value ? "all" : option.value)}
              className={smallButtonClass(categoryFilter === option.value)}
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: option.color }} />
              {categoryOptionsLabel(option.value)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="rw-orbit-class" className="mb-1 block text-[10px] font-medium text-ink-muted">
            Orbit classification
          </label>
          <select
            id="rw-orbit-class"
            value={orbitClassFilter}
            onChange={(event) =>
              setOrbitClassFilter(event.target.value === "all" ? "all" : (event.target.value as typeof orbitClassFilter))
            }
            className={smallInputClass()}
          >
            <option value="all">All orbits</option>
            {ORBIT_CLASS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {orbitClassLabel(option.value)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rw-sort-by" className="mb-1 block text-[10px] font-medium text-ink-muted">
            Sort by
          </label>
          <div className="flex gap-1">
            <select
              id="rw-sort-by"
              value={sortBy}
              onChange={(event) => setSort(event.target.value as typeof sortBy)}
              className={smallInputClass()}
            >
              {SORT_OPTION_DEFINITIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSort(sortBy)}
              title={sortDirection === "asc" ? "Ascending (click for descending)" : "Descending (click for ascending)"}
              aria-label={`Sort direction: ${sortDirection === "asc" ? "ascending" : "descending"}`}
              className={smallButtonClass()}
            >
              {sortDirection === "asc" ? "↑" : "↓"}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[10px] text-ink-faint">
        <span>
          {summary}
          {compareCount > 0 ? ` · ${compareCount} in comparison group` : ""}
        </span>
        {hasFilters ? (
          <button type="button" onClick={resetCatalogQuery} className={smallButtonClass()}>
            Clear filters
          </button>
        ) : null}
      </div>

      {records.length === 0 ? (
        <EmptyNote>
          {catalog === null || catalog.records.length === 0
            ? "No catalog is loaded yet. Use Refresh data or the Source & About tab to load orbital data."
            : "No catalog objects match the current search and filters. Clear filters or try a broader search."}
        </EmptyNote>
      ) : (
        <ul className="max-h-[330px] space-y-0.5 overflow-y-auto pr-1" aria-label="Real satellite catalog results">
          {records.map((record) => (
            <CatalogRow key={record.id} record={record} />
          ))}
        </ul>
      )}

      <p className="text-[9px] leading-relaxed text-ink-faint">
        <span className="font-semibold text-signal">REAL DATA</span> elements ·{" "}
        <span className="font-semibold text-sky-300">CALCULATED</span> altitude, period, orbit class and positions ·
        source: {catalog?.source.name ?? "—"}. Categories are CONFLUX curated groupings; public orbital data does
        not reveal operational status.
      </p>
    </div>
  );
}
