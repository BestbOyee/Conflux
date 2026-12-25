"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Clock, Download, Play, Square, X } from "lucide-react";
import type { ConjunctionRecord } from "@/types/sustainability";
import { useSustainabilityStore } from "@/store/sustainabilityStore";
import { cn } from "@/lib/utils/cn";
import { filterOrbitalObjects } from "@/lib/sustainability/catalog/OrbitalObjectRegistry";
import { categoryLabel } from "@/lib/sustainability/catalog/ObjectClassification";
import {
  formatSeparationDistance,
  summarizeConjunctionScreening,
} from "@/lib/sustainability/analytics/ConjunctionAnalytics";
import { vec3Cross, vec3Dot, vec3Magnitude, vec3Scale, vec3Subtract } from "@/lib/sustainability/conjunction/RelativeMotion";
import { Collapsible } from "@/components/ui/Collapsible";
import {
  BadgeChip,
  ConceptLinkButton,
  EmptyNote,
  FreshnessBadge,
  InlineNotice,
  LabelMuted,
  NumberField,
  SectionCard,
  TechnicalExplanationLevels,
  formatDuration,
  formatKm,
  formatNumber,
  formatUtc,
  formatUtcShort,
  smallButtonClass,
  smallInputClass,
} from "./ui";

const COMPONENT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: "60", label: "60 s" },
  { value: "30", label: "30 s" },
  { value: "120", label: "120 s" },
  { value: "300", label: "300 s" },
  { value: "900", label: "900 s" },
];

const TOOLTIP_STYLE = {
  backgroundColor: "#0b1220",
  border: "1px solid rgba(148,163,184,0.3)",
  borderRadius: 6,
  fontSize: 10,
  color: "#e2e8f0",
};

