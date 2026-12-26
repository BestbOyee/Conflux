"use client";

import { useMemo } from "react";
import { Crosshair, MapPin, X } from "lucide-react";
import {
  greatCircleDistanceMeters,
  normalizeLongitudeDeg,
} from "@/lib/geography/coordinateTransforms";
import { formatElevationMeters, sampleElevationMeters } from "@/lib/geography/elevationData";
import { lookupGeographicLocation } from "@/lib/geography/geographicLookup";
import { formatLatitudeDeg, formatLongitudeDeg, formatKilometers } from "@/lib/format/geo";
import { eciToGeodetic } from "@/lib/simulation/space/coordinateTransforms";
import { useEarthStore } from "@/store/earthStore";
import { useSimulationStore } from "@/store/simulationStore";

const RAD_TO_DEG = 180 / Math.PI;

function formatLatDeg(latitudeDeg: number): string {
  return formatLatitudeDeg(latitudeDeg / RAD_TO_DEG);
}

function formatLonDeg(longitudeDeg: number): string {
  return formatLongitudeDeg(longitudeDeg / RAD_TO_DEG);
}

/**
 * Contextual inspector for a geographic point selected on the globe. Uses the
 * same geodetic coordinates and Earth rotation as simulation, and shows a
 * clearly approximate elevation from the coarse inspection grid. Geographic
 * selection is independent of infrastructure selection.
 */
export function GeographicInspector() {
  const selection = useEarthStore((state) => state.selectedGeographicLocation);
  const selectGeographicLocation = useEarthStore((state) => state.selectGeographicLocation);
  const requestCameraFocus = useEarthStore((state) => state.requestCameraFocus);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const timeBucket = useSimulationStore(
    (state) => Math.round(state.clockState.timeSeconds / 10) * 10,
  );

  const details = useMemo(() => {
    if (selection === null) return null;
    const longitudeDeg = normalizeLongitudeDeg(selection.longitudeDeg);
    const location = lookupGeographicLocation(selection.latitudeDeg, longitudeDeg);
    const elevationMeters = sampleElevationMeters(selection.latitudeDeg, longitudeDeg);

    const nearbyStations = groundStations
      .map((station) => {
        const stationLon = station.longitudeRad * RAD_TO_DEG;
        const stationLat = station.latitudeRad * RAD_TO_DEG;
        return {
          id: station.id,
          name: station.name,
          distanceMeters: greatCircleDistanceMeters(
            selection.latitudeDeg,
            longitudeDeg,
            stationLat,
            stationLon,
          ),
          status: station.status,
        };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 3);

    const unixSeconds = epochUnixSeconds + timeBucket;
    const nearbySatellites = satellites
      .map((satellite) => {
        const subpoint = eciToGeodetic(satellite.positionEciMeters, unixSeconds);
        return {
          id: satellite.id,
          name: satellite.name,
          status: satellite.status,
          distanceMeters: greatCircleDistanceMeters(
            selection.latitudeDeg,
            longitudeDeg,
            subpoint.latitudeRad * RAD_TO_DEG,
            subpoint.longitudeRad * RAD_TO_DEG,
          ),
        };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 2);

    return { location, elevationMeters, nearbyStations, nearbySatellites };
  }, [selection, groundStations, satellites, epochUnixSeconds, timeBucket]);

  if (selection === null || details === null) return null;

  const { location, elevationMeters, nearbyStations, nearbySatellites } = details;

  return (
    <aside
      aria-label="Geographic location inspector"
      className="cf-scroll-region pointer-events-auto max-h-[min(24rem,55dvh)] w-[min(19rem,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-line-strong bg-abyss/95 p-3 text-[10px] text-ink shadow-2xl shadow-black/50 backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-amber-300" strokeWidth={1.75} />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-ink">Geographic location</div>
            <div className="font-mono text-[10px] text-ink-muted">
              {formatLatDeg(selection.latitudeDeg)} · {formatLonDeg(selection.longitudeDeg)}
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close geographic inspector"
          onClick={() => selectGeographicLocation(null)}
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/[0.06] hover:text-ink"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>

      <dl className="mt-2.5 space-y-1.5">
        <div className="flex justify-between gap-2">
          <dt className="text-ink-faint">Country</dt>
          <dd className="text-right font-medium text-ink">
            {location.country?.name ?? "None (ocean / polar)"}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-ink-faint">Region</dt>
          <dd className="text-right text-ink-muted">
            {location.region}
            {location.subregion !== null ? ` · ${location.subregion}` : ""}
          </dd>
        </div>
        {location.nearestCity !== null ? (
          <div className="flex justify-between gap-2">
            <dt className="text-ink-faint">Nearest major city</dt>
            <dd className="text-right text-ink-muted">
              {location.nearestCity.city.name} ({Math.round(location.nearestCity.distanceKm)} km)
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-2">
          <dt className="text-ink-faint">Approx. elevation</dt>
          <dd className="text-right text-ink-muted">
            {elevationMeters > 0 ? `${Math.round(elevationMeters)} m` : "Sea level"}
          </dd>
        </div>
      </dl>
      <p className="mt-1 text-[9px] leading-snug text-ink-faint">
        {formatElevationMeters(elevationMeters)}. Terrain and elevation are visual aids; simulation
        geometry uses the spherical Earth model.
      </p>

      <div className="mt-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() =>
            requestCameraFocus({
              kind: "geographic",
              latitudeDeg: selection.latitudeDeg,
              longitudeDeg: selection.longitudeDeg,
            })
          }
          className="cf-btn cf-btn-primary h-7 text-[10px]"
        >
          <Crosshair aria-hidden="true" className="h-3 w-3" />
          Focus camera
        </button>
      </div>

      <div className="mt-2.5 border-t border-line/60 pt-2">
        <div className="cf-section-label mb-1">Nearby infrastructure</div>
        <ul className="space-y-1">
          {nearbyStations.length === 0 && nearbySatellites.length === 0 ? (
            <li className="text-[9px] text-ink-faint">No modeled infrastructure in this scenario.</li>
          ) : null}
          {nearbyStations.map((station) => (
            <li key={station.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-ink-muted">
                Ground station · {station.name}
                {station.status !== "operational" ? ` (${station.status})` : ""}
              </span>
              <span className="shrink-0 font-mono text-[9px] text-ink-faint">
                {formatKilometers(station.distanceMeters)}
              </span>
            </li>
          ))}
          {nearbySatellites.map((satellite) => (
            <li key={satellite.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-ink-muted">
                Satellite sub-point · {satellite.name}
              </span>
              <span className="shrink-0 font-mono text-[9px] text-ink-faint">
                {formatKilometers(satellite.distanceMeters)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[9px] leading-snug text-ink-faint">
          Surface distances between the selected point and ground stations / current satellite
          sub-satellite points.
        </p>
      </div>
    </aside>
  );
}
