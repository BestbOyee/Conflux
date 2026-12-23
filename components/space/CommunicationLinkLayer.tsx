"use client";

import { useCallback, useMemo } from "react";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { GroundStation, Satellite } from "@/types/space";
import { CommunicationLink, type LinkEndpoint } from "./CommunicationLink";
import { getRecoveryHighlights } from "./stateVisuals";

/**
 * Renders active and failed links present in the engine snapshot. Failed links
 * are included only while their geometry and endpoints permit a link record;
 * they are never graph edges. Selection highlighting follows the selected
 * entity, and links can be clicked directly in the scene. Layer toggles only
 * filter which graph edges are drawn.
 */
export function CommunicationLinkLayer() {
  const links = useSimulationStore((state) => state.simulationState.links);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const highlightAffected = useInterfaceStore((state) => state.highlightAffected);
  const analysisHighlight = useInterfaceStore((state) => state.analysisHighlight);
  const layers = useInterfaceStore((state) => state.layerVisibility);
  const eventHistory = useSimulationStore((state) => state.simulationState.eventHistory);
  const recoveredLinkIds = useMemo(
    () => getRecoveryHighlights(eventHistory).linkIds,
    [eventHistory],
  );
  const analysisLinkIds = useMemo(
    () => new Set(analysisHighlight?.linkIds ?? []),
    [analysisHighlight],
  );
  const affectedLinkIds = useMemo(() => {
    if (!highlightAffected || eventHistory.length === 0) {
      return new Set<string>();
    }
    return new Set(eventHistory[eventHistory.length - 1]!.affectedLinkIds);
  }, [highlightAffected, eventHistory]);

  const handleSelect = useCallback(
    (linkId: string): void => {
      selectEntity({ kind: "communication-link", id: linkId });
      setInspectorTab("inspect");
    },
    [selectEntity, setInspectorTab],
  );

  const linkVisuals = useMemo(() => {
    if (!layers.activeLinks && !layers.failedInfrastructure) {
      return [];
    }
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
      selected: boolean;
      affected: boolean;
      overloaded: boolean;
      recovered: boolean;
      analysisHighlightColor: string | null;
      dimmed: boolean;
    }> = [];

    const selectedNodeKey =
      selectedEntity !== null &&
      (selectedEntity.kind === "satellite" || selectedEntity.kind === "ground-station")
        ? `${selectedEntity.kind}:${selectedEntity.id}`
        : null;
    const selectedLinkId =
      selectedEntity?.kind === "communication-link" ? selectedEntity.id : null;
    const showAnalytical = layers.analyticalHighlights;

    for (const link of links) {
      if (link.status !== "active" && link.status !== "failed") {
        continue;
      }
      if (link.status === "active" && !layers.activeLinks) {
        continue;
      }
      if (link.status === "failed" && !layers.failedInfrastructure) {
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
      const incidentToSelectedNode =
        selectedNodeKey !== null &&
        (selectedNodeKey === sourceKey || selectedNodeKey === destinationKey);
      const selected = selectedLinkId === link.id;
      const highlighted = incidentToSelectedNode || selected;
      const someSelectionActive = selectedNodeKey !== null || selectedLinkId !== null;
      const overloaded =
        link.status === "active" &&
        (link.unservedDemandMbps > 1e-9 || link.offeredDemandMbps > link.capacityMbps + 1e-9);
      const recovered =
        recoveredLinkIds.has(link.id) &&
        link.status === "active" &&
        link.degraded !== true &&
        !overloaded;
      visuals.push({
        link,
        source,
        destination,
        highlighted,
        selected,
        affected: showAnalytical && affectedLinkIds.has(link.id),
        overloaded,
        recovered,
        analysisHighlightColor:
          showAnalytical && analysisLinkIds.has(link.id)
            ? (analysisHighlight?.color ?? null)
            : null,
        dimmed: someSelectionActive && !highlighted,
      });
    }

    return visuals;
  }, [
    links,
    satellites,
    groundStations,
    selectedEntity,
    affectedLinkIds,
    recoveredLinkIds,
    analysisLinkIds,
    analysisHighlight,
    layers.activeLinks,
    layers.failedInfrastructure,
    layers.analyticalHighlights,
  ]);

  return (
    <group name="communication-links">
      {linkVisuals.map(({ link, source, destination, highlighted, selected, affected, overloaded, recovered, analysisHighlightColor, dimmed }) => (
        <CommunicationLink
          key={link.id}
          link={link}
          source={source}
          destination={destination}
          highlighted={highlighted}
          selected={selected}
          affected={affected}
          overloaded={overloaded}
          recovered={recovered}
          analysisHighlightColor={analysisHighlightColor}
          dimmed={dimmed}
          onSelect={handleSelect}
        />
      ))}
    </group>
  );
}
