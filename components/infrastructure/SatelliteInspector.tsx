"use client";

import { useState } from "react";
import { Power, PowerOff, X } from "lucide-react";
import {
  eciToGeodetic,
  type GeodeticCoordinates,
} from "@/lib/simulation/space/coordinateTransforms";
import { computeOrbitalPeriodSeconds } from "@/lib/simulation/space/orbitalMechanics";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationalStatus, Satellite } from "@/types/space";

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
 * position with the same GMST model that orients the Earth.
 */
export function SatelliteInspector({ satellite, onClear }: SatelliteInspectorProps) {
  const simulationTimeSeconds = useSimulationStore((state) => state.clockState.timeSeconds);
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const disableSatellite = useSimulationStore((state) => state.disableSatellite);
  const enableSatellite = useSimulationStore((state) => state.enableSatellite);

  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  const simulatedUnixSeconds = epochUnixSeconds + simulationTimeSeconds;
  const geodetic: GeodeticCoordinates = eciToGeodetic(satellite.positionEciMeters, simulatedUnixSeconds);
  const speedMetersPerSecond = Math.hypot(
    satellite.velocityEciMetersPerSecond.x,
    satellite.velocityEciMetersPerSecond.y,
    satellite.velocityEciMetersPerSecond.z,
  );
  const periodSeconds = computeOrbitalPeriodSeconds(satellite.orbit.semiMajorAxisMeters);
  const offline = satellite.status === "offline";

  const handleToggle = (): void => {
    const outcome = offline
      ? enableSatellite(satellite.id)
      : disableSatellite(satellite.id, "Disabled by operator from the inspector.");
    setRejectionReason(outcome.accepted ? null : outcome.reason);
  };

  return (
    <div className="mt-3 overflow-hidden rounded-md border border-line bg-void/40">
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
            {satellite.id} · {satellite.category}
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
          <MetricTile label="Altitude" value={formatKilometers(geodetic.altitudeMeters, 1)} />
          <MetricTile label="Speed" value={formatSpeed(speedMetersPerSecond)} />
          <MetricTile label="Latitude" value={formatLatitude(geodetic.latitudeRad)} />
          <MetricTile label="Longitude" value={formatLongitude(geodetic.longitudeRad)} />
        </div>

        <dl className="space-y-1.5 text-[11px]">
          <DataRow term="Orbital period" value={formatPeriod(periodSeconds)} />
          <DataRow term="Inclination" value={formatDegrees(satellite.orbit.inclinationRad)} />
          <DataRow term="RAAN" value={formatDegrees(satellite.orbit.raanRad)} />
          <DataRow term="Eccentricity" value={satellite.orbit.eccentricity.toFixed(3)} />
        </dl>

        <dl className="space-y-1.5 border-t border-line/70 pt-2.5 text-[11px]">
          <DataRow term="ECI X" value={formatPositionKm(satellite.positionEciMeters.x)} />
          <DataRow term="ECI Y" value={formatPositionKm(satellite.positionEciMeters.y)} />
          <DataRow term="ECI Z" value={formatPositionKm(satellite.positionEciMeters.z)} />
        </dl>

        <div className="border-t border-line/70 pt-2.5">
          <button
            type="button"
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
            {offline ? "Enable satellite" : "Disable satellite"}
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
        </div>
      </div>
    </div>
  );
}
