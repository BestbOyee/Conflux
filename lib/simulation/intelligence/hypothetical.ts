/**
 * Isolated hypothetical-state evaluation shared by stress testing, failure
 * propagation, and recommendation testing.
 *
 * The active simulation state is never mutated. Every evaluation clones the
 * relevant arrays, propagates satellite positions analytically at the current
 * simulated time, recomputes visibility/links/demand through the existing
 * `computeNetwork`, and evaluates resilience with the existing Phase 5
 * function. Coverage uses an explicit, coarser grid (default 30 degrees) for
 * deterministic speed; this is documented as a sampling approximation.
 */

import { computeNetwork } from "@/lib/simulation/network/networkModel";
import { calculateResilienceAssessmentAt } from "@/lib/simulation/analysis/resilience";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import type { EnvironmentalEffect, DemandSurgeEffect } from "@/types/environment";
import type {
  HypotheticalOptions,
  HypotheticalStateEvaluation,
  IntelligenceStateInput,
  StressTestSpec,
} from "@/types/intelligence";
import type { GroundStation, Satellite, SatelliteDefinition } from "@/types/space";

export interface HypotheticalDraft {
  satellites: Satellite[];
  groundStations: GroundStation[];
  failedLinkIds: string[];
  demandByNodeKey: Record<string, number>;
  environmentalEffects: EnvironmentalEffect[];
}

const F = 1e-6;

export function cloneSatellite(satellite: Satellite): Satellite {
  return {
    ...satellite,
    orbit: { ...satellite.orbit },
    positionEciMeters: { ...satellite.positionEciMeters },
    velocityEciMetersPerSecond: { ...satellite.velocityEciMetersPerSecond },
  };
}

export function cloneStation(station: GroundStation): GroundStation {
  return {
    ...station,
    visibleSatelliteIds: [...station.visibleSatelliteIds],
    activeLinkIds: [...station.activeLinkIds],
  };
}

export function cloneHypotheticalDraft(input: IntelligenceStateInput): HypotheticalDraft {
  return {
    satellites: input.satellites.map(cloneSatellite),
    groundStations: input.groundStations.map(cloneStation),
    failedLinkIds: [...(input.failedLinkIds ?? [])],
    demandByNodeKey: { ...(input.demandByNodeKey ?? {}) },
    environmentalEffects: (input.environmentalEffects ?? []).map((effect) => ({
      ...effect,
      ...(effect.kind === "space-weather"
        ? { affectedSatelliteIds: effect.affectedSatelliteIds === null ? null : [...effect.affectedSatelliteIds] }
        : {}),
      ...(effect.kind === "communication-interference"
        ? {
            affectedLinkIds: [...effect.affectedLinkIds],
            affectedGroundStationIds: [...effect.affectedGroundStationIds],
            affectedRegions: [...effect.affectedRegions],
          }
        : {}),
      ...(effect.kind === "demand-surge"
        ? {
            affectedRegions: [...effect.affectedRegions],
            affectedNodeKeys: [...effect.affectedNodeKeys],
          }
        : {}),
    })),
  };
}

/** Build a runtime satellite from a validated definition at an absolute time. */
export function runtimeSatelliteFromDefinition(
  definition: SatelliteDefinition,
  absoluteUnixSeconds: number,
): Satellite {
  const kinematics = propagateOrbit(definition.orbit, absoluteUnixSeconds);
  return {
    ...definition,
    orbit: { ...definition.orbit },
    status: "operational",
    currentPowerWh: definition.powerCapacityWh,
    positionEciMeters: kinematics.positionEciMeters,
    velocityEciMetersPerSecond: kinematics.velocityEciMetersPerSecond,
  };
}

function inferInterSatelliteLinks(input: IntelligenceStateInput): boolean {
  return (input.links ?? []).some((link) => link.type === "inter-satellite");
}

/**
 * Recompute network links/metrics for a prepared draft without running the
 * resilience coverage grid. Useful for structural criticality and propagation
 * comparisons that need fast, consistent link recalculation.
 */
