"use client";

import Link from "next/link";
import { Play, Satellite } from "lucide-react";
import { useDesignStore } from "@/store/designStore";
import { useRealWorldStore } from "@/store/realWorldStore";
import type { RealSatelliteRecord, RealWorldComparisonSide } from "@/types/realWorld";
import { cn } from "@/lib/utils/cn";
import {
  DataLabelBadge,
  EmptyNote,
  InlineNotice,
  SectionCard,
  formatNumber,
  formatPercentFraction,
  smallButtonClass,
  smallInputClass,
} from "./ui";

const CLASS_ORDER = ["LEO", "MEO", "GEO", "HEO", "UNKNOWN"] as const;

function classSummary(side: RealWorldComparisonSide): string {
  const parts = CLASS_ORDER.flatMap((orbitClass) => {
    const count = side.orbitClassCounts[orbitClass];
    return count !== undefined && count > 0 ? [`${orbitClass} ${count}`] : [];
  });
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function rangeText(mean: number | null, min: number | null, max: number | null, unit: string, digits = 1): string {
  if (mean === null) return "—";
  return `${formatNumber(mean, digits)} ${unit} (${formatNumber(min, digits)}–${formatNumber(max, digits)})`;
}

function ComparisonRow({
  label,
  left,
  right,
  delta,
}: {
  label: string;
  left: string;
  right: string;
  delta?: string;
}) {
  return (
    <tr className="border-b border-line/50 align-top">
      <th className="w-[22%] py-1.5 pr-2 text-left text-[9px] font-medium text-ink-faint">{label}</th>
      <td className="w-[32%] py-1.5 pr-2 font-mono text-[9px] text-ink">{left}</td>
      <td className="w-[32%] py-1.5 pr-2 font-mono text-[9px] text-ink">{right}</td>
      {delta !== undefined ? <td className="w-[14%] py-1.5 text-right font-mono text-[9px] text-amber-200">{delta}</td> : null}
    </tr>
  );
}

function RealChecklistRow({ record }: { record: RealSatelliteRecord }) {
  const compareIds = useRealWorldStore((state) => state.compareRealIds);
  const toggle = useRealWorldStore((state) => state.toggleCompareRealId);
  const checked = compareIds.includes(record.id);
  return (
    <li>
      <label
        className={cn(
          "flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[10px] transition-colors",
          checked ? "bg-amber-400/[0.08] text-ink" : "text-ink-muted hover:bg-white/[0.03]",
        )}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggle(record.id)}
          className="h-3.5 w-3.5 accent-amber-400"
        />
        <span className="min-w-0 flex-1 truncate">{record.name}</span>
        <span className="shrink-0 font-mono text-[9px] text-ink-faint">{record.orbitClassification}</span>
      </label>
    </li>
  );
}

