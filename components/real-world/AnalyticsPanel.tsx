"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import {
  ALTITUDE_BIN_SPECS,
  INCLINATION_BIN_SPECS,
  computeOrbitalAnalytics,
  satelliteIdsInAltitudeBin,
  satelliteIdsInCell,
  satelliteIdsInInclinationBin,
} from "@/lib/real-world/analytics/CatalogAnalytics";
import {
  CATEGORY_OPTIONS,
  ORBIT_CLASS_OPTIONS,
  categoryColor,
  categoryOptionsLabel,
  meanAltitudeKm,
} from "@/lib/real-world/catalog/CatalogSearch";
import { useRealWorldStore } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import {
  DataLabelBadge,
  EmptyNote,
  FreshnessBadge,
  SectionCard,
  formatKm,
  formatUtcShort,
  smallButtonClass,
  smallInputClass,
} from "./ui";

const PAGE_SIZE = 10;

export function AnalyticsPanel() {
  const catalog = useRealWorldStore((state) => state.catalog);
  const highlightedIds = useRealWorldStore((state) => state.analyticsHighlightedIds);
  const setHighlightedIds = useRealWorldStore((state) => state.setAnalyticsHighlightedIds);
  const selectSatellite = useRealWorldStore((state) => state.selectSatellite);
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);
  const [tableQuery, setTableQuery] = useState("");
  const [page, setPage] = useState(0);

  const records = useMemo(() => catalog?.records ?? [], [catalog]);
  const analytics = useMemo(() => computeOrbitalAnalytics(catalog), [catalog]);
  const maxAlt = Math.max(1, ...analytics.altitudeBins.map((bin) => bin.count));
  const maxIncl = Math.max(1, ...analytics.inclinationBins.map((bin) => bin.count));
  const maxCategory = Math.max(1, ...analytics.categoryCounts.map((item) => item.count));
  const maxClass = Math.max(1, ...analytics.orbitClassCounts.map((item) => item.count));
  const maxCell = Math.max(1, ...analytics.populationCells.map((cell) => cell.count));

  const highlightedRecords = useMemo(
    () => records.filter((record) => highlightedIds.includes(record.id)),
    [records, highlightedIds],
  );

  const filteredTable = useMemo(() => {
    const query = tableQuery.trim().toLowerCase();
    if (query.length === 0) return records;
    return records.filter(
      (record) =>
        record.name.toLowerCase().includes(query) ||
        String(record.noradCatalogId).includes(query) ||
        categoryOptionsLabel(record.category).toLowerCase().includes(query) ||
        record.orbitClassification.toLowerCase().includes(query),
    );
  }, [records, tableQuery]);
  const pageCount = Math.max(1, Math.ceil(filteredTable.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRecords = filteredTable.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const selectGroup = (ids: string[]): void => {
    setHighlightedIds(highlightedIds.length === ids.length && ids.every((id) => highlightedIds.includes(id)) ? [] : ids);
  };

  if (catalog === null || records.length === 0) {
    return <EmptyNote>Load a real-world catalog to explore orbital distributions. Charts use only the records currently loaded.</EmptyNote>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] leading-relaxed text-ink-muted">
          <DataLabelBadge label="CALCULATED" /> statistics from the {analytics.totalRecords} loaded catalog records.
          These are catalog-sample statistics, not an estimate of the full orbital population.
        </p>
      </div>

      <SectionCard
        title="Orbital altitude distribution"
        subtitle="Mean semi-major-axis altitude above spherical Earth (km). Click a bar to highlight its satellites in 3D."
      >
        <div className="flex h-36 items-end gap-1.5">
          {analytics.altitudeBins.map((bin, index) => (
            <button
              key={bin.label}
              type="button"
              onClick={() => selectGroup(satelliteIdsInAltitudeBin(records, index))}
              title={`${bin.label}: ${bin.count} object(s). Click to highlight.`}
              aria-label={`${bin.label}: ${bin.count} satellites`}
              className="group flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-1"
            >
              <span className="text-[9px] font-mono text-ink-muted">{bin.count}</span>
              <span
                className={cn(
                  "w-full rounded-t border border-transparent transition-colors group-hover:border-sky-300/60",
                  bin.count === 0 ? "bg-line/60" : "bg-sky-400/65",
                )}
                style={{ height: `${Math.max(4, (bin.count / maxAlt) * 100)}%` }}
              />
            </button>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-9 gap-1">
          {analytics.altitudeBins.map((bin) => (
            <span key={bin.label} className="break-words text-center text-[7px] leading-tight text-ink-faint">
              {bin.label}
            </span>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="Inclination distribution"
        subtitle="Sourced inclination in 15° bins. Click a bar to highlight those satellites in 3D."
      >
        <div className="flex h-32 items-end gap-1">
          {analytics.inclinationBins.map((bin, index) => (
            <button
              key={bin.label}
              type="button"
              onClick={() => selectGroup(satelliteIdsInInclinationBin(records, index))}
              title={`${bin.label}: ${bin.count} object(s). Click to highlight.`}
              aria-label={`${bin.label}: ${bin.count} satellites`}
              className="group flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-1"
            >
              <span className="text-[9px] font-mono text-ink-muted">{bin.count}</span>
              <span
                className={cn(
                  "w-full rounded-t transition-colors group-hover:brightness-125",
                  bin.count === 0 ? "bg-line/60" : "bg-emerald-400/65",
                )}
                style={{ height: `${Math.max(4, (bin.count / maxIncl) * 100)}%` }}
              />
            </button>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-12 gap-1">
          {analytics.inclinationBins.map((bin) => (
            <span key={bin.label} className="text-center text-[7px] leading-tight text-ink-faint">
              {bin.label.replace("°", "")}
            </span>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="Orbital population density"
        subtitle="Counts by mean altitude bin (rows) and inclination bin (columns). Click a cell to highlight."
      >
        <div className="overflow-x-auto">
          <div className="min-w-[330px]">
            <div className="mb-1 grid grid-cols-12 gap-0.5 pl-20">
              {INCLINATION_BIN_SPECS.map((bin) => (
                <span key={bin.label} className="text-center text-[7px] text-ink-faint">
                  {bin.label.split("–")[0]}
                </span>
              ))}
            </div>
            {ALTITUDE_BIN_SPECS.map((altBin, altIndex) => (
              <div key={altBin.label} className="mb-0.5 flex items-center gap-1">
                <span className="w-[76px] shrink-0 text-right text-[8px] leading-tight text-ink-faint">{altBin.label}</span>
                <div className="grid flex-1 grid-cols-12 gap-0.5">
                  {INCLINATION_BIN_SPECS.map((inclBin, inclIndex) => {
                    const cell = analytics.populationCells.find(
                      (item) => item.altitudeBinIndex === altIndex && item.inclinationBinIndex === inclIndex,
                    );
                    const count = cell?.count ?? 0;
                    const active =
                      count > 0 &&
                      highlightedIds.length > 0 &&
                      satelliteIdsInCell(records, altIndex, inclIndex).every((id) => highlightedIds.includes(id));
                    return (
                      <button
                        key={`${altIndex}-${inclIndex}`}
                        type="button"
                        disabled={count === 0}
                        onClick={() => selectGroup(satelliteIdsInCell(records, altIndex, inclIndex))}
                        title={count > 0 ? `${altBin.label}, ${inclBin.label}: ${count} object(s). Click to highlight.` : "No loaded objects in this cell"}
                        aria-label={`${altBin.label}, ${inclBin.label}: ${count} satellites`}
                        className={cn(
                          "flex h-5 items-center justify-center rounded-[2px] font-mono text-[8px] transition-colors",
                          count === 0
                            ? "cursor-default bg-white/[0.025] text-transparent"
                            : "cursor-pointer text-ink hover:brightness-125",
                          active && "ring-1 ring-amber-300",
                        )}
                        style={
                          count > 0
                            ? { backgroundColor: `rgba(56, 189, 248, ${0.16 + (count / maxCell) * 0.65})` }
                            : undefined
                        }
                      >
                        {count > 0 ? count : "·"}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-3 sm:grid-cols-2">
        <SectionCard title="Satellite categories" subtitle="Click to highlight category members in 3D.">
          <ul className="space-y-1.5">
            {CATEGORY_OPTIONS.map((option) => {
              const entry = analytics.categoryCounts.find((item) => item.category === option.value);
              const count = entry?.count ?? 0;
              return (
                <li key={option.value}>
                  <button
                    type="button"
                    disabled={count === 0}
                    onClick={() => selectGroup(entry?.satelliteIds ?? [])}
                    className="flex w-full cursor-pointer items-center gap-2 text-left disabled:cursor-default disabled:opacity-50"
                  >
                    <span className="w-[92px] shrink-0 truncate text-[9px] text-ink-muted">{option.label}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.04]">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${(count / maxCategory) * 100}%`, backgroundColor: option.color }}
                      />
                    </span>
                    <span className="w-5 shrink-0 text-right font-mono text-[9px] text-ink">{count}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </SectionCard>
        <SectionCard title="Orbit classification" subtitle="Calculated from period and eccentricity.">
          <ul className="space-y-1.5">
            {ORBIT_CLASS_OPTIONS.map((option) => {
              const entry = analytics.orbitClassCounts.find((item) => item.orbitClass === option.value);
              const count = entry?.count ?? 0;
              return (
                <li key={option.value}>
                  <button
                    type="button"
                    disabled={count === 0}
                    onClick={() => selectGroup(entry?.satelliteIds ?? [])}
                    className="flex w-full cursor-pointer items-center gap-2 text-left disabled:cursor-default disabled:opacity-50"
                  >
                    <span className="w-[62px] shrink-0 text-[9px] text-ink-muted">{option.label}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.04]">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${(count / maxClass) * 100}%`, backgroundColor: option.color }}
                      />
                    </span>
                    <span className="w-5 shrink-0 text-right font-mono text-[9px] text-ink">{count}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      </div>

      {highlightedIds.length > 0 ? (
        <SectionCard
          title={`Highlighted group: ${highlightedIds.length} satellite(s)`}
          subtitle="Highlighted in the 3D scene. Click a name to select a single satellite, or clear the group."
          right={
            <button type="button" onClick={() => setHighlightedIds([])} className={smallButtonClass()}>
              Clear group
            </button>
          }
        >
          <div className="flex flex-wrap gap-1">
            {highlightedRecords.map((record) => (
              <button
                key={record.id}
                type="button"
                onClick={() => selectSatellite(record.id)}
                className={cn(smallButtonClass(selectedId === record.id), "max-w-full truncate")}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: categoryColor(record.category) }} />
                {record.name}
              </button>
            ))}
          </div>
        </SectionCard>
      ) : null}

      <SectionCard
        title="Catalog data table"
        subtitle="Searchable, paginated table of loaded records. Click a row to inspect it in the 3D scene."
      >
        <label htmlFor="rw-table-search" className="mb-1 flex items-center gap-1.5 text-[10px] text-ink-muted">
          <Search aria-hidden="true" className="h-3 w-3" />
          Search table
        </label>
        <input
          id="rw-table-search"
          type="search"
          value={tableQuery}
          onChange={(event) => {
            setTableQuery(event.target.value);
            setPage(0);
          }}
          placeholder="Name, NORAD, category or orbit class"
          className={smallInputClass()}
        />
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[390px] border-collapse text-left text-[9px]">
            <thead>
              <tr className="border-b border-line text-ink-faint">
                <th className="py-1 pr-2 font-medium">Name</th>
                <th className="py-1 pr-2 font-medium">NORAD</th>
                <th className="py-1 pr-2 font-medium">Category</th>
                <th className="py-1 pr-2 font-medium">Alt</th>
                <th className="py-1 pr-2 font-medium">Incl.</th>
                <th className="py-1 pr-2 font-medium">Period</th>
                <th className="py-1 pr-2 font-medium">Epoch</th>
                <th className="py-1 font-medium">Freshness</th>
              </tr>
            </thead>
            <tbody>
              {pageRecords.map((record) => (
                <tr
                  key={record.id}
                  onClick={() => selectSatellite(record.id)}
                  className={cn(
                    "cursor-pointer border-b border-line/50 hover:bg-white/[0.03]",
                    selectedId === record.id && "bg-accent/[0.07]",
                  )}
                >
                  <td className="max-w-[110px] truncate py-1 pr-2 text-ink" title={record.name}>{record.name}</td>
                  <td className="py-1 pr-2 font-mono text-ink-muted">{record.noradCatalogId}</td>
                  <td className="py-1 pr-2 text-ink-muted">{categoryOptionsLabel(record.category)}</td>
                  <td className="py-1 pr-2 font-mono text-ink-muted">{formatKm(meanAltitudeKm(record) * 1_000)}</td>
                  <td className="py-1 pr-2 font-mono text-ink-muted">{record.elements.inclinationDeg.toFixed(1)}°</td>
                  <td className="py-1 pr-2 font-mono text-ink-muted">{(record.derived.orbitalPeriodSeconds / 60).toFixed(1)} m</td>
                  <td className="py-1 pr-2 font-mono text-ink-muted">{formatUtcShort(record.elements.epochUnixSeconds)}</td>
                  <td className="py-1">
                    <FreshnessBadge status={record.freshness.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pageRecords.length === 0 ? (
          <p className="mt-2 text-[10px] text-ink-faint">No records match the table search.</p>
        ) : null}
        <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-ink-faint">
          <span>
            Page {safePage + 1} of {pageCount} · {filteredTable.length} record(s)
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              disabled={safePage <= 0}
              className={smallButtonClass()}
              aria-label="Previous page"
            >
              <ChevronLeft aria-hidden="true" className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
              disabled={safePage >= pageCount - 1}
              className={smallButtonClass()}
              aria-label="Next page"
            >
              <ChevronRight aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
