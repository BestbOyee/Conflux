"use client";

import { useState } from "react";
import { Pencil, Power, PowerOff, Trash2, X } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { useFeedbackStore } from "@/store/feedbackStore";
import {
  formatAngleDeg,
  formatKilometers,
  formatLatitudeDeg,
  formatLongitudeDeg,
  formatMegabitsPerSecond,
  formatPercent,
} from "@/lib/format/geo";
import { LINK_TYPE_LABELS } from "@/components/space/networkVisuals";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationalStatus, GroundStation } from "@/types/space";
import { GroundStationForm } from "./GroundStationForm";

const STATUS_STYLES: Record<OperationalStatus, string> = {
  operational: "border-signal/30 bg-signal/10 text-signal",
  degraded: "border-warn/30 bg-warn/10 text-warn",
  offline: "border-danger/30 bg-danger/10 text-danger",
};

const STATUS_LABELS: Record<OperationalStatus, string> = {
  operational: "Operational",
  degraded: "Degraded",
  offline: "Offline",
};

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line/70 bg-panel/40 px-2 py-1.5">
      <div className="text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">{label}</div>
      <div className="mt-1 font-mono text-[11px] leading-none tabular-nums text-ink">{value}</div>
    </div>
  );
}

function DataRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] leading-relaxed tabular-nums text-ink-muted">
        {value}
      </dd>
    </div>
  );
}

interface GroundStationInspectorProps {
  station: GroundStation;
  onClear: () => void;
}

/**
 * Inspector for a selected ground station. Shows geographic coordinates,
 * operational state, visible satellites, active links, capacity, and controls
 * for editing, enabling/disabling, and removing the station. All changes go
 * through typed engine events and update the network immediately.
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
      className="mt-3 overflow-hidden rounded-md border border-line bg-void/40"
      data-tutorial-id="ground-station-inspector"
      data-explain-id="ground-station-inspector"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[12px] font-semibold text-ink">{station.name}</span>
            <span
              className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] ${STATUS_STYLES[station.status]}`}
            >
              {STATUS_LABELS[station.status]}
            </span>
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
        <div className="grid grid-cols-2 gap-2">
          <MetricTile label="Latitude" value={formatLatitudeDeg(station.latitudeRad)} />
          <MetricTile label="Longitude" value={formatLongitudeDeg(station.longitudeRad)} />
          <MetricTile label="Elevation" value={`${station.altitudeMeters.toFixed(0)} m`} />
          <MetricTile label="Min elevation" value={formatAngleDeg(station.minimumElevationRad)} />
          <MetricTile label="Max range" value={formatKilometers(station.communicationRangeMeters, 0)} />
          <MetricTile
            label="Capacity"
            value={formatMegabitsPerSecond(station.communicationCapacityMbps)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <ExplanationButton explanationId="ground-stations" mode="chip" />
          <ExplanationButton explanationId="line-of-sight" mode="chip" />
          <ExplanationButton explanationId="communication-links" mode="chip" />
        </div>

        <dl className="space-y-1.5 text-[11px]">
          <DataRow term="Region" value={stationLabel} />
          <DataRow term="Country" value={station.country ?? "Not set"} />
          <DataRow
            term="Visible satellites"
            value={`${visibleSatellites.length} (geometric visibility)`}
          />
          <DataRow
            term="Active links"
            value={`${activeLinks.length} · ${LINK_TYPE_LABELS["satellite-ground"]}`}
          />
        </dl>

        <div className="border-t border-line/70 pt-2.5">
          <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Visible satellites
          </h4>
          {visibleSatellites.length === 0 ? (
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
              No operational satellite is above this station&apos;s minimum elevation with a clear
              line of sight.
            </p>
          ) : (
            <ul className="mt-1.5 flex flex-wrap gap-1">
              {visibleSatellites.map((satellite) => (
                <li key={satellite.id}>
                  <button
                    type="button"
                    onClick={() => selectEntity({ kind: "satellite", id: satellite.id })}
                    className="cursor-pointer rounded border border-line px-1.5 py-1 font-mono text-[9px] text-ink-muted transition-colors hover:border-accent/35 hover:text-ink"
                  >
                    {satellite.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-line/70 pt-2.5">
          <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Active links
          </h4>
          {activeLinks.length === 0 ? (
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
              No active communication links. Links appear with the network graph only when
              visibility, range, and operational rules pass.
            </p>
          ) : (
            <ul className="mt-1.5 space-y-1">
              {activeLinks.map((link) => {
                const satelliteRef =
                  link.source.kind === "satellite" ? link.source : link.destination;
                const satellite = satellites.find((entry) => entry.id === satelliteRef.id);
                return (
                  <li
                    key={link.id}
                    className="flex items-center justify-between gap-2 rounded border border-line/70 bg-panel/30 px-2 py-1.5 text-[10px]"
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

        <div className="border-t border-line/70 pt-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggle}
              className={`inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                offline
                  ? "border-signal/35 bg-signal/10 text-signal hover:bg-signal/15"
                  : "border-danger/35 bg-danger/10 text-danger hover:bg-danger/15"
              }`}
            >
              {offline ? (
                <Power aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <PowerOff aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              {offline ? "Enable station" : "Disable station"}
            </button>
            <button
              type="button"
              aria-expanded={editing}
              onClick={() => {
                setEditing((value) => !value);
                setRejectionReason(null);
              }}
              className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line px-2.5 text-[11px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              <Pencil aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
              Edit
            </button>
          </div>

          {rejectionReason !== null ? (
            <p role="alert" className="mt-2 text-[10px] leading-relaxed text-danger">
              Event rejected: {rejectionReason}
            </p>
          ) : null}

          {editing ? (
            <div className="mt-2 rounded-md border border-line/70 bg-panel/30 p-2.5">
              <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Edit ground station
              </h4>
              <GroundStationForm
                key={station.id}
                station={station}
                submitLabel="Apply changes"
                onCancel={() => setEditing(false)}
                onSubmit={(configuration) => {
                  const outcome = updateGroundStation(station.id, { ...configuration });
                  if (!outcome.accepted) {
                    return outcome.reason;
                  }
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
                Remove {station.name}? Its markers and active links disappear immediately.
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRemoveConfirm}
                  className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center rounded border border-danger/40 bg-danger/15 text-[10px] font-medium text-danger transition-colors hover:bg-danger/20"
                >
                  Confirm remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingRemove(false)}
                  className="inline-flex h-7 cursor-pointer items-center justify-center rounded border border-line px-2.5 text-[10px] text-ink-muted transition-colors hover:text-ink"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setConfirmingRemove(true);
                setRejectionReason(null);
              }}
              className="mt-1.5 inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line text-[11px] text-ink-muted transition-colors hover:border-danger/35 hover:text-danger"
            >
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              Remove station
            </button>
          )}

          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
            Station position uses geodetic latitude/longitude/elevation and the GMST Earth rotation
            model. Disabling or removing a station removes its active links and updates network
            metrics at once.
          </p>
        </div>
      </div>
    </div>
  );
}