export function ComparePanel() {
  const catalog = useRealWorldStore((state) => state.catalog);
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);
  const compareIds = useRealWorldStore((state) => state.compareRealIds);
  const setCompareIds = useRealWorldStore((state) => state.setCompareRealIds);
  const targetKind = useRealWorldStore((state) => state.comparisonTargetKind);
  const setTargetKind = useRealWorldStore((state) => state.setComparisonTargetKind);
  const selectedDesignId = useRealWorldStore((state) => state.selectedDesignId);
  const setSelectedDesignId = useRealWorldStore((state) => state.setSelectedDesignId);
  const customConfig = useRealWorldStore((state) => state.customConfig);
  const setCustomConfig = useRealWorldStore((state) => state.setCustomConfig);
  const runComparison = useRealWorldStore((state) => state.runComparison);
  const comparisonResult = useRealWorldStore((state) => state.comparisonResult);
  const comparisonError = useRealWorldStore((state) => state.comparisonError);
  const unixSeconds = useRealWorldStore((state) => state.unixSeconds);
  const setActiveTab = useRealWorldStore((state) => state.setActiveTab);
  const setTwinSelection = useRealWorldStore((state) => state.setTwinSelection);
  const designs = useDesignStore((state) => state.designs);

  const records = catalog?.records ?? [];
  const effectiveDesignId = selectedDesignId ?? designs[0]?.id ?? "";
  const result = comparisonResult;
  const left = result?.sides[0];
  const right = result?.sides[1];

  const handleLoadIntoCompare = (): void => {
    if (selectedId !== null && compareIds.length === 0) {
      setCompareIds([selectedId]);
    } else if (selectedId !== null && !compareIds.includes(selectedId)) {
      setCompareIds([...compareIds, selectedId]);
    }
  };

  return (
    <div className="space-y-3">
      <SectionCard
        title="Real-world group"
        subtitle="Choose one or more real satellites as the left side of the comparison."
        right={
          <div className="flex gap-1">
            <button type="button" onClick={() => setCompareIds(records.map((record) => record.id))} className={smallButtonClass()}>
              All
            </button>
            <button type="button" onClick={() => setCompareIds([])} className={smallButtonClass()}>
              Clear
            </button>
          </div>
        }
      >
        {records.length === 0 ? (
          <EmptyNote>Load the catalog first.</EmptyNote>
        ) : (
          <>
            <div className="mb-1 flex flex-wrap items-center gap-1">
              <button type="button" onClick={handleLoadIntoCompare} disabled={selectedId === null} className={smallButtonClass()}>
                Use selected satellite
              </button>
              <span className="text-[9px] text-ink-faint">{compareIds.length} selected</span>
            </div>
            <ul className="max-h-[160px] space-y-0.5 overflow-y-auto rounded border border-line bg-void/25 p-1">
              {records.map((record) => (
                <RealChecklistRow key={record.id} record={record} />
              ))}
            </ul>
          </>
        )}
      </SectionCard>

      <SectionCard title="Comparison target" subtitle="Compare against a saved CONFLUX design or a custom circular configuration.">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTargetKind("saved-design")}
            className={smallButtonClass(targetKind === "saved-design")}
            aria-pressed={targetKind === "saved-design"}
          >
            Saved CONFLUX design
          </button>
          <button
            type="button"
            onClick={() => setTargetKind("custom")}
            className={smallButtonClass(targetKind === "custom")}
            aria-pressed={targetKind === "custom"}
          >
            Custom experimental configuration
          </button>
        </div>

        {targetKind === "saved-design" ? (
          <div className="mt-2">
            {designs.length === 0 ? (
              <InlineNotice tone="warn">
                No saved designs found in this browser. <Link href="/design" className="underline">Open the Engineering Design Laboratory</Link>{" "}
                to create and save a constellation, or switch to a custom experimental configuration.
              </InlineNotice>
            ) : (
              <>
                <label htmlFor="rw-compare-design" className="mb-1 block text-[10px] text-ink-muted">
                  Saved design <DataLabelBadge label="SIMULATED" className="ml-1" />
                </label>
                <select
                  id="rw-compare-design"
                  value={effectiveDesignId}
                  onChange={(event) => setSelectedDesignId(event.target.value)}
                  className={smallInputClass()}
                >
                  {designs.map((design) => (
                    <option key={design.id} value={design.id}>
                      {design.name} · {design.satellites.length} satellite(s)
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        ) : (
          <div className="mt-2">
            <p className="mb-1.5 text-[10px] text-ink-muted">
              Custom circular configuration <DataLabelBadge label="ASSUMED" className="ml-1" />
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[9px] text-ink-faint">
                Name
                <input
                  value={customConfig.name}
                  onChange={(event) => setCustomConfig({ name: event.target.value })}
                  className={cn(smallInputClass(), "mt-0.5")}
                />
              </label>
              <label className="text-[9px] text-ink-faint">
                Satellites (1–64)
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={customConfig.satelliteCount}
                  onChange={(event) => setCustomConfig({ satelliteCount: Math.max(1, Math.min(64, Math.round(Number(event.target.value) || 1))) })}
                  className={cn(smallInputClass(), "mt-0.5")}
                />
              </label>
              <label className="text-[9px] text-ink-faint">
                Altitude (km)
                <input
                  type="number"
                  min={160}
                  max={100000}
                  value={customConfig.altitudeKm}
                  onChange={(event) => setCustomConfig({ altitudeKm: Math.max(0, Number(event.target.value) || 0) })}
                  className={cn(smallInputClass(), "mt-0.5")}
                />
              </label>
              <label className="text-[9px] text-ink-faint">
                Inclination (°)
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={customConfig.inclinationDeg}
                  onChange={(event) => setCustomConfig({ inclinationDeg: Math.max(0, Math.min(180, Number(event.target.value) || 0)) })}
                  className={cn(smallInputClass(), "mt-0.5")}
                />
              </label>
              <label className="text-[9px] text-ink-faint">
                RAAN (°)
                <input
                  type="number"
                  min={0}
                  max={360}
                  value={customConfig.raanDeg}
                  onChange={(event) => setCustomConfig({ raanDeg: Number(event.target.value) || 0 })}
                  className={cn(smallInputClass(), "mt-0.5")}
                />
              </label>
              <div className="flex items-end text-[9px] leading-tight text-ink-faint">
                One circular plane, evenly spaced satellites.
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={runComparison}
          className="mt-2 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/15 px-3 text-[11px] font-semibold text-accent-strong transition-colors hover:bg-accent/20"
        >
          <Play aria-hidden="true" className="h-3.5 w-3.5" />
          Run comparison at selected time
        </button>
        <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
          Comparison time: {new Date(unixSeconds * 1_000).toISOString().replace("T", " ").slice(0, 19)} UTC.
          Real positions use SGP4; saved designs use CONFLUX circular propagation. Coverage is a calculated single-time
          geometric snapshot, not operational coverage.
        </p>
      </SectionCard>

      {comparisonError !== null ? <InlineNotice tone="danger">{comparisonError}</InlineNotice> : null}

      {result === null || result === undefined || left === undefined || right === undefined ? (
        <EmptyNote>
          Select a real group and a target, then run a comparison. Real orbital data does not reveal communication
          capacity, power, operational availability, mission priorities, actual connectivity or internal failures;
          those properties are never fabricated for real satellites.
        </EmptyNote>
      ) : (
        <>
          <SectionCard
            title="Side-by-side comparison"
            subtitle="Deltas are left side minus right side."
            right={<DataLabelBadge label="CALCULATED" />}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[390px] border-collapse">
                <thead>
                  <tr className="border-b border-line text-left">
                    <th className="w-[22%] py-1 pr-2 text-[9px] font-medium text-ink-faint">Metric</th>
                    <th className="w-[32%] py-1 pr-2 text-[9px] font-medium text-ink">
                      {left.name}
                      <div className="mt-0.5"><DataLabelBadge label="REAL DATA" /></div>
                    </th>
                    <th className="w-[32%] py-1 pr-2 text-[9px] font-medium text-ink">
                      {right.name}
                      <div className="mt-0.5">
                        <DataLabelBadge label={right.kind === "saved-design" ? "SIMULATED" : "ASSUMED"} />
                      </div>
                    </th>
                    <th className="w-[14%] py-1 text-right text-[9px] font-medium text-ink-faint">Δ L−R</th>
                  </tr>
                </thead>
                <tbody>
                  <ComparisonRow
                    label="Satellites"
                    left={String(left.satellites)}
                    right={String(right.satellites)}
                    delta={String(result.deltas.satellites)}
                  />
                  <ComparisonRow
                    label="Altitude (km)"
                    left={rangeText(left.altitudeMeanKm, left.altitudeMinKm, left.altitudeMaxKm, "km", 1)}
                    right={rangeText(right.altitudeMeanKm, right.altitudeMinKm, right.altitudeMaxKm, "km", 1)}
                    delta={result.deltas.altitudeMeanKm === null ? "—" : result.deltas.altitudeMeanKm.toFixed(1)}
                  />
                  <ComparisonRow
                    label="Inclination (°)"
                    left={rangeText(left.inclinationMeanDeg, left.inclinationMinDeg, left.inclinationMaxDeg, "°", 1)}
                    right={rangeText(right.inclinationMeanDeg, right.inclinationMinDeg, right.inclinationMaxDeg, "°", 1)}
                    delta={result.deltas.inclinationMeanDeg === null ? "—" : result.deltas.inclinationMeanDeg.toFixed(1)}
                  />
                  <ComparisonRow
                    label="Period (min)"
                    left={rangeText(left.periodMeanMinutes, left.periodMinMinutes, left.periodMaxMinutes, "min", 1)}
                    right={rangeText(right.periodMeanMinutes, right.periodMinMinutes, right.periodMaxMinutes, "min", 1)}
                    delta={result.deltas.periodMeanMinutes === null ? "—" : result.deltas.periodMeanMinutes.toFixed(1)}
                  />
                  <ComparisonRow
                    label="Orbital planes"
                    left={String(left.orbitalPlaneCount)}
                    right={String(right.orbitalPlaneCount)}
                    delta={String(result.deltas.orbitalPlaneCount)}
                  />
                  <ComparisonRow
                    label="Orbit classes"
                    left={classSummary(left)}
                    right={classSummary(right)}
                  />
                  <ComparisonRow
                    label="Global coverage"
                    left={`${formatPercentFraction(left.coverageFractionGlobal)} geometric`}
                    right={`${formatPercentFraction(right.coverageFractionGlobal)} geometric`}
                    delta={
                      result.deltas.coverageFractionGlobal === null
                        ? "—"
                        : `${(result.deltas.coverageFractionGlobal * 100).toFixed(1)} pp`
                    }
                  />
                  <ComparisonRow
                    label="Density by region"
                    left={`LEO ${left.densityByRegion.leo} · MEO ${left.densityByRegion.meo} · GEO ${left.densityByRegion.geo} · HEO ${left.densityByRegion.heo}`}
                    right={`LEO ${right.densityByRegion.leo} · MEO ${right.densityByRegion.meo} · GEO ${right.densityByRegion.geo} · HEO ${right.densityByRegion.heo}`}
                  />
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
              {left.coverageLabel}. {right.coverageLabel}.
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="rounded border border-line bg-void/25 p-2 text-[9px] leading-relaxed text-ink-faint">
                <div className="mb-1 font-semibold text-ink-muted">Left provenance</div>
                {left.provenanceNote}
              </div>
              <div className="rounded border border-line bg-void/25 p-2 text-[9px] leading-relaxed text-ink-faint">
                <div className="mb-1 font-semibold text-ink-muted">Right provenance</div>
                {right.provenanceNote}
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Interpretation notes and limitations">
            <ul className="list-disc space-y-1 pl-4 text-[10px] leading-relaxed text-ink-muted">
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <div className="mt-2 text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Limitations</div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-[9px] leading-relaxed text-ink-faint">
              {result.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTwinSelection(compareIds);
                  setActiveTab("twin");
                }}
                disabled={compareIds.length === 0}
                className={smallButtonClass()}
              >
                <Satellite aria-hidden="true" className="h-3 w-3" />
                Take this real group to Digital Twin
              </button>
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}
