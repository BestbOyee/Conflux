"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  parseCoordinateQuery,
  searchPlaces,
} from "@/lib/geography/geographicLookup";
import { normalizeLongitudeDeg } from "@/lib/geography/coordinateTransforms";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { cn } from "@/lib/utils/cn";

interface SearchResult {
  id: string;
  kind: "place" | "coordinates" | "ground-station" | "satellite";
  label: string;
  detail: string;
  latitudeDeg?: number;
  longitudeDeg?: number;
  entityId?: string;
}

const RESULT_LIMIT = 10;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Compact geographic and infrastructure search. Results move the camera to the
 * real geographic location of a country label point, major city, coordinate
 * pair, ground station, or satellite. Selecting infrastructure also selects
 * the existing simulation entity; it does not modify simulation state.
 */
export function GeographicSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selectGeographicLocation = useEarthStore((state) => state.selectGeographicLocation);
  const requestCameraFocus = useEarthStore((state) => state.requestCameraFocus);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);

  const results = useMemo<SearchResult[]>(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0) return [];
    const needle = trimmed.toLowerCase();
    const output: SearchResult[] = [];

    const parsedCoordinates = parseCoordinateQuery(trimmed);
    if (parsedCoordinates !== null) {
      output.push({
        id: "coordinates",
        kind: "coordinates",
        label: `${parsedCoordinates.latitudeDeg.toFixed(3)}°, ${parsedCoordinates.longitudeDeg.toFixed(3)}°`,
        detail: "Geographic coordinates",
        latitudeDeg: parsedCoordinates.latitudeDeg,
        longitudeDeg: parsedCoordinates.longitudeDeg,
      });
    }

    for (const place of searchPlaces(trimmed, 6)) {
      output.push({
        id: `${place.kind}:${place.name}:${place.latitudeDeg}`,
        kind: "place",
        label: place.name,
        detail: place.kind === "country" ? `Country · ${place.detail}` : `City · ${place.detail}`,
        latitudeDeg: place.latitudeDeg,
        longitudeDeg: place.longitudeDeg,
      });
    }

    for (const station of groundStations) {
      if (output.length >= RESULT_LIMIT) break;
      const haystack = `${station.name} ${station.id} ${station.region ?? ""} ${station.country ?? ""}`.toLowerCase();
      if (haystack.includes(needle)) {
        output.push({
          id: `station:${station.id}`,
          kind: "ground-station",
          label: station.name,
          detail: "Ground station",
          latitudeDeg: station.latitudeRad * RAD_TO_DEG,
          longitudeDeg: normalizeLongitudeDeg(station.longitudeRad * RAD_TO_DEG),
          entityId: station.id,
        });
      }
    }

    for (const satellite of satellites) {
      if (output.length >= RESULT_LIMIT) break;
      const haystack = `${satellite.name} ${satellite.id}`.toLowerCase();
      if (haystack.includes(needle)) {
        output.push({
          id: `satellite:${satellite.id}`,
          kind: "satellite",
          label: satellite.name,
          detail: `Satellite · ${satellite.status}`,
          entityId: satellite.id,
        });
      }
    }

    return output.slice(0, RESULT_LIMIT);
  }, [query, groundStations, satellites]);

  const close = (): void => {
    setOpen(false);
    setQuery("");
  };

  const chooseResult = (result: SearchResult): void => {
    if (result.kind === "ground-station" || result.kind === "satellite") {
      if (result.entityId !== undefined) {
        if (result.kind === "ground-station") {
          selectEntity({ kind: "ground-station", id: result.entityId });
          if (result.latitudeDeg !== undefined && result.longitudeDeg !== undefined) {
            selectGeographicLocation({
              latitudeDeg: result.latitudeDeg,
              longitudeDeg: result.longitudeDeg,
            });
          }
          requestCameraFocus({ kind: "ground-station", id: result.entityId });
        } else {
          selectEntity({ kind: "satellite", id: result.entityId });
          requestCameraFocus({ kind: "satellite", id: result.entityId });
        }
        setInspectorTab("inspect");
      }
      close();
      return;
    }
    if (result.latitudeDeg !== undefined && result.longitudeDeg !== undefined) {
      const location = {
        latitudeDeg: result.latitudeDeg,
        longitudeDeg: result.longitudeDeg,
      };
      selectGeographicLocation(location);
      requestCameraFocus({ kind: "geographic", ...location });
    }
    close();
  };

  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        data-tutorial-id="geographic-search-toggle"
        aria-expanded={open}
        aria-controls="geographic-search-panel"
        onClick={() => {
          if (open) {
            close();
          } else {
            setOpen(true);
          }
        }}
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[10px] font-medium backdrop-blur-sm transition-colors",
          open
            ? "border-accent/50 bg-accent/15 text-accent-strong"
            : "border-line/80 bg-void/65 text-ink-muted hover:border-line-strong hover:text-ink",
        )}
      >
        <Search aria-hidden="true" className="h-3.5 w-3.5" />
        Find
      </button>

      {open ? (
        <div
          id="geographic-search-panel"
          role="group"
          aria-label="Find geographic location or infrastructure"
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
          className="absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border border-line-strong bg-abyss/95 p-2.5 shadow-2xl shadow-black/50 backdrop-blur-md"
        >
          <input
            type="search"
            autoFocus
            aria-label="Search geography and infrastructure"
            placeholder="Country, city, station, satellite, or lat, lon"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-8 w-full rounded border border-line/80 bg-void/60 px-2 text-[11px] text-ink outline-none placeholder:text-ink-faint focus:border-accent/60"
          />
          <div className="cf-section-label mt-2">Results</div>
          {query.trim().length === 0 ? (
            <p className="mt-1 text-[9px] leading-snug text-ink-faint">
              Search a country, major city, ground station or satellite, or enter coordinates such
              as 48.86, 2.35 or 48.86N 2.35E. Selecting a result moves the camera to that location.
            </p>
          ) : results.length === 0 ? (
            <p className="mt-1 text-[9px] text-ink-faint">No matching locations or infrastructure.</p>
          ) : (
            <ul role="listbox" aria-label="Search results" className="mt-1 max-h-56 space-y-0.5 overflow-y-auto">
              {results.map((result) => (
                <li key={result.id} role="option" aria-selected="false">
                  <button
                    type="button"
                    onClick={() => chooseResult(result)}
                    className="flex w-full cursor-pointer flex-col rounded px-1.5 py-1 text-left hover:bg-white/[0.05]"
                  >
                    <span className="truncate text-[10px] font-medium text-ink">{result.label}</span>
                    <span className="truncate text-[9px] text-ink-faint">{result.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
