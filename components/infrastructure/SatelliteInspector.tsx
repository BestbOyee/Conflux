"use client";

import { useMemo, useState } from "react";
import { Power, PowerOff, X } from "lucide-react";
import { SATELLITE_CATEGORY_LABELS } from "@/components/space/satelliteVisuals";
import {
  eciToGeodetic,
  type GeodeticCoordinates,
} from "@/lib/simulation/space/coordinateTransforms";
import { normalizeAngleRad } from "@/lib/simulation/shared/units";
import { computeOrbitalPeriodSeconds } from "@/lib/simulation/space/orbitalMechanics";
import {
  getSatelliteConnectivitySummary,
  type SatelliteConnectivityStatus,
} from "@/lib/simulation/network/networkModel";
import { formatPercent } from "@/lib/format/geo";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationalStatus, Satellite } from "@/types/space";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { OrbitEditor } from "./OrbitEditor";

const RAD_TO_DEG = 180 / Math.PI;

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

const CONNECTIVITY_LABELS: Record<SatelliteConnectivityStatus, string> = {
  offline: "Offline — not part of the network",
  "ground-connected": "Connected to the ground network",
  "relay-only": "Relay only — no operational ground path",
  isolated: "Isolated — no active links",
};

const CONNECTIVITY_DOT_CLASSES: Record<SatelliteConnectivityStatus, string> = {
  offline: "bg-ink-faint",
  "ground-connected": "bg-signal",
  "relay-only": "bg-warn",
  isolated: "bg-ink-faint",
};

function formatLatitude(radians: number): string {
  const degrees = radians * RAD_TO_DEG;
  return `${Math.abs(degrees).toFixed(2)}° ${degrees >= 0 ? "N" : "S"}`;
}

function formatLongitude(radians: number): string {
  const degrees = radians * RAD_TO_DEG;
  return `${Math.abs(degrees).toFixed(2)}° ${degrees >= 0 ? "E" : "W"}`;
}

function formatDegrees(radians: number): string {
  return `${(radians * RAD_TO_DEG).toFixed(1)}°`;
}

function formatSpeed(metersPerSecond: number): string {
  return `${(metersPerSecond / 1000).toFixed(3)} km/s`;
}

function formatKilometers(meters: number, decimals: number): string {
  return `${(meters / 1000).toFixed(decimals)} km`;
}

function formatPositionKm(meters: number): string {
  return `${Math.round(meters / 1000).toLocaleString("en-US")} km`;
}

function formatPeriod(seconds: number): string {
  return `${(seconds / 60).toFixed(2)} min`;
}

function MetricTile({ label, value, explanationId }: { label: string; value: string; explanationId?: string }) {
  return (
    <div className="rounded border border-line/70 bg-panel/40 px-2 py-1.5">
      <div className="flex items-center gap-1 text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
        <span>{label}</span>
        {explanationId !== undefined ? <ExplanationButton explanationId={explanationId} /> : null}
      </div>
      <div className="mt-1 font-mono text-[11px] leading-none tabular-nums text-ink">{value}</div>
    </div>
  );
}

function DataRow({ term, value, explanationId }: { term: string; value: string; explanationId?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="flex shrink-0 items-center gap-1 text-ink-faint">
        <span>{term}</span>
        {explanationId !== undefined ? <ExplanationButton explanationId={explanationId} /> : null}
      </dt>
      <dd className="text-right font-mono text-[10px] leading-relaxed tabular-nums text-ink-muted">{value}</dd>
    </div>
  );
}

interface SatelliteInspectorProps {
  satellite: Satellite;
  onClear: () => void;
}

/**
 * Live inspector for the selected satellite. Physical values come from the
 * engine's simulation state; geodetic coordinates are derived from the ECI
 * position with the same GMST model that orients the Earth. Orbital
 * configuration controls dispatch validated ORBIT_MODIFIED events.
 */