export function computeHypotheticalNetwork(
  input: IntelligenceStateInput,
  draft: HypotheticalDraft,
  options: HypotheticalOptions = {},
): {
  satellites: Satellite[];
  groundStations: GroundStation[];
  links: HypotheticalStateEvaluation["links"];
  metrics: HypotheticalStateEvaluation["metrics"];
  absoluteUnixSeconds: number;
  simulatedTimeSeconds: number;
  interSatelliteLinksEnabled: boolean;
} {
  const simulatedTimeSeconds = input.simulationTimeSeconds ?? 0;
  const epochUnixSeconds = input.epochUnixSeconds ?? 0;
  const absoluteUnixSeconds = epochUnixSeconds + simulatedTimeSeconds;
  const interSatelliteLinksEnabled =
    options.interSatelliteLinksEnabled ?? inferInterSatelliteLinks(input);
  const satellites = draft.satellites.map((satellite) => {
    const copy = cloneSatellite(satellite);
    const kinematics = propagateOrbit(copy.orbit, absoluteUnixSeconds);
    copy.positionEciMeters = kinematics.positionEciMeters;
    copy.velocityEciMetersPerSecond = kinematics.velocityEciMetersPerSecond;
    return copy;
  });
  const network = computeNetwork({
    satellites,
    groundStations: draft.groundStations,
    unixSeconds: absoluteUnixSeconds,
    interSatelliteLinksEnabled,
    failedLinkIds: draft.failedLinkIds,
    demandByNodeKey: draft.demandByNodeKey,
    environmentalEffects: draft.environmentalEffects,
  });
  return {
    satellites,
    groundStations: network.groundStations,
    links: network.links,
    metrics: network.metrics,
    absoluteUnixSeconds,
    simulatedTimeSeconds,
    interSatelliteLinksEnabled,
  };
}

/**
 * Recompute the network and resilience metrics for a prepared draft. The input
 * draft is read only; all arrays used for evaluation are fresh copies.
 */
export function evaluateDraft(
  input: IntelligenceStateInput,
  draft: HypotheticalDraft,
  options: HypotheticalOptions = {},
): HypotheticalStateEvaluation {
  const simulatedTimeSeconds = input.simulationTimeSeconds ?? 0;
  const epochUnixSeconds = input.epochUnixSeconds ?? 0;
  const network = computeHypotheticalNetwork(input, draft, options);
  const resilience = calculateResilienceAssessmentAt(
    {
      satellites: network.satellites,
      groundStations: network.groundStations,
      links: network.links,
      metrics: network.metrics,
      epochUnixSeconds,
      simulationTimeSeconds: simulatedTimeSeconds,
    },
    network.absoluteUnixSeconds,
    {
      coverage: {
        samplingStepDeg: options.coverageStepDeg ?? 30,
        minimumElevationDeg: options.coverageMinimumElevationDeg ?? 10,
      },
    },
  );
  return {
    satellites: network.satellites,
    groundStations: network.groundStations,
    links: network.links,
    metrics: network.metrics,
    resilience,
    absoluteUnixSeconds: network.absoluteUnixSeconds,
    simulatedTimeSeconds,
    demandByNodeKey: { ...draft.demandByNodeKey },
    failedLinkIds: [...draft.failedLinkIds],
    environmentalEffects: draft.environmentalEffects.map((effect) => ({ ...effect })),
    interSatelliteLinksEnabled: network.interSatelliteLinksEnabled,
  };
}

export function evaluateHypotheticalState(
  input: IntelligenceStateInput,
  options: HypotheticalOptions = {},
): HypotheticalStateEvaluation {
  return evaluateDraft(input, cloneHypotheticalDraft(input), options);
}

export interface StressDraftApplication {
  applicable: boolean;
  reason: string | null;
  label: string;
  affectedNodeKeys: string[];
  affectedLinkIds: string[];
  triggerRef: { kind: "satellite" | "ground-station"; id: string } | null;
  triggerLinkId: string | null;
  directChangeKind: "node-failure" | "link-failure" | "capacity-reduction" | "demand-increase";
}

function removeSatellites(draft: HypotheticalDraft, ids: ReadonlySet<string>): void {
  draft.satellites = draft.satellites.filter((satellite) => !ids.has(satellite.id));
}

function removeStations(draft: HypotheticalDraft, ids: ReadonlySet<string>): void {
  draft.groundStations = draft.groundStations.filter((station) => !ids.has(station.id));
}

function normalizeRegionName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function stationMatchesRegion(station: { region?: string }, region: string): boolean {
  if (station.region === undefined) return false;
  const stationRegion = normalizeRegionName(station.region);
  if (stationRegion === normalizeRegionName(region)) return true;
  return stationRegion === normalizeRegionName(region.replace(/-/g, " "));
}

