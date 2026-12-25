"use client";

import { useState } from "react";
import { Pencil, Power, PowerOff, Trash2, X } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { useFeedbackStore } from "@/store/feedbackStore";
import {
  formatAngleDeg,
  formatKilometers,
  formatLatitudeDeg,
  formatLongitudeDeg,
  formatMegabitsPerSecond,
  formatPercent,
} from "@/lib/format/geo";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationalStatus, GroundStation } from "@/types/space";
import { GroundStationForm } from "./GroundStationForm";

const STATUS_STYLES: Record<OperationalStatus, string> = {
  operational: "cf-badge cf-badge-operational",
  degraded: "cf-badge cf-badge-degraded",
  offline: "cf-badge cf-badge-failed",
};

const STATUS_LABELS: Record<OperationalStatus, string> = {
  operational: "Operational",
  degraded: "Degraded",
  offline: "Offline",
};

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line/70 px-2.5 py-2">
      <div className="text-[10px] font-medium text-ink-faint">{label}</div>
      <div className="mt-1 font-mono text-[12px] leading-none tabular-nums text-ink">{value}</div>
    </div>
  );
}

function DataRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] leading-relaxed tabular-nums text-ink-muted">{value}</dd>
    </div>
  );
}

interface GroundStationInspectorProps {
  station: GroundStation;
  onClear: () => void;
}

/**
 * Inspector for a selected ground station. Shows location, status, links, and
 * the primary disable action first; details and editing sit behind disclosures.
 */
