"use client";

import { useMemo } from "react";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { GroundStation, Satellite } from "@/types/space";
import { CommunicationLink, type LinkEndpoint } from "./CommunicationLink";

/**
 * Renders only the active links present in the engine snapshot. Endpoint
 * references are resolved against the current satellite and ground-station
 * lists; missing endpoints (for example after a station is removed) are
 * skipped defensively. Selection highlighting follows the selected entity.
 */
export function CommunicationLinkLayer() {
  const links = useSimulationStore((state) => state.simulationState.links);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);

  const linkVisuals = useMemo(() => {
    const satelliteById = new Map<string, Satellite>();
    for (const satellite of satellites) {
      satelliteById.set(satellite.id, satellite);
    }
    const stationById = new Map<string, GroundStation>();
    for (const station of groundStations) {
      stationById.set(station.id, station);
    }

    const visuals: Array<{
      link: (typeof links)[number];
      source: LinkEndpoint;
      destination: LinkEndpoint;
      highlighted: boolean;
      dimmed: boolean;
    }> = [];

    const selectedNodeKey =
      selectedEntity !== null &&
      (selectedEntity.kind === "satellite" || selectedEntity.kind === "ground-station")
        ? `${selectedEntity.kind}:${selectedEntity.id}`
        : null;

    for (const link of links) {
      if (link.status !== "active") {
        continue;
      }
      let source: LinkEndpoint | null = null;
      let destination: LinkEndpoint | null = null;

      if (link.source.kind === "satellite") {
        const satellite = satelliteById.get(link.source.id);
        if (satellite !== undefined) {
          source = { kind: "satellite", orbit: satellite.orbit };
        }
      } else {
        const station = stationById.get(link.source.id);
        if (station !== undefined) {
          source = { kind: "ground-station", station };
        }
      }

      if (link.destination.kind === "satellite") {
        const satellite = satelliteById.get(link.destination.id);
        if (satellite !== undefined) {
          destination = { kind: "satellite", orbit: satellite.orbit };
        }
      } else {
        const station = stationById.get(link.destination.id);
        if (station !== undefined) {
          destination = { kind: "ground-station", station };
        }
      }

      if (source === null || destination === null) {
        continue;
      }

      const sourceKey = `${link.source.kind}:${link.source.id}`;
      const destinationKey = `${link.destination.kind}:${link.destination.id}`;
      const highlighted =
        selectedNodeKey !== null &&
        (selectedNodeKey === sourceKey || selectedNodeKey === destinationKey);
      visuals.push({
        link,
        source,
        destination,
        highlighted,
        dimmed: selectedNodeKey !== null && !highlighted,
      });
    }

    return visuals;
  }, [links, satellites, groundStations, selectedEntity]);

  return (
    <group name="communication-links">
      {linkVisuals.map(({ link, source, destination, highlighted, dimmed }) => (
        <CommunicationLink
          key={link.id}
          link={link}
          source={source}
          destination={destination}
          highlighted={highlighted}
          dimmed={dimmed}
        />
      ))}
    </group>
  );
}