function addDemandSurgeEffect(
  draft: HypotheticalDraft,
  percentage: number,
  simulatedTimeSeconds: number,
): void {
  const surge: DemandSurgeEffect = {
    id: "hypothetical-demand-increase",
    kind: "demand-surge",
    label: "Hypothetical demand increase",
    startedAtSimSeconds: simulatedTimeSeconds,
    endsAtSimSeconds: simulatedTimeSeconds + 1,
    affectedRegions: [],
    affectedNodeKeys: [],
    allNodes: true,
    demandMultiplier: 1 + percentage / 100,
    addedDemandMbps: 0,
    startedByEventId: "intelligence-stress-test",
    source: "automatic",
  };
  draft.environmentalEffects = [...draft.environmentalEffects, surge];
}

/**
 * Apply one stress-test specification to a cloned draft. Returns applicability
 * details; the caller evaluates the draft with evaluateDraft.
 */
export function applyStressSpecToDraft(
  input: IntelligenceStateInput,
  draft: HypotheticalDraft,
  spec: StressTestSpec,
): StressDraftApplication {
  const simulatedTimeSeconds = input.simulationTimeSeconds ?? 0;
  switch (spec.kind) {
    case "remove-satellite": {
      const exists = draft.satellites.some((satellite) => satellite.id === spec.satelliteId);
      if (!exists) {
        return {
          applicable: false,
          reason: `Satellite "${spec.satelliteId}" is not present in the current state.`,
          label: `Remove satellite ${spec.satelliteId}`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "node-failure",
        };
      }
      removeSatellites(draft, new Set([spec.satelliteId]));
      return {
        applicable: true,
        reason: null,
        label: `Remove satellite ${spec.satelliteId}`,
        affectedNodeKeys: [`satellite:${spec.satelliteId}`],
        affectedLinkIds: [],
        triggerRef: { kind: "satellite", id: spec.satelliteId },
        triggerLinkId: null,
        directChangeKind: "node-failure",
      };
    }
    case "remove-ground-station": {
      const exists = draft.groundStations.some((station) => station.id === spec.groundStationId);
      if (!exists) {
        return {
          applicable: false,
          reason: `Ground station "${spec.groundStationId}" is not present in the current state.`,
          label: `Remove ground station ${spec.groundStationId}`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "node-failure",
        };
      }
      const linkIds = input.links
        .filter(
          (link) =>
            (link.source.kind === "ground-station" && link.source.id === spec.groundStationId) ||
            (link.destination.kind === "ground-station" && link.destination.id === spec.groundStationId),
        )
        .map((link) => link.id)
        .sort();
      removeStations(draft, new Set([spec.groundStationId]));
      return {
        applicable: true,
        reason: null,
        label: `Remove ground station ${spec.groundStationId}`,
        affectedNodeKeys: [`ground-station:${spec.groundStationId}`],
        affectedLinkIds: linkIds,
        triggerRef: { kind: "ground-station", id: spec.groundStationId },
        triggerLinkId: null,
        directChangeKind: "node-failure",
      };
    }
    case "fail-link": {
      const link = input.links.find((entry) => entry.id === spec.linkId);
      if (link === undefined) {
        return {
          applicable: false,
          reason: `Link "${spec.linkId}" is not present in the current state.`,
          label: `Fail link ${spec.linkId}`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "link-failure",
        };
      }
      draft.failedLinkIds = [...new Set([...draft.failedLinkIds, spec.linkId])].sort();
      return {
        applicable: true,
        reason: null,
        label: `Fail link ${spec.linkId}`,
        affectedNodeKeys: [],
        affectedLinkIds: [spec.linkId],
        triggerRef: null,
        triggerLinkId: spec.linkId,
        directChangeKind: "link-failure",
      };
    }
    case "multiple-failures": {
      const satelliteIds = [...new Set(spec.satelliteIds)].sort();
      const stationIds = [...new Set(spec.groundStationIds)].sort();
      const linkIds = [...new Set(spec.linkIds)].sort();
      const presentSatellites = new Set(draft.satellites.map((satellite) => satellite.id));
      const presentStations = new Set(draft.groundStations.map((station) => station.id));
      const presentLinks = new Set((input.links ?? []).map((link) => link.id));
      const missing = [
        ...satelliteIds.filter((id) => !presentSatellites.has(id)),
        ...stationIds.filter((id) => !presentStations.has(id)),
        ...linkIds.filter((id) => !presentLinks.has(id)),
      ];
      if (missing.length > 0) {
        return {
          applicable: false,
          reason: `Unknown or unavailable targets: ${missing.join(", ")}.`,
          label: spec.label ?? "Multiple simultaneous failures",
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "node-failure",
        };
      }
      if (satelliteIds.length + stationIds.length + linkIds.length === 0) {
        return {
          applicable: false,
          reason: "Select at least one satellite, station, or link to fail.",
          label: spec.label ?? "Multiple simultaneous failures",
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "node-failure",
        };
      }
      removeSatellites(draft, new Set(satelliteIds));
      removeStations(draft, new Set(stationIds));
      draft.failedLinkIds = [...new Set([...draft.failedLinkIds, ...linkIds])].sort();
      return {
        applicable: true,
        reason: null,
        label: spec.label ?? `${satelliteIds.length + stationIds.length} node(s) and ${linkIds.length} link(s) failed simultaneously`,
        affectedNodeKeys: [
          ...satelliteIds.map((id) => `satellite:${id}`),
          ...stationIds.map((id) => `ground-station:${id}`),
        ],
        affectedLinkIds: linkIds,
        triggerRef: null,
        triggerLinkId: null,
        directChangeKind: "node-failure",
      };
    }
    case "regional-loss": {
      const region = spec.region;
      const matchingStations = draft.groundStations.filter((station) => stationMatchesRegion(station, region));
      if (matchingStations.length === 0) {
        return {
          applicable: false,
          reason: `No ground stations are assigned to region "${region}".`,
          label: spec.label ?? `Loss of infrastructure in ${region}`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "node-failure",
        };
      }
      const ids = new Set(matchingStations.map((station) => station.id));
      removeStations(draft, ids);
      return {
        applicable: true,
        reason: null,
        label: spec.label ?? `Loss of all ground stations in ${region}`,
        affectedNodeKeys: [...ids].sort().map((id) => `ground-station:${id}`),
        affectedLinkIds: [],
        triggerRef: null,
        triggerLinkId: null,
        directChangeKind: "node-failure",
      };
    }
    case "percentage-loss": {
      const percentage = spec.percentage;
      if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) {
        return {
          applicable: false,
          reason: "Percentage loss must be greater than 0 and at most 100.",
          label: spec.label ?? `Loss of ${percentage}% of infrastructure`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "node-failure",
        };
      }
      const operationalRefs: { key: string; kind: "satellite" | "ground-station"; id: string }[] = [
        ...draft.groundStations
          .filter((station) => station.status !== "offline")
          .map((station) => ({ key: `ground-station:${station.id}`, kind: "ground-station" as const, id: station.id })),
        ...draft.satellites
          .filter((satellite) => satellite.status !== "offline")
          .map((satellite) => ({ key: `satellite:${satellite.id}`, kind: "satellite" as const, id: satellite.id })),
      ].sort((left, right) => left.key.localeCompare(right.key));
      if (operationalRefs.length === 0) {
        return {
          applicable: false,
          reason: "There is no operational infrastructure to remove.",
          label: spec.label ?? `Loss of ${percentage}% of infrastructure`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "node-failure",
        };
      }
      const count = Math.min(
        operationalRefs.length,
        Math.max(1, Math.ceil((operationalRefs.length * percentage) / 100)),
      );
      const selected = operationalRefs.slice(0, count);
      const satelliteIds = new Set(
        selected.filter((entry) => entry.kind === "satellite").map((entry) => entry.id),
      );
      const stationIds = new Set(
        selected.filter((entry) => entry.kind === "ground-station").map((entry) => entry.id),
      );
      removeSatellites(draft, satelliteIds);
      removeStations(draft, stationIds);
      return {
        applicable: true,
        reason: null,
        label:
          spec.label ??
          `Loss of ${percentage}% of operational infrastructure (${count}/${operationalRefs.length} nodes removed deterministically)`,
        affectedNodeKeys: selected.map((entry) => entry.key),
        affectedLinkIds: [],
        triggerRef: null,
        triggerLinkId: null,
        directChangeKind: "node-failure",
      };
    }
    case "capacity-reduction": {
      const percentage = spec.percentage;
      if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
        return {
          applicable: false,
          reason: "Capacity reduction must be between 0 and 100 percent.",
          label: spec.label ?? `Capacity reduction of ${percentage}%`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "capacity-reduction",
        };
      }
      const target = spec.target ?? "all";
      const factor = Math.max(0, 1 - percentage / 100);
      const affected: string[] = [];
      if (target === "all" || target === "ground-stations") {
        draft.groundStations = draft.groundStations.map((station) => {
          affected.push(`ground-station:${station.id}`);
          return { ...station, communicationCapacityMbps: Math.round(station.communicationCapacityMbps * factor * 1000) / 1000 };
        });
      }
      if (target === "all" || target === "satellites") {
        draft.satellites = draft.satellites.map((satellite) => {
          affected.push(`satellite:${satellite.id}`);
          return {
            ...satellite,
            communicationCapacityMbps: Math.round(satellite.communicationCapacityMbps * factor * 1000) / 1000,
          };
        });
      }
      return {
        applicable: affected.length > 0 && percentage > 0,
        reason: percentage <= 0 ? "Capacity reduction must be greater than zero." : affected.length === 0 ? "No matching nodes." : null,
        label: spec.label ?? `${percentage}% capacity reduction on ${target === "all" ? "all nodes" : target.replace("-", " ")}`,
        affectedNodeKeys: affected.sort(),
        affectedLinkIds: [],
        triggerRef: null,
        triggerLinkId: null,
        directChangeKind: "capacity-reduction",
      };
    }
    case "demand-increase": {
      const percentage = spec.percentage;
      if (!Number.isFinite(percentage) || percentage <= 0) {
        return {
          applicable: false,
          reason: "Demand increase must be greater than zero.",
          label: spec.label ?? `Demand increase of ${percentage}%`,
          affectedNodeKeys: [],
          affectedLinkIds: [],
          triggerRef: null,
          triggerLinkId: null,
          directChangeKind: "demand-increase",
        };
      }
      addDemandSurgeEffect(draft, percentage, simulatedTimeSeconds);
      return {
        applicable: true,
        reason: null,
        label: spec.label ?? `Network-wide offered demand ×${(1 + percentage / 100).toFixed(2)}`,
        affectedNodeKeys: [
          ...draft.groundStations.map((station) => `ground-station:${station.id}`),
          ...draft.satellites.map((satellite) => `satellite:${satellite.id}`),
        ],
        affectedLinkIds: [],
        triggerRef: null,
        triggerLinkId: null,
        directChangeKind: "demand-increase",
      };
    }
  }
}