export function SatelliteInspector({ satellite, onClear }: SatelliteInspectorProps) {
  const simulationTimeSeconds = useSimulationStore((state) => state.clockState.timeSeconds);
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const disableSatellite = useSimulationStore((state) => state.disableSatellite);
  const enableSatellite = useSimulationStore((state) => state.enableSatellite);
  const restoreSatellitePower = useSimulationStore((state) => state.restoreSatellitePower);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const activeDisruptions = useSimulationStore((state) => state.simulationState.activeDisruptions);
  const demandByNodeKey = useSimulationStore((state) => state.simulationState.demandByNodeKey);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const notify = useFeedbackStore((state) => state.notify);

  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  const connectivity = useMemo(
    () => getSatelliteConnectivitySummary(satellite.id, satellites, groundStations, links),
    [satellite.id, satellites, groundStations, links],
  );
  const satelliteNameById = useMemo(() => {
    const names = new Map<string, string>();
    for (const entry of satellites) {
      names.set(entry.id, entry.name);
    }
    return names;
  }, [satellites]);
  const stationNameById = useMemo(() => {
    const names = new Map<string, string>();
    for (const entry of groundStations) {
      names.set(entry.id, entry.name);
    }
    return names;
  }, [groundStations]);
  const incidentLinks = useMemo(
    () => links.filter((link) => link.status === "active" && connectivity?.activeLinkIds.includes(link.id)),
    [links, connectivity],
  );

  const simulatedUnixSeconds = epochUnixSeconds + simulationTimeSeconds;
  const geodetic: GeodeticCoordinates = eciToGeodetic(satellite.positionEciMeters, simulatedUnixSeconds);
  const speedMetersPerSecond = Math.hypot(
    satellite.velocityEciMetersPerSecond.x,
    satellite.velocityEciMetersPerSecond.y,
    satellite.velocityEciMetersPerSecond.z,
  );
  const periodSeconds = computeOrbitalPeriodSeconds(satellite.orbit.semiMajorAxisMeters);
  const offline = satellite.status === "offline";
  const powerDepleted = activeDisruptions.some(
    (entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id,
  );
  const satelliteDemandKey = `satellite:${satellite.id}`;
  const explicitDemand = Object.prototype.hasOwnProperty.call(demandByNodeKey, satelliteDemandKey)
    ? demandByNodeKey[satelliteDemandKey]
    : undefined;
  const netPowerWatts = satellite.powerGenerationRateWatts - satellite.powerConsumptionRateWatts;

  const handleToggle = (): void => {
    const outcome = powerDepleted
      ? restoreSatellitePower(satellite.id)
      : offline
        ? enableSatellite(satellite.id)
        : disableSatellite(satellite.id, "Disabled by operator from the inspector.");
    setRejectionReason(outcome.accepted ? null : outcome.reason);
    if (outcome.accepted) {
      notify({
        kind: powerDepleted || offline ? "success" : "warning",
        message: powerDepleted
          ? `${satellite.name} power restored.`
          : offline
            ? `${satellite.name} restored to operational status.`
            : `${satellite.name} disabled; its links were removed.`,
      });
    } else {
      notify({ kind: "error", message: "Satellite change rejected.", detail: outcome.reason });
    }
  };

  return (
    <div
      className="mt-3 overflow-hidden rounded-md border border-line bg-void/40"
      data-tutorial-id="satellite-inspector"
      data-explain-id="satellite-inspector"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[12px] font-semibold text-ink">{satellite.name}</span>
            <span
              className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] ${STATUS_STYLES[satellite.status]}`}
            >
              {STATUS_LABELS[satellite.status]}
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-[10px] text-ink-faint">
            {satellite.id} · {SATELLITE_CATEGORY_LABELS[satellite.category]}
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
          <MetricTile label="Altitude" value={formatKilometers(geodetic.altitudeMeters, 1)} explanationId="orbital-altitude" />
          <MetricTile label="Speed" value={formatSpeed(speedMetersPerSecond)} />
          <MetricTile label="Latitude" value={formatLatitude(geodetic.latitudeRad)} />
          <MetricTile label="Longitude" value={formatLongitude(geodetic.longitudeRad)} />
        </div>

        <dl className="space-y-1.5 text-[11px]">
          <DataRow term="Orbital period" value={formatPeriod(periodSeconds)} explanationId="orbital-period" />
          <DataRow term="Inclination" value={formatDegrees(satellite.orbit.inclinationRad)} explanationId="orbital-inclination" />
          <DataRow term="RAAN" value={formatDegrees(normalizeAngleRad(satellite.orbit.raanRad))} />
          <DataRow
            term="Orbital plane"
            value={`Circular · r ${formatPositionKm(satellite.orbit.semiMajorAxisMeters)}`}
          />
          <DataRow term="Eccentricity" value={satellite.orbit.eccentricity.toFixed(3)} />
        </dl>

        <dl className="space-y-1.5 border-t border-line/70 pt-2.5 text-[11px]">
          <DataRow term="ECI X" value={formatPositionKm(satellite.positionEciMeters.x)} />
          <DataRow term="ECI Y" value={formatPositionKm(satellite.positionEciMeters.y)} />
          <DataRow term="ECI Z" value={formatPositionKm(satellite.positionEciMeters.z)} />
        </dl>

        <div className="border-t border-line/70 pt-2.5">
          <div className="flex items-center gap-1.5">
            <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Network connectivity
            </h4>
            <ExplanationButton explanationId="network-connectivity" />
            <ExplanationButton explanationId="redundancy" />
          </div>
          {connectivity !== null ? (
            <>
              <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-ink-muted">
                <span
                  aria-hidden="true"
                  className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${CONNECTIVITY_DOT_CLASSES[connectivity.status]}`}
                />
                <span>{CONNECTIVITY_LABELS[connectivity.status]}</span>
              </div>
              <dl className="mt-2 space-y-1.5 text-[11px]">
                <DataRow
                  term="Visible stations"
                  value={
                    connectivity.visibleGroundStationIds.length === 0
                      ? "None"
                      : connectivity.visibleGroundStationIds
                          .map((stationId) => stationNameById.get(stationId) ?? stationId)
                          .join(", ")
                  }
                />
                <DataRow
                  term="Connected satellites"
                  value={
                    connectivity.connectedSatelliteIds.length === 0
                      ? "None"
                      : connectivity.connectedSatelliteIds
                          .map((satelliteId) => satelliteNameById.get(satelliteId) ?? satelliteId)
                          .join(", ")
                  }
                />
                <DataRow term="Active links" value={String(incidentLinks.length)} />
              </dl>
              {incidentLinks.length === 0 ? (
                <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
                  No active links. Links are created only when visibility, range, and operational
                  rules pass.
                </p>
              ) : (
                <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto pr-1">
                  {incidentLinks.map((link) => {
                    const otherRef =
                      link.source.kind === "satellite" && link.source.id === satellite.id
                        ? link.destination
                        : link.source;
                    const counterpart =
                      otherRef.kind === "ground-station"
                        ? (stationNameById.get(otherRef.id) ?? otherRef.id)
                        : (satelliteNameById.get(otherRef.id) ?? otherRef.id);
                    return (
                      <li
                        key={link.id}
                        className="flex items-center justify-between gap-2 rounded border border-line/70 bg-panel/30 px-2 py-1 text-[10px]"
                      >
                        <span className="min-w-0 truncate font-mono text-ink-muted">
                          {counterpart}
                        </span>
                        <span className="shrink-0 font-mono text-[9px] tabular-nums text-ink-faint">
                          {link.type === "satellite-ground" ? "ground" : "relay"} ·{" "}
                          {formatPercent(link.utilization)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
              No connectivity data for this satellite.
            </p>
          )}
        </div>

        <div className="border-t border-line/70 pt-2.5">
          <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Power and demand
          </h4>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <MetricTile
              label="Battery"
              value={`${satellite.currentPowerWh.toFixed(0)} / ${satellite.powerCapacityWh.toFixed(0)} Wh`}
            />
            <MetricTile
              label="Threshold"
              value={`${satellite.operationalPowerThresholdWh.toFixed(0)} Wh`}
            />
            <MetricTile label="Consumption" value={`${satellite.powerConsumptionRateWatts.toFixed(0)} W`} />
            <MetricTile label="Generation" value={`${satellite.powerGenerationRateWatts.toFixed(0)} W`} />
          </div>
          <dl className="mt-2 space-y-1.5 text-[11px]">
            <DataRow
              term="Net power rate"
              value={`${netPowerWatts >= 0 ? "+" : ""}${netPowerWatts.toFixed(0)} W`}
            />
            <DataRow
              term="Demand"
              value={
                explicitDemand === undefined
                  ? "Default link demand"
                  : `${explicitDemand.toFixed(1)} Mbps (explicit)`
              }
            />
          </dl>
          {powerDepleted ? (
            <p className="mt-2 rounded border border-danger/30 bg-danger/10 px-2 py-1.5 text-[10px] leading-relaxed text-danger">
              Battery is below the operational threshold. The satellite is offline and takes no
              part in links until power is restored.
            </p>
          ) : null}
        </div>

        <OrbitEditor satellite={satellite} />

        <div className="border-t border-line/70 pt-2.5">
          <button
            type="button"
            data-tutorial-id="disable-selected-satellite"
            onClick={handleToggle}
            className={`inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors ${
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
            {powerDepleted ? "Restore power" : offline ? "Enable satellite" : "Disable satellite"}
          </button>
          {rejectionReason !== null ? (
            <p role="alert" className="mt-2 text-[10px] leading-relaxed text-danger">
              Event rejected: {rejectionReason}
            </p>
          ) : null}
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
            The button dispatches a typed simulation event. Disabled satellites stay on orbit but are
            marked offline. Dynamics: two-body circular model.
          </p>
          <button
            type="button"
            onClick={() => setInspectorTab("manage")}
            className="cf-btn mt-2 h-7 w-full"
          >
            Edit or remove in Manage
          </button>
        </div>
      </div>
    </div>
  );
}