function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function SelectedObjectsList() {
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const filter = useSustainabilityStore((state) => state.filter);
  const screeningSelectedIds = useSustainabilityStore((state) => state.screeningSelectedIds);
  const toggleScreeningObject = useSustainabilityStore((state) => state.toggleScreeningObject);
  const selectVisibleForScreening = useSustainabilityStore((state) => state.selectVisibleForScreening);
  const clearScreeningSelection = useSustainabilityStore((state) => state.clearScreeningSelection);
  const selectObject = useSustainabilityStore((state) => state.selectObject);
  const [listLimit, setListLimit] = useState(50);

  const allObjects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const listed = useMemo(() => filterOrbitalObjects(allObjects, filter), [allObjects, filter]);
  const selectedSet = useMemo(() => new Set(screeningSelectedIds), [screeningSelectedIds]);
  const selectedObjects = allObjects.filter((object) => selectedSet.has(object.id));
  const shown = listed.slice(0, listLimit);

  return (
    <SectionCard
      title="1 · Select objects to screen"
      subtitle={`Check objects in the list (follows Orbital Environment filters: ${listed.length} of ${allObjects.length} loaded objects shown in list). Select at least two.`}
      right={<BadgeChip tone={screeningSelectedIds.length >= 2 ? "calc" : "neutral"}>{screeningSelectedIds.length} selected</BadgeChip>}
    >
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => selectVisibleForScreening(40)} className={smallButtonClass()} disabled={listed.length < 2}>
          Select visible (up to 40)
        </button>
        <button type="button" onClick={() => clearScreeningSelection()} className={smallButtonClass()} disabled={screeningSelectedIds.length === 0}>
          Clear selection
        </button>
        <LabelMuted className="self-center">
          A list object can also be included from the checkbox in the Orbital Environment catalog list.
        </LabelMuted>
      </div>
      {selectedObjects.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {selectedObjects.map((object) => (
            <button
              key={object.id}
              type="button"
              onClick={() => toggleScreeningObject(object.id)}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-cyan-400/35 bg-cyan-400/[0.06] px-1.5 py-0.5 text-[9px] text-cyan-100 hover:border-cyan-300/60"
              title="Remove from screening selection"
            >
              {object.name}
              <X aria-hidden="true" className="h-2.5 w-2.5" />
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-2 max-h-[210px] space-y-1 overflow-y-auto pr-0.5">
        {listed.length === 0 ? (
          <EmptyNote>
            {allObjects.length === 0
              ? "No objects loaded. Load a catalog or hypothetical population in the Orbital Environment tab."
              : "No objects match the current Orbital Environment filters. Reset filters to see more objects."}
          </EmptyNote>
        ) : (
          shown.map((object) => (
            <div key={object.id} className="flex items-center gap-2 rounded border border-line/60 bg-void/20 px-2 py-1">
              <input
                type="checkbox"
                checked={selectedSet.has(object.id)}
                onChange={() => toggleScreeningObject(object.id)}
                aria-label={`Select ${object.name} for conjunction screening`}
                className="h-3 w-3 shrink-0 accent-cyan-400"
              />
              <button
                type="button"
                onClick={() => selectObject(object.id)}
                className="min-w-0 flex-1 cursor-pointer truncate text-left text-[10px] text-ink hover:text-sky-200"
                title="Highlight in 3D and open inspector data"
              >
                {object.name}
              </button>
              {object.origin === "hypothetical" ? <BadgeChip tone="sim">SIM</BadgeChip> : null}
              <span className="hidden shrink-0 text-[8px] text-ink-faint sm:inline">{categoryLabel(object.objectCategory)}</span>
            </div>
          ))
        )}
      </div>
      {listed.length > shown.length ? (
        <div className="mt-1 flex items-center justify-between gap-2">
          <LabelMuted>
            Showing {shown.length} of {listed.length} matching objects.
          </LabelMuted>
          <button type="button" onClick={() => setListLimit((current) => current + 50)} className={smallButtonClass()}>
            Show more
          </button>
        </div>
      ) : null}
    </SectionCard>
  );
}

function ScreeningForm() {
  const screeningSelectedIds = useSustainabilityStore((state) => state.screeningSelectedIds);
  const screeningIntervalHours = useSustainabilityStore((state) => state.screeningIntervalHours);
  const screeningThresholdKm = useSustainabilityStore((state) => state.screeningThresholdKm);
  const screeningSampleStepSeconds = useSustainabilityStore((state) => state.screeningSampleStepSeconds);
  const screeningMaxPairs = useSustainabilityStore((state) => state.screeningMaxPairs);
  const screeningStatus = useSustainabilityStore((state) => state.screeningStatus);
  const screeningProgress = useSustainabilityStore((state) => state.screeningProgress);
  const screeningError = useSustainabilityStore((state) => state.screeningError);
  const screeningSelectionWarning = useSustainabilityStore((state) => state.screeningSelectionWarning);
  const unixSeconds = useSustainabilityStore((state) => state.unixSeconds);
  const setScreeningIntervalHours = useSustainabilityStore((state) => state.setScreeningIntervalHours);
  const setScreeningThresholdKm = useSustainabilityStore((state) => state.setScreeningThresholdKm);
  const setScreeningSampleStepSeconds = useSustainabilityStore((state) => state.setScreeningSampleStepSeconds);
  const setScreeningMaxPairs = useSustainabilityStore((state) => state.setScreeningMaxPairs);
  const runConjunctionScreening = useSustainabilityStore((state) => state.runConjunctionScreening);
  const cancelConjunctionScreening = useSustainabilityStore((state) => state.cancelConjunctionScreening);
  const running = screeningStatus === "running";
  const progressPercent =
    screeningProgress !== null && screeningProgress.candidatePairs > 0
      ? Math.min(100, (screeningProgress.pairsProcessed / screeningProgress.candidatePairs) * 100)
      : 0;
  return (
    <SectionCard
      title="2 · Configure & run geometric screening"
      subtitle="Both objects are propagated independently to each sample time using SGP4 (real catalog) or the documented two-body Kepler model (hypothetical/fragments)."
      right={<BadgeChip tone="calc">CALCULATED</BadgeChip>}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <NumberField
          label="Screening interval"
          value={screeningIntervalHours}
          onCommit={setScreeningIntervalHours}
          min={0.01}
          max={168}
          step={1}
          unit="h"
          hint="Start = current workspace time. Maximum 7 days (168 h) per run."
        />
        <NumberField
          label="Distance threshold"
          value={screeningThresholdKm}
          onCommit={setScreeningThresholdKm}
          min={0.001}
          max={50000}
          step={1}
          unit="km"
          hint="A search bound, not a safety standard. Miss distance is reported in km/m."
        />
        <label className="block min-w-0">
          <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">Sample step</span>
          <select
            value={String(screeningSampleStepSeconds)}
            onChange={(event) => setScreeningSampleStepSeconds(Number(event.target.value))}
            className={smallInputClass()}
          >
            {COMPONENT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="mt-0.5 block text-[8px] leading-snug text-ink-faint">
            Coarse samples feed local-minima detection; each minimum is refined numerically.
          </span>
        </label>
        <NumberField
          label="Maximum candidate pairs"
          value={screeningMaxPairs}
          onCommit={setScreeningMaxPairs}
          min={1}
          max={2000}
          step={50}
          hint="After broad-phase filtering. Results are flagged incomplete when truncated."
        />
      </div>
      <div className="mt-1.5 grid gap-0.5 text-[9px] text-ink-faint sm:grid-cols-2">
        <span>
          Start: <span className="font-mono text-ink-muted">{formatUtc(unixSeconds)}</span>
        </span>
        <span>
          End: <span className="font-mono text-ink-muted">{formatUtc(unixSeconds + screeningIntervalHours * 3_600)}</span>
        </span>
      </div>
      {screeningSelectionWarning !== null ? (
        <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{screeningSelectionWarning}</p>
      ) : null}
      {screeningError !== null ? (
        <p className="mt-1.5 rounded border border-danger/40 bg-danger/[0.06] px-2 py-1 text-[9px] leading-relaxed text-danger">{screeningError}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={running || screeningSelectedIds.length < 2}
          onClick={() => void runConjunctionScreening()}
          className={smallButtonClass(true)}
        >
          <Play aria-hidden="true" className="h-3 w-3" />
          {running ? "Screening…" : "Run conjunction screening"}
        </button>
        {running ? (
          <button type="button" onClick={() => cancelConjunctionScreening()} className={smallButtonClass()}>
            <Square aria-hidden="true" className="h-3 w-3" />
            Cancel
          </button>
        ) : null}
        <LabelMuted className="self-center">
          Geometric conjunction screening only · no covariance, no collision probability, not an operational assessment.
        </LabelMuted>
      </div>
      {running || screeningProgress !== null ? (
        <div className="mt-2 rounded border border-line bg-void/25 p-2">
          {screeningProgress !== null ? (
            <>
              <div className="flex items-center justify-between gap-2 text-[9px] text-ink-muted">
                <span>
                  Phase: <span className="font-mono text-ink">{screeningProgress.phase}</span>
                  {screeningProgress.currentPair !== null ? ` · ${screeningProgress.currentPair}` : ""}
                </span>
                <span className="font-mono">
                  {screeningProgress.pairsProcessed} / {screeningProgress.candidatePairs} candidate pairs
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-void/60" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPercent)} aria-label="Conjunction screening progress">
                <div className="h-full rounded bg-accent transition-[width] duration-150" style={{ width: `${progressPercent}%` }} />
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[8px] text-ink-faint">
                <span>Objects: {screeningProgress.objectsTotal}</span>
                <span>Conjunctions found: {screeningProgress.conjunctionsFound}</span>
                <span>Basic samples evaluated: {screeningProgress.basicSamplesEvaluated}</span>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      <p className="mt-1.5 text-[8px] leading-relaxed text-ink-faint">
        Broad-phase filter: object radial intervals [perigee radius, apogee radius] are compared; a pair is skipped only if
        intervals plus threshold plus a 100 km guard margin do not overlap. Pairs without usable radial bounds are kept.
        Computation yields to the event loop between batches and can be cancelled; results remain incomplete if cancelled.
      </p>
    </SectionCard>
  );
}

function RelativeEncounterSvg({ record }: { record: ConjunctionRecord }) {
  const geometry = useMemo(() => {
    const relPos = record.relativePositionEciMeters;
    const relVel = record.relativeVelocityVectorMetersPerSecond;
    const sep = Math.max(1e-9, vec3Magnitude(relPos));
    const e1 = vec3Scale(relPos, 1 / sep);
    let perp = vec3Subtract(relVel, vec3Scale(e1, vec3Dot(relVel, e1)));
    if (vec3Magnitude(perp) < 1e-9) {
      const fallback = Math.abs(e1.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
      perp = vec3Cross(e1, fallback);
    }
    const e2 = vec3Scale(perp, 1 / Math.max(1e-9, vec3Magnitude(perp)));
    const project = (v: { x: number; y: number; z: number }): { x: number; y: number } => ({
      x: vec3Dot(v, e1),
      y: vec3Dot(v, e2),
    });
    return {
      sep,
      firstVel: project(record.firstVelocityEciMetersPerSecond),
      secondVel: project(record.secondVelocityEciMetersPerSecond),
      relVel: project(relVel),
    };
  }, [record]);
  const width = 320;
  const height = 168;
  const cx = width / 2;
  const cy = height / 2 + 6;
  const halfSepPx = 62;
  const first = { x: cx - halfSepPx, y: cy };
  const second = { x: cx + halfSepPx, y: cy };
  const maxSpeed = Math.max(
    1,
    Math.abs(geometry.firstVel.x),
    Math.abs(geometry.firstVel.y),
    Math.abs(geometry.secondVel.x),
    Math.abs(geometry.secondVel.y),
    Math.abs(geometry.relVel.x),
    Math.abs(geometry.relVel.y),
  );
  const velocityScale = 34 / maxSpeed;
  const arrow = (
    origin: { x: number; y: number },
    vector: { x: number; y: number },
    color: string,
    label: string,
    key: string,
    scale = velocityScale,
  ) => {
    const dx = vector.x * scale;
    const dy = -vector.y * scale;
    const end = { x: origin.x + dx, y: origin.y + dy };
    const length = Math.hypot(dx, dy);
    if (length < 1.5) return null;
    const angle = Math.atan2(dy, dx);
    const head = 6;
    const left = { x: end.x - head * Math.cos(angle - Math.PI / 6), y: end.y - head * Math.sin(angle - Math.PI / 6) };
    const right = { x: end.x - head * Math.cos(angle + Math.PI / 6), y: end.y - head * Math.sin(angle + Math.PI / 6) };
    return (
      <g key={key}>
        <line x1={origin.x} y1={origin.y} x2={end.x} y2={end.y} stroke={color} strokeWidth={1.4} />
        <polygon points={`${end.x},${end.y} ${left.x},${left.y} ${right.x},${right.y}`} fill={color} />
        <text x={end.x + 3} y={end.y - 3} fontSize={7} fill={color}>
          {label}
        </text>
      </g>
    );
  };
  return (
    <div className="rounded border border-line bg-void/25 p-2">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Local encounter geometry projection at closest approach" className="h-auto w-full">
        <rect x={0} y={0} width={width} height={height} fill="transparent" />
        <text x={8} y={12} fontSize={8} fill="#94a3b8">
          Local encounter projection at CA · schematic, vector lengths scaled for display
        </text>
        <line x1={first.x} y1={first.y} x2={second.x} y2={second.y} stroke="#fbbf24" strokeWidth={2} />
        <circle cx={first.x} cy={first.y} r={5} fill="#7aa7ff" stroke="#e2e8f0" strokeWidth={1} />
        <circle cx={second.x} cy={second.y} r={5} fill="#fb7185" stroke="#e2e8f0" strokeWidth={1} />
        <circle cx={cx} cy={cy} r={3} fill="none" stroke="#fde68a" strokeWidth={1} />
        <text x={first.x - 28} y={cy + 20} fontSize={8} fill="#bfdbfe">
          {record.first.name.length > 14 ? `${record.first.name.slice(0, 13)}…` : record.first.name}
        </text>
        <text x={second.x - 20} y={cy + 20} fontSize={8} fill="#fecdd3">
          {record.second.name.length > 14 ? `${record.second.name.slice(0, 13)}…` : record.second.name}
        </text>
        <text x={cx - 20} y={cy - 8} fontSize={7} fill="#fde68a">
          θ = {formatSeparationDistance(record.minimumSeparationMeters)}
        </text>
        <text x={second.x + 14} y={cy - 16} fontSize={7} fill="#94a3b8">
          CA point (midpoint projection)
        </text>
        {arrow(first, geometry.firstVel, "#7aa7ff", "v₁", "v-first")}
        {arrow(second, geometry.secondVel, "#fb7185", "v₂", "v-second")}
        {arrow(second, geometry.relVel, "#fbbf24", "v_rel", "v-rel", velocityScale * 0.85)}
        <text x={8} y={height - 10} fontSize={7} fill="#64748b">
          Relative position vector: first → second (gold). Relative speed {formatNumber(record.relativeVelocityMetersPerSecond / 1_000, 2)} km/s.
        </text>
      </svg>
    </div>
  );
}

function SeparationChart({ record }: { record: ConjunctionRecord }) {
  const separationSeries = useSustainabilityStore((state) => state.separationSeries);
  const separationError = useSustainabilityStore((state) => state.separationError);
  const computeSeparationSeriesForSelected = useSustainabilityStore((state) => state.computeSeparationSeriesForSelected);
  const relevant = separationSeries !== null && separationSeries.conjunctionId === record.id ? separationSeries : null;
  const data = useMemo(() => {
    if (relevant === null) return [];
    const ca = record.closestApproachUnixSeconds;
    return relevant.samples.map((sample) => ({
      minute: (sample.unixSeconds - ca) / 60,
      separationKm: sample.separationMeters === null ? null : sample.separationMeters / 1_000,
      relativeSpeedKmS:
        sample.relativeVelocityMetersPerSecond === null
          ? null
          : sample.relativeVelocityMetersPerSecond / 1_000,
    }));
  }, [relevant, record]);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => computeSeparationSeriesForSelected()} className={smallButtonClass()}>
          {relevant !== null ? "Recalculate separation over time" : "Calculate separation over time"}
        </button>
        <LabelMuted className="self-center">
          Every sample is computed from propagated positions of both objects at that time (before, at and after CA).
        </LabelMuted>
      </div>
      {separationError !== null ? (
        <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{separationError}</p>
      ) : null}
      {relevant !== null ? (
        <div className="mt-2">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-[9px] text-ink-faint">
            <BadgeChip tone="calc">CALCULATED</BadgeChip>
            <span>{relevant.samples.length} samples around closest approach</span>
            <span>CA at minute 0</span>
          </div>
          <div className="min-w-0 rounded border border-line/70 bg-void/25 p-2">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={data} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis
                  dataKey="minute"
                  type="number"
                  domain={["dataMin", "dataMax"]}
                  tick={{ fontSize: 9, fill: "#94a3b8" }}
                  tickFormatter={(value: number) => `${value.toFixed(0)}m`}
                  label={{ value: "Minutes relative to closest approach", position: "insideBottom", offset: -2, style: { fontSize: 8, fill: "#94a3b8" } }}
                />
                <YAxis tick={{ fontSize: 9, fill: "#94a3b8" }} tickFormatter={(value: number) => `${value.toFixed(value < 10 ? 2 : 0)}`} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelFormatter={(value) => `${Number(value).toFixed(2)} min from CA`}
                  formatter={(value, name) => [value === null ? "—" : Number(value).toFixed(2), name === "separationKm" ? "Separation (km)" : "Relative speed (km/s)"]}
                />
                <ReferenceLine x={0} stroke="#fbbf24" strokeDasharray="4 3" label={{ value: "CA", fill: "#fbbf24", fontSize: 8, position: "insideTopRight" }} />
                <Line
                  type="monotone"
                  dataKey="separationKm"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  dot={{ r: 1.5 }}
                  connectNulls={false}
                  name="Separation (km)"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">{relevant.note}</p>
          <p className="mt-0.5 text-[8px] leading-relaxed text-ink-faint">{relevant.method}</p>
        </div>
      ) : (
        <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
          Calculate the series to view separation distance and relative speed before, at and after closest approach. The
          plot is computed from actual propagated positions, not illustrative values.
        </p>
      )}
    </div>
  );
}

function ConjunctionInspector({ record }: { record: ConjunctionRecord }) {
  const selectConjunction = useSustainabilityStore((state) => state.selectConjunction);
  const setActiveTab = useSustainabilityStore((state) => state.setActiveTab);
  const setUnixSeconds = useSustainabilityStore((state) => state.setUnixSeconds);
  const prepareManeuverForConjunction = useSustainabilityStore((state) => state.prepareManeuverForConjunction);
  const unixSeconds = useSustainabilityStore((state) => state.unixSeconds);
  const separationSeries = useSustainabilityStore((state) => state.separationSeries);

  return (
    <div className="space-y-2.5">
      <SectionCard
        title="3 · Conjunction inspector"
        subtitle="Detailed geometric encounter analysis for the selected close approach."
        right={
          <button type="button" onClick={() => selectConjunction(null)} className={smallButtonClass()}>
            Clear
          </button>
        }
      >
        <div className="rounded border border-amber-400/35 bg-amber-400/[0.05] p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <BadgeChip tone="calc">GEOMETRIC CONJUNCTION SCREENING</BadgeChip>
            <BadgeChip tone="neutral">NO COVARIANCE · NO COLLISION PROBABILITY</BadgeChip>
            <BadgeChip tone={unixSeconds >= record.closestApproachUnixSeconds - 5 && unixSeconds <= record.closestApproachUnixSeconds + 5 ? "warn" : "neutral"}>
              CA {formatUtc(record.closestApproachUnixSeconds)}
            </BadgeChip>
          </div>
          <p className="mt-1 text-[9px] leading-relaxed text-ink-muted">
            A conjunction is a predicted close approach, not a collision. This result is a geometric screening calculation; it
            is not an operational collision-risk assessment and no collision probability is calculated.
          </p>
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {[record.first, record.second].map((object, index) => (
            <div key={object.objectId} className="rounded border border-line bg-void/25 p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-ink">
                  {index === 0 ? "First object" : "Second object"} · {object.name}
                </span>
                <BadgeChip tone={object.origin === "real-catalog" ? "real" : "sim"}>
                  {object.origin === "real-catalog" ? "REAL DATA" : "HYPOTHETICAL · SIMULATED"}
                </BadgeChip>
              </div>
              <dl className="mt-1">
                <div className="flex justify-between gap-2 py-0.5 text-[9px]">
                  <dt className="text-ink-faint">Category</dt>
                  <dd className="text-right text-ink-muted">{categoryLabel(object.objectCategory)}</dd>
                </div>
                <div className="flex justify-between gap-2 py-0.5 text-[9px]">
                  <dt className="text-ink-faint">Catalog id</dt>
                  <dd className="font-mono text-ink-muted">{object.noradCatalogId !== null ? `NORAD ${object.noradCatalogId}` : object.objectId}</dd>
                </div>
                <div className="flex justify-between gap-2 py-0.5 text-[9px]">
                  <dt className="text-ink-faint">Data freshness</dt>
                  <dd className="flex items-center gap-1">
                    <FreshnessBadge status={object.dataFreshness} />
                  </dd>
                </div>
                <div className="flex justify-between gap-2 py-0.5 text-[9px]">
                  <dt className="text-ink-faint">Source epoch</dt>
                  <dd className="font-mono text-ink-muted">{object.sourceEpochIso ?? "Not available"}</dd>
                </div>
                <div className="flex justify-between gap-2 py-0.5 text-[9px]">
                  <dt className="text-ink-faint">Propagation / validation</dt>
                  <dd className="font-mono text-ink-muted">{object.propagationStatus} / {object.validationStatus}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <div className="rounded border border-line bg-void/25 p-2">
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Encounter summary</div>
            <dl className="mt-1 space-y-0.5 text-[10px]">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-faint">Closest-approach time</dt>
                <dd className="font-mono text-ink">{formatUtc(record.closestApproachUnixSeconds)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-faint">Minimum separation</dt>
                <dd className="font-mono text-[12px] text-sky-200">{formatSeparationDistance(record.minimumSeparationMeters)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-faint">Relative velocity</dt>
                <dd className="font-mono text-ink">{formatNumber(record.relativeVelocityMetersPerSecond / 1_000, 2)} km/s</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-faint">Screening threshold</dt>
                <dd className="font-mono text-ink-muted">{formatKm(record.thresholdMeters, 1)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-faint">Screened interval</dt>
                <dd className="font-mono text-ink-muted">
                  {formatUtcShort(record.screeningStartUnixSeconds)} → {formatUtcShort(record.screeningEndUnixSeconds)} ({formatDuration(record.screeningEndUnixSeconds - record.screeningStartUnixSeconds)})
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-faint">Sampling / refinement</dt>
                <dd className="font-mono text-ink-muted">{record.sampleStepSeconds} s step + golden-section refinement</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-faint">Propagation validity</dt>
                <dd className="font-mono text-ink-muted">
                  first {record.propagationValidity.first ? "valid" : "invalid / partial"} · second {record.propagationValidity.second ? "valid" : "invalid / partial"} · pair {record.propagationValidity.valid ? "valid" : "invalid"}
                </dd>
              </div>
            </dl>
          </div>
          <div className="rounded border border-line bg-void/25 p-2">
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Actions</div>
            <div className="mt-1.5 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setUnixSeconds(record.closestApproachUnixSeconds)}
                className={smallButtonClass()}
              >
                <Clock aria-hidden="true" className="h-3 w-3" />
                Set workspace time to closest approach
              </button>
              <button
                type="button"
                onClick={() => {
                  prepareManeuverForConjunction(record.id);
                  setActiveTab("avoidance");
                }}
                className={smallButtonClass(true)}
              >
                Open in Avoidance Laboratory →
              </button>
              <p className="text-[8px] leading-relaxed text-ink-faint">
                The 3D scene draws both orbital trajectories and an amber line between the two positions at closest approach.
                At the CA time the markers coincide with the encounter geometry. A small separation in the view is a rendering
                representation, not a collision prediction.
              </p>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Relative geometry" subtitle="Local encounter view computed from the ECI relative position and velocity vectors at closest approach.">
        <RelativeEncounterSvg record={record} />
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
          Projection basis: e₁ along the relative position vector (first → second); e₂ along the component of relative velocity
          perpendicular to e₁. Position separation is drawn to scale within the schematic; velocity arrows use a shared display
          scale and are not physical lengths in the scene. ECI vectors are from the same coordinate frame used by propagation.
        </p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <ConceptLinkButton explanationId="conjunction-screening" />
          <ConceptLinkButton explanationId="relative-velocity" />
          <ConceptLinkButton explanationId="miss-distance" />
        </div>
      </SectionCard>

      <SectionCard title="Separation over time" subtitle="Distance between the two propagated objects before, at and after closest approach.">
        <SeparationChart record={record} />
        {separationSeries !== null && separationSeries.conjunctionId === record.id ? (
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {(() => {
              const before = [...separationSeries.samples].filter((sample) => sample.unixSeconds < record.closestApproachUnixSeconds - 1e-6 && sample.separationMeters !== null).pop();
              const at = separationSeries.samples.find((sample) => Math.abs(sample.unixSeconds - record.closestApproachUnixSeconds) < 0.5);
              const after = [...separationSeries.samples].find((sample) => sample.unixSeconds > record.closestApproachUnixSeconds + 1e-6 && sample.separationMeters !== null);
              const item = (label: string, sample: typeof before | typeof at | typeof after) => (
                <div className="rounded border border-line bg-void/30 px-2 py-1.5">
                  <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">{label}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-ink">
                    {sample !== undefined && sample !== null && sample.separationMeters !== null
                      ? formatSeparationDistance(sample.separationMeters)
                      : "—"}
                  </div>
                  <div className="text-[8px] font-mono text-ink-faint">
                    {sample !== undefined && sample !== null
                      ? sample.relativeVelocityMetersPerSecond !== null
                        ? `${formatNumber(sample.relativeVelocityMetersPerSecond / 1_000, 2)} km/s`
                        : "rel. velocity unavailable"
                      : ""}
                  </div>
                </div>
              );
              return (
                <>
                  {item("Before CA (sample)", before)}
                  {item("At CA", at)}
                  {item("After CA (sample)", after)}
                </>
              );
            })()}
          </div>
        ) : null}
      </SectionCard>

      <SectionCard title="Technical explanation · three levels" subtitle="Click a level tab to change depth. Expand the Academy concepts for more context.">
        <TechnicalExplanationLevels
          levels={{
            foundational: (
              <>
                <p>
                  A conjunction is a predicted close approach between two objects in orbit. Satellites pass near each other
                  without colliding all the time because orbital space is large and objects are small. This event means the
                  modeled trajectories brought the two centers inside the chosen screening distance.
                </p>
                <p>
                  The minimum separation is how close the model says they come. It is a geometric result from propagating both
                  trajectories to the same times; it is not a statement that a collision will happen.
                </p>
              </>
            ),
            intermediate: (
              <>
                <p>
                  <strong className="text-ink">Miss distance</strong> is the Euclidean length of the relative position vector at
                  closest approach. <strong className="text-ink">Relative velocity</strong> is the length of the velocity
                  difference at that time: two objects in similar orbits can pass at a few hundred m/s, while a head-on crossing
                  can exceed 10 km/s. The relative geometry panel projects the ECI relative position and velocity at that moment.
                </p>
                <p>
                  Orbital geometry matters: small differences in semi-major axis and orbital plane change the timing of
                  encounters. Public GP elements have limited accuracy and no position covariance. Without covariance, CONFLUX
                  cannot calculate a probability of collision; it reports only modeled miss distance and relative velocity, with
                  data-freshness and propagation-validity flags.
                </p>
              </>
            ),
            advanced: (
              <>
                <p>
                  Screening samples both trajectories at the chosen step, computes relative position at each consistent time
                  using SGP4 for real catalog records and a two-body Kepler state model for hypothetical/fragments, finds local
                  minima below the threshold, and refines each minimum with golden-section search over the adjacent sample
                  bracket. Both objects are propagated in CONFLUX ECI; SGP4 TEME is treated as ECI, which is an approximation.
                </p>
                <p>
                  Candidate pairs are reduced conservatively by radial-interval overlap using osculating perigee/apogee radii plus
                  the threshold and a 100 km guard margin. Pairs without usable radial bounds are kept. Finite sample steps can
                  miss very narrow, high-speed minima; propagation error grows with element age; there are no covariance,
                  drag-uncertainty, maneuver or tracking-error models. That is why operational collision assessment requires
                  covariance-based probability and certified tracking products, not geometric screening alone.
                </p>
              </>
            ),
          }}
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <ConceptLinkButton explanationId="conjunction-screening" />
          <ConceptLinkButton explanationId="orbital-maneuver" />
        </div>
      </SectionCard>

      <Collapsible title="Method, limitations & validity notes" description="Screening pipeline assumptions, propagation validity details and scientific limitations.">
        <div className="space-y-1.5 text-[9px] leading-relaxed text-ink-muted">
          {record.propagationValidity.notes.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-4">
              {record.propagationValidity.notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          ) : (
            <p>No propagation validity notes were recorded for this pair.</p>
          )}
          <ul className="list-disc space-y-0.5 pl-4 text-ink-faint">
            {record.limitations.map((limitation, index) => (
              <li key={index}>{limitation}</li>
            ))}
          </ul>
        </div>
      </Collapsible>
    </div>
  );
}

function ScreeningResults() {
  const screeningResult = useSustainabilityStore((state) => state.screeningResult);
  const selectedConjunctionId = useSustainabilityStore((state) => state.selectedConjunctionId);
  const selectConjunction = useSustainabilityStore((state) => state.selectConjunction);
  const screeningReport = useSustainabilityStore((state) => state.screeningReport);
  const reportError = useSustainabilityStore((state) => state.reportError);
  const generateScreeningReport = useSustainabilityStore((state) => state.generateScreeningReport);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const summary = useMemo(
    () => (screeningResult === null ? null : summarizeConjunctionScreening(screeningResult)),
    [screeningResult],
  );
  const selectedRecord = useMemo(
    () =>
      screeningResult !== null && selectedConjunctionId !== null
        ? screeningResult.conjunctions.find((record) => record.id === selectedConjunctionId) ?? null
        : null,
    [screeningResult, selectedConjunctionId],
  );

  if (screeningResult === null) {
    return null;
  }
  return (
    <>
      <SectionCard
        title="Screening results"
        subtitle={`Run at ${formatUtc(screeningResult.computedAtUnixSeconds)} · interval ${formatUtcShort(screeningResult.screeningStartUnixSeconds)} → ${formatUtcShort(screeningResult.screeningEndUnixSeconds)} · threshold ${formatKm(screeningResult.thresholdMeters, 1)}`}
        right={<BadgeChip tone="calc">GEOMETRIC · CALCULATED</BadgeChip>}
      >
        {summary !== null ? (
          <div className="grid grid-cols-2 gap-1.5 text-[9px] sm:grid-cols-4">
            <div className="rounded border border-line bg-void/30 px-2 py-1.5">
              <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Selected objects</div>
              <div className="font-mono text-[14px] text-ink">{summary.selectedObjectCount}</div>
            </div>
            <div className="rounded border border-line bg-void/30 px-2 py-1.5">
              <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Candidate pairs</div>
              <div className="font-mono text-[14px] text-ink">{summary.candidatePairCount}</div>
              <div className="text-[8px] text-ink-faint">{summary.filteredPairCount} filtered by radial broad phase</div>
            </div>
            <div className="rounded border border-line bg-void/30 px-2 py-1.5">
              <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Pairs screened</div>
              <div className="font-mono text-[14px] text-ink">{summary.screenedPairCount}</div>
            </div>
            <div className="rounded border border-line bg-void/30 px-2 py-1.5">
              <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Close approaches</div>
              <div className="font-mono text-[14px] text-sky-200">{summary.conjunctionCount}</div>
            </div>
          </div>
        ) : null}
        {screeningResult.cancelled ? (
          <div className="mt-1.5">
            <InlineNotice tone="warn">
              Screening was cancelled before all candidate pairs were processed. Results below are incomplete.
            </InlineNotice>
          </div>
        ) : null}
        {screeningResult.truncated ? (
          <div className="mt-1.5">
            <InlineNotice tone="warn">
              Candidate pair count exceeded the configured maximum; only the first pairs in deterministic order were screened. Results are incomplete.
            </InlineNotice>
          </div>
        ) : null}
        {screeningResult.failedObjectIds.length > 0 ? (
          <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">
            {screeningResult.failedObjectIds.length} object(s) failed pre-screening propagation and were excluded: {screeningResult.failedObjectIds.join(", ")}.
          </p>
        ) : null}
        {screeningResult.warnings.length > 0 ? (
          <Collapsible title={`Warnings & notes (${screeningResult.warnings.length})`} description="Freshness, propagation, truncation and pair-screening warnings." className="mt-2">
            <ul className="list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
              {screeningResult.warnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          </Collapsible>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const report = generateScreeningReport();
              if (report !== null) {
                downloadJsonFile(`conflux-conjunction-screening-${screeningResult.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`, report);
                setExportMessage(`Report generated and downloaded (${report.conjunctions.length} conjunction record(s), method, limitations and provenance included).`);
              } else {
                setExportMessage(null);
              }
            }}
            className={smallButtonClass()}
          >
            <Download aria-hidden="true" className="h-3 w-3" />
            Export screening JSON report
          </button>
          {exportMessage !== null ? <LabelMuted className="self-center">{exportMessage}</LabelMuted> : null}
        </div>
        {reportError !== null ? (
          <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{reportError}</p>
        ) : null}
        {screeningReport !== null ? (
          <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
            Last generated report: {screeningReport.generatedAtIso} · {screeningReport.conjunctions.length} conjunction(s). JSON includes schema version, method, candidate filtering assumptions, limitations and no collision probabilities.
          </p>
        ) : null}

        <div className="mt-2">
          {screeningResult.conjunctions.length === 0 ? (
            <EmptyNote>
              No modeled close approach was found within {formatKm(screeningResult.thresholdMeters, 1)} for the selected objects,
              interval and {screeningResult.sampleStepSeconds} s sample step. A zero result is limited to this selected set and search
              configuration; it is not evidence that no real conjunction risk exists.
            </EmptyNote>
          ) : (
            <>
              <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                Reported close approaches · sorted by minimum separation
              </div>
              <ul className="max-h-[230px] space-y-1 overflow-y-auto pr-0.5" aria-label="Screening conjunction results">
                {screeningResult.conjunctions.map((record, index) => {
                  const selected = record.id === selectedConjunctionId;
                  return (
                    <li key={record.id}>
                      <button
                        type="button"
                        onClick={() => selectConjunction(record.id)}
                        aria-pressed={selected}
                        className={cn(
                          "block w-full cursor-pointer rounded border px-2 py-1.5 text-left transition-colors",
                          selected
                            ? "border-sky-400/55 bg-sky-400/[0.07]"
                            : "border-line/60 bg-void/20 hover:border-line-strong",
                        )}
                      >
                        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium text-ink">
                            <span className="font-mono text-[8px] text-ink-faint">#{index + 1}</span>
                            <span className="truncate">{record.first.name} ↔ {record.second.name}</span>
                          </span>
                          <span className="font-mono text-[10px] text-sky-200">{formatSeparationDistance(record.minimumSeparationMeters)}</span>
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[8px] text-ink-faint">
                          <span className="font-mono">{formatNumber(record.relativeVelocityMetersPerSecond / 1_000, 2)} km/s</span>
                          <span className="font-mono">{formatUtcShort(record.closestApproachUnixSeconds)}</span>
                          <span className="inline-flex items-center gap-1">
                            freshness: <FreshnessBadge status={record.dataFreshness.first} /> / <FreshnessBadge status={record.dataFreshness.second} />
                          </span>
                          <span>geometric · no collision probability</span>
                        </span>
                        {!record.propagationValidity.valid ? (
                          <span className="mt-0.5 block text-[8px] text-warn">
                            Propagation validity flag: partial/invalid pair result — inspect validity notes before interpreting.
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
                A listed event is a modeled close approach at or below the threshold. It does not imply a collision or confirmed
                collision risk. Repeated pairs are shown as separate events at distinct closest-approach times.
              </p>
            </>
          )}
        </div>
      </SectionCard>

      {selectedRecord !== null ? <ConjunctionInspector record={selectedRecord} /> : null}
    </>
  );
}

export function ConjunctionPanel() {
  return (
    <div className="space-y-2.5">
      <InlineNotice tone="info">
        <span className="font-medium text-ink">Geometric conjunction screening.</span> CONFLUX identifies modeled close approaches
        from propagated positions in a common frame. Public GP data lacks covariance and uncertainty information, so no collision
        probability is calculated and results are not certified conjunction assessment. Every conjunction list row and event is
        labeled as geometric screening.
      </InlineNotice>
      <SelectedObjectsList />
      <ScreeningForm />
      <ScreeningResults />
    </div>
  );
}
