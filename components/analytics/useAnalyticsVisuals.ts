"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import type { InfrastructureConfiguration } from "@/types/analysis";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { useInterfaceStore } from "@/store/interfaceStore";

export const HIGHLIGHT_COLORS = {
  critical: "#facc15",
  articulation: "#c084fc",
  overloaded: "#f87171",
  constraint: "#fb923c",
  proposal: "#34d399",
} as const;

function satelliteSignature(config: InfrastructureConfiguration, id: string): string | null {
  const satellite = config.satellites.find((entry) => entry.id === id);
  return satellite === undefined ? null : JSON.stringify([satellite.orbit, satellite.communicationCapacityMbps]);
}

function stationSignature(config: InfrastructureConfiguration, id: string): string | null {
  const station = config.groundStations.find((entry) => entry.id === id);
  return station === undefined
    ? null
    : JSON.stringify([
        station.latitudeRad,
        station.longitudeRad,
        station.altitudeMeters,
        station.minimumElevationRad,
        station.communicationRangeMeters,
        station.communicationCapacityMbps,
      ]);
}

export function useAnalyticsVisuals() {
  const router = useRouter();
  const setAnalysisHighlight = useInterfaceStore((state) => state.setAnalysisHighlight);
  const setPreviewInfrastructure = useInterfaceStore((state) => state.setPreviewInfrastructure);

  const highlightIn3D = useCallback(
    (options: { label: string; color: string; nodeKeys?: string[]; linkIds?: string[] }) => {
      setPreviewInfrastructure(null);
      setAnalysisHighlight({
        label: options.label,
        color: options.color,
        nodeKeys: [...new Set(options.nodeKeys ?? [])],
        linkIds: [...new Set(options.linkIds ?? [])],
      });
      router.push("/simulation");
    },
    [router, setAnalysisHighlight, setPreviewInfrastructure],
  );

  const showProposalIn3D = useCallback(
    (best: InfrastructureConfiguration, baseline: InfrastructureConfiguration, label: string) => {
      const baselineSatelliteIds = new Set(baseline.satellites.map((satellite) => satellite.id));
      const baselineStationIds = new Set(baseline.groundStations.map((station) => station.id));
      const addedSatellites = best.satellites.filter(
        (satellite) => !baselineSatelliteIds.has(satellite.id),
      );
      const addedStations = best.groundStations
        .filter((station) => !baselineStationIds.has(station.id))
        .map((station) => ({
          id: station.id,
          name: station.name,
          latitudeRad: station.latitudeRad,
          longitudeRad: station.longitudeRad,
          altitudeMeters: station.altitudeMeters,
        }));

      const changedNodeKeys: string[] = [];
      for (const satellite of best.satellites) {
        if (baselineSatelliteIds.has(satellite.id)) {
          const before = satelliteSignature(baseline, satellite.id);
          const after = satelliteSignature(best, satellite.id);
          if (before !== after) {
            changedNodeKeys.push(nodeKey({ kind: "satellite", id: satellite.id }));
          }
        }
      }
      for (const station of best.groundStations) {
        if (baselineStationIds.has(station.id)) {
          const before = stationSignature(baseline, station.id);
          const after = stationSignature(best, station.id);
          if (before !== after) {
            changedNodeKeys.push(nodeKey({ kind: "ground-station", id: station.id }));
          }
        }
      }

      setPreviewInfrastructure(
        addedSatellites.length > 0 || addedStations.length > 0
          ? { label, satellites: addedSatellites, groundStations: addedStations }
          : null,
      );
      setAnalysisHighlight(
        changedNodeKeys.length > 0
          ? {
              label: `${label}: changed baseline assets`,
              color: HIGHLIGHT_COLORS.proposal,
              nodeKeys: changedNodeKeys,
              linkIds: [],
            }
          : null,
      );
      router.push("/simulation");
    },
    [router, setAnalysisHighlight, setPreviewInfrastructure],
  );

  return { highlightIn3D, showProposalIn3D };
}
