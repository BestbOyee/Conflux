"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Crosshair, Plus, X } from "lucide-react";
import { SatelliteTracker } from "@/lib/real-world/tracking/SatelliteTracker";
import {
  categoryOptionsLabel,
  orbitClassLabel,
} from "@/lib/real-world/catalog/CatalogSearch";
import { useRealWorldStore } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import { DataLabelBadge, FreshnessBadge, formatKm, formatNumber, formatUtc, smallButtonClass } from "./ui";

const tracker = new SatelliteTracker();

function Row({ label, value, labelKind }: { label: string; value: string; labelKind?: "REAL DATA" | "CALCULATED" }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <dt className="text-[10px] text-ink-faint">{label}</dt>
      <dd className="flex items-center gap-1.5 text-right font-mono text-[10px] text-ink">
        {value}
        {labelKind !== undefined ? (
          <span className="hidden sm:inline">
            <DataLabelBadge label={labelKind} className="px-1 py-0 text-[7px]" />
          </span>
        ) : null}
      </dd>
    </div>
  );
}

export function SelectedSatelliteInspector() {
  const catalog = useRealWorldStore((state) => state.catalog);
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);
  const unixSeconds = useRealWorldStore((state) => state.unixSeconds);
  const observer = useRealWorldStore((state) => state.observer);
  const compareIds = useRealWorldStore((state) => state.compareRealIds);
  const followSelected = useRealWorldStore((state) => state.followSelected);
  const setFollowSelected = useRealWorldStore((state) => state.setFollowSelected);
  const toggleCompareRealId = useRealWorldStore((state) => state.toggleCompareRealId);
  const [expanded, setExpanded] = useState(false);

  const record = catalog?.records.find((item) => item.id === selectedId) ?? null;
  const frame = useMemo(() => {
    if (record === null) return null;
    return tracker.track(record, unixSeconds, observer);
  }, [record, unixSeconds, observer]);

  if (record === null || frame === null) {
    return (
      <div className="border-b border-line px-3 py-2 text-[10px] text-ink-faint">
        Select a satellite marker or a catalog row to inspect its real elements and calculated position.
      </div>
    );
  }

  const freshness = record.freshness;
  const inCompare = compareIds.includes(record.id);
  const state = frame.state;
  const look = frame.lookAngles;

  return (
    <section aria-label="Selected satellite inspector" className="shrink-0 border-b border-line bg-panel/35 px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="truncate text-[12px] font-semibold text-ink">{record.name}</h2>
            <DataLabelBadge label="REAL DATA" />
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-ink-faint">
            <span className="font-mono">NORAD {record.noradCatalogId}</span>
            <span>{record.internationalDesignator ?? "No international designator"}</span>
            <span>{categoryOptionsLabel(record.category)}</span>
            <FreshnessBadge status={freshness.status} />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          className={smallButtonClass()}
        >
          Details {expanded ? <ChevronUp aria-hidden="true" className="h-3 w-3" /> : <ChevronDown aria-hidden="true" className="h-3 w-3" />}
        </button>
      </div>

      <div className="mt-1.5 grid grid-cols-2 gap-x-3">
        <dl>
          <Row label="Mean altitude" value={formatKm(record.derived.semiMajorAxisMeters - 6_371_000)} labelKind="CALCULATED" />
          <Row label="Inclination" value={`${record.elements.inclinationDeg.toFixed(2)}°`} labelKind="REAL DATA" />
          <Row label="Eccentricity" value={record.elements.eccentricity.toFixed(5)} labelKind="REAL DATA" />
          <Row label="Period" value={`${(record.derived.orbitalPeriodSeconds / 60).toFixed(1)} min`} labelKind="CALCULATED" />
        </dl>
        <dl>
          {state !== null ? (
            <>
              <Row label="Sub-point" value={`${state.geodetic.latitudeDeg.toFixed(2)}°, ${state.geodetic.longitudeDeg.toFixed(2)}°`} labelKind="CALCULATED" />
              <Row label="Altitude now" value={formatKm(state.geodetic.altitudeMeters)} labelKind="CALCULATED" />
              <Row label="Speed" value={`${formatNumber(state.speedMetersPerSecond / 1_000, 2)} km/s`} labelKind="CALCULATED" />
            </>
          ) : (
            <div className="col-span-1 text-[10px] text-warn">{frame.error}</div>
          )}
          {look !== null ? (
            <Row
              label="From observer"
              value={`${look.elevationDeg.toFixed(1)}° el · ${look.azimuthDeg.toFixed(0)}° az ${look.visible ? "· above min" : "· below min"}`}
              labelKind="CALCULATED"
            />
          ) : null}
        </dl>
      </div>
      {state?.accuracyWarning !== null && state?.accuracyWarning !== undefined ? (
        <p className="mt-1 rounded border border-warn/35 bg-warn/[0.07] px-2 py-1 text-[9px] leading-relaxed text-warn">
          {state.accuracyWarning}
        </p>
      ) : null}
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFollowSelected(!followSelected)}
          aria-pressed={followSelected}
          className={smallButtonClass(followSelected)}
        >
          <Crosshair aria-hidden="true" className="h-3 w-3" />
          {followSelected ? "Following in 3D" : "Follow in 3D"}
        </button>
        <button
          type="button"
          onClick={() => toggleCompareRealId(record.id)}
          aria-pressed={inCompare}
          className={smallButtonClass(inCompare)}
        >
          {inCompare ? <X aria-hidden="true" className="h-3 w-3" /> : <Plus aria-hidden="true" className="h-3 w-3" />}
          {inCompare ? "Remove from compare" : "Add to compare"}
        </button>
        <span className="ml-auto font-mono text-[9px] text-ink-faint">
          {orbitClassLabel(record.orbitClassification)}
        </span>
      </div>

      {expanded ? (
        <div className="mt-2 space-y-1.5 border-t border-line/70 pt-2">
          <dl className="grid grid-cols-2 gap-x-3">
            <Row label="Apogee altitude" value={formatKm(record.derived.apogeeAltitudeMeters)} labelKind="CALCULATED" />
            <Row label="Perigee altitude" value={formatKm(record.derived.perigeeAltitudeMeters)} labelKind="CALCULATED" />
            <Row label="Mean motion" value={`${record.elements.meanMotionRevPerDay.toFixed(6)} rev/day`} labelKind="REAL DATA" />
            <Row label="RAAN" value={`${record.elements.raanDeg.toFixed(3)}°`} labelKind="REAL DATA" />
            <Row label="Arg. of periapsis" value={`${record.elements.argumentOfPeriapsisDeg.toFixed(3)}°`} labelKind="REAL DATA" />
            <Row label="Mean anomaly" value={`${record.elements.meanAnomalyDeg.toFixed(3)}°`} labelKind="REAL DATA" />
            <Row label="Element epoch" value={formatUtc(record.elements.epochUnixSeconds)} labelKind="REAL DATA" />
            <Row label="Retrieved" value={formatUtc(record.source.retrievedAtUnixSeconds)} labelKind="REAL DATA" />
            <Row label="Data source" value={record.source.source.name} />
            <Row label="Delivery mode" value={record.source.dataMode} />
            <Row label="B* drag term" value={record.elements.bstar === null ? "Not provided" : String(record.elements.bstar)} labelKind="REAL DATA" />
            <Row label="Element set" value={record.elements.elementSetNumber === null ? "Not provided" : `#${record.elements.elementSetNumber}`} labelKind="REAL DATA" />
          </dl>
          <p className="text-[9px] leading-relaxed text-ink-faint">
            <span className="text-sky-300">CALCULATED</span>: {record.derived.formulaNote} Position and velocity are
            SGP4 TEME states converted with the platform GMST Earth rotation. They are calculations, not live
            tracking measurements. Public orbital data does not show operational status or capability.
          </p>
          <p className="text-[9px] leading-relaxed text-ink-faint">
            Freshness at now: {freshness.note}
          </p>
          {record.quality.issues.length > 0 ? (
            <p className="text-[9px] leading-relaxed text-warn">
              Data quality notes: {record.quality.issues.join(" ")}
            </p>
          ) : null}
          {record.source.validationMessages.length > 0 ? (
            <p className="text-[9px] leading-relaxed text-warn">
              Source parser notes: {record.source.validationMessages.join(" ")}
            </p>
          ) : null}
          <details className={cn("rounded border border-line bg-void/30 px-2 py-1.5", "text-[9px] text-ink-faint")}>
            <summary className="cursor-pointer text-[10px] font-medium text-ink-muted">
              Source record and transformations
            </summary>
            <p className="mt-1 break-all font-mono text-[9px]">
              {record.source.source.url}
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {record.source.transformations.map((transformation) => (
                <li key={transformation}>{transformation}</li>
              ))}
            </ul>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-abyss/70 p-1.5 font-mono text-[8px] text-ink-faint">
              {JSON.stringify(record.source.originalRecord, null, 2)}
            </pre>
          </details>
        </div>
      ) : null}
    </section>
  );
}