export function stressSpecId(spec: StressTestSpec, index: number): string {
  if (spec.id !== undefined && spec.id.trim().length > 0) return spec.id;
  switch (spec.kind) {
    case "remove-satellite":
      return `remove-satellite-${spec.satelliteId}`;
    case "remove-ground-station":
      return `remove-ground-station-${spec.groundStationId}`;
    case "fail-link":
      return `fail-link-${spec.linkId}`;
    case "multiple-failures":
      return `multiple-failures-${[
        ...spec.satelliteIds,
        ...spec.groundStationIds,
        ...spec.linkIds,
      ].sort().join("+") || "empty"}`;
    case "regional-loss":
      return `regional-loss-${spec.region}`;
    case "percentage-loss":
      return `percentage-loss-${spec.percentage}`;
    case "capacity-reduction":
      return `capacity-reduction-${spec.target ?? "all"}-${spec.percentage}`;
    case "demand-increase":
      return `demand-increase-${spec.percentage}`;
    default:
      return `stress-test-${index}`;
  }
}

export function stressSpecLabel(
  state: IntelligenceStateInput,
  spec: StressTestSpec,
): string {
  const satelliteName = (id: string) =>
    state.satellites.find((satellite) => satellite.id === id)?.name ?? id;
  const stationName = (id: string) =>
    state.groundStations.find((station) => station.id === id)?.name ?? id;
  switch (spec.kind) {
    case "remove-satellite":
      return `Remove satellite ${satelliteName(spec.satelliteId)}`;
    case "remove-ground-station":
      return `Remove ground station ${stationName(spec.groundStationId)}`;
    case "fail-link":
      return `Fail communication link ${spec.linkId}`;
    case "multiple-failures":
      return (
        spec.label ??
        `Simultaneous failure: ${[
          ...spec.satelliteIds.map((id) => `satellite ${satelliteName(id)}`),
          ...spec.groundStationIds.map((id) => `station ${stationName(id)}`),
          ...spec.linkIds.map((id) => `link ${id}`),
        ].join(", ") || "no targets"}`
      );
    case "regional-loss":
      return spec.label ?? `Loss of ground infrastructure in ${spec.region}`;
    case "percentage-loss":
      return spec.label ?? `Loss of ${spec.percentage}% of operational infrastructure`;
    case "capacity-reduction":
      return (
        spec.label ??
        `Reduce capacity by ${spec.percentage}% on ${
          spec.target === "ground-stations"
            ? "ground stations"
            : spec.target === "satellites"
              ? "satellites"
              : "all nodes"
        }`
      );
    case "demand-increase":
      return spec.label ?? `Increase offered demand by ${spec.percentage}%`;
  }
}

export function approxEqual(left: number, right: number): boolean {
  return Math.abs(left - right) <= F;
}