export function GroundStationInspector({ station, onClear }: GroundStationInspectorProps) {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const links = useSimulationStore((state) => state.simulationState.links);
  const disableGroundStation = useSimulationStore((state) => state.disableGroundStation);
  const enableGroundStation = useSimulationStore((state) => state.enableGroundStation);
  const updateGroundStation = useSimulationStore((state) => state.updateGroundStation);
  const removeGroundStation = useSimulationStore((state) => state.removeGroundStation);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const notify = useFeedbackStore((state) => state.notify);

  const [editing, setEditing] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  const offline = station.status === "offline";
  const activeLinks = links.filter(
    (link) => link.status === "active" && station.activeLinkIds.includes(link.id),
  );
  const visibleSatellites = station.visibleSatelliteIds
    .map((satelliteId) => satellites.find((satellite) => satellite.id === satelliteId))
    .filter((satellite): satellite is NonNullable<typeof satellite> => satellite !== undefined);

  const stationLabel = station.region ?? "Unassigned region";

  const handleToggle = (): void => {
    const outcome = offline
      ? enableGroundStation(station.id)
      : disableGroundStation(station.id, "Disabled by operator from the station inspector.");
    setRejectionReason(outcome.accepted ? null : outcome.reason);
    if (outcome.accepted) {
      notify({
        kind: offline ? "success" : "warning",
        message: offline
          ? `${station.name} restored to operational status.`
          : `${station.name} disabled; its active links were removed.`,
      });
    } else {
      notify({ kind: "error", message: "Station change rejected.", detail: outcome.reason });
    }
  };

  const handleRemoveConfirm = (): void => {
    const outcome = removeGroundStation(station.id);
    if (!outcome.accepted) {
      setRejectionReason(outcome.reason);
      setConfirmingRemove(false);
      notify({ kind: "error", message: "Station was not removed.", detail: outcome.reason });
      return;
    }
    setRejectionReason(null);
    notify({ kind: "info", message: `${station.name} removed from the simulation.` });
    onClear();
  };

  return (
    <div
      className="mt-2.5 overflow-hidden rounded-md border border-line bg-void/35"
      data-tutorial-id="ground-station-inspector"
      data-explain-id="ground-station-inspector"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-semibold text-ink">{station.name}</span>
            <span className={STATUS_STYLES[station.status]}>{STATUS_LABELS[station.status]}</span>
          </div>
          <div className="mt-1 truncate font-mono text-[10px] text-ink-faint">
            {station.id} · ground station
          </div>
        </div>
        <button
          type="button"
          aria-label="Clear selection"
          title="Clear selection"
          onClick={onClear}
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/[0.05] hover:text-ink"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-3 px-3 py-3">
        <div className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Overview</div>
        <div className="grid grid-cols-2 gap-2">
          <MetricTile label="Latitude" value={formatLatitudeDeg(station.latitudeRad)} />
          <MetricTile label="Longitude" value={formatLongitudeDeg(station.longitudeRad)} />
          <MetricTile label="Active links" value={String(activeLinks.length)} />
          <MetricTile label="Capacity" value={formatMegabitsPerSecond(station.communicationCapacityMbps)} />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <ExplanationButton explanationId="ground-stations" mode="chip" />
          <ExplanationButton explanationId="line-of-sight" mode="chip" />
          <ExplanationButton explanationId="communication-links" mode="chip" />
        </div>

        <div className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Actions</div>
        <button
          type="button"
          onClick={handleToggle}
          className={`inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium transition-colors ${
            offline
              ? "border-signal/35 bg-signal/10 text-signal hover:bg-signal/15"
              : "border-danger/35 bg-danger/10 text-danger hover:bg-danger/15"
          }`}
          title="Dispatches a real simulation event. Active links are removed immediately."
        >
          {offline ? (
            <Power aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <PowerOff aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {offline ? "Enable station" : "Disable station"}
        </button>

        {rejectionReason !== null ? (
          <p role="alert" className="text-[10px] leading-relaxed text-danger">
            Event rejected: {rejectionReason}
          </p>
        ) : null}

        <div className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
          Technical details &amp; relationships
        </div>
        <Collapsible
          title="Station details & links"
          description={`${stationLabel} · ${visibleSatellites.length} visible · ${activeLinks.length} active`}
          className="border-t border-line/70 pt-2.5"
        >
          <dl className="space-y-1.5 text-[11px]">
            <DataRow term="Region" value={stationLabel} />
            <DataRow term="Country" value={station.country ?? "Not set"} />
            <DataRow term="Elevation" value={`${station.altitudeMeters.toFixed(0)} m`} />
            <DataRow term="Min elevation" value={formatAngleDeg(station.minimumElevationRad)} />
            <DataRow term="Max range" value={formatKilometers(station.communicationRangeMeters, 0)} />
          </dl>

          <div className="mt-3">
            <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
              Visible satellites
            </h4>
            {visibleSatellites.length === 0 ? (
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
                No operational satellite is visible at this time.
              </p>
            ) : (
              <ul className="mt-1.5 flex flex-wrap gap-1">
                {visibleSatellites.map((satellite) => (
                  <li key={satellite.id}>
                    <button
                      type="button"
                      onClick={() => selectEntity({ kind: "satellite", id: satellite.id })}
                      className="cursor-pointer rounded border border-line px-1.5 py-1 font-mono text-[10px] text-ink-muted transition-colors hover:border-accent/35 hover:text-ink"
                    >
                      {satellite.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-3">
            <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
              Active links
            </h4>
            {activeLinks.length === 0 ? (
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">No active links.</p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {activeLinks.map((link) => {
                  const satelliteRef = link.source.kind === "satellite" ? link.source : link.destination;
                  const satellite = satellites.find((entry) => entry.id === satelliteRef.id);
                  return (
                    <li
                      key={link.id}
                      className="flex items-center justify-between gap-2 rounded border border-line/70 px-2 py-1.5 text-[10px]"
                    >
                      <span className="min-w-0 truncate font-mono text-ink-muted">
                        {satellite?.name ?? satelliteRef.id}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-ink-faint">
                        {formatPercent(link.utilization)} · {formatMegabitsPerSecond(link.capacityMbps)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Collapsible>

        <Collapsible
          title="Edit or remove station"
          description="Change location, range, or capacity"
          className="border-t border-line/70 pt-2.5"
        >
          <div className="flex gap-1.5">
            <button
              type="button"
              aria-expanded={editing}
              onClick={() => {
                setEditing((value) => !value);
                setRejectionReason(null);
              }}
              className="cf-btn flex-1"
            >
              <Pencil aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
              {editing ? "Close editor" : "Edit"}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingRemove(true);
                setRejectionReason(null);
              }}
              className="cf-btn flex-1 hover:border-danger/35 hover:text-danger"
            >
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              Remove station
            </button>
          </div>

          {editing ? (
            <div className="mt-2 rounded-md border border-line/70 bg-panel/30 p-2.5">
              <GroundStationForm
                key={station.id}
                station={station}
                submitLabel="Apply changes"
                onCancel={() => setEditing(false)}
                onSubmit={(configuration) => {
                  const outcome = updateGroundStation(station.id, { ...configuration });
                  if (!outcome.accepted) return outcome.reason;
                  setRejectionReason(null);
                  setEditing(false);
                  notify({
                    kind: "success",
                    message: `${station.name} updated.`,
                    detail: "Station parameters changed; links recalculated.",
                  });
                  return null;
                }}
              />
            </div>
          ) : null}

          {confirmingRemove ? (
            <div className="mt-2 rounded-md border border-danger/35 bg-danger/10 p-2.5">
              <p className="text-[10px] leading-relaxed text-danger">
                Remove {station.name}? Its marker and active links disappear immediately.
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <button type="button" onClick={handleRemoveConfirm} className="cf-btn cf-btn-danger flex-1">
                  Confirm remove
                </button>
                <button type="button" onClick={() => setConfirmingRemove(false)} className="cf-btn">
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </Collapsible>
      </div>
    </div>
  );
}
