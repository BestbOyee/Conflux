/**
 * Save/load conversion between the running simulation and the existing
 * versioned SavedScenario storage format (conflux.scenarios.v1).
 *
 * Saved scenarios store initial definitions only, matching the existing
 * storage contract. They never overwrite registry scenarios or saved designs.
 */

import { DEFAULT_INFRASTRUCTURE_BUDGET } from "@/lib/simulation/analysis/configuration";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import type { InfrastructureConfiguration } from "@/types/analysis";
import type { SavedScenario, ScenarioDefinition } from "@/types/scenarios";
import type { SimulationState } from "@/types/simulation";
import type { GroundStation, Satellite, SatelliteDefinition } from "@/types/space";

function satelliteDefinitionFromRuntime(satellite: Satellite): SatelliteDefinition {
  return {
    id: satellite.id,
    name: satellite.name,
    category: satellite.category,
    orbit: { ...satellite.orbit },
    communicationRangeMeters: satellite.communicationRangeMeters,
    communicationCapacityMbps: satellite.communicationCapacityMbps,
    powerCapacityWh: satellite.powerCapacityWh,
    powerConsumptionRateWatts: satellite.powerConsumptionRateWatts,
    powerGenerationRateWatts: satellite.powerGenerationRateWatts,
    operationalPowerThresholdWh: satellite.operationalPowerThresholdWh,
  };
}

function groundStationDefinitionFromRuntime(station: GroundStation): GroundStation {
  return {
    ...station,
    visibleSatelliteIds: [],
    activeLinkIds: [],
  };
}

/** Build a SavedScenario snapshot from the active simulation and clock. */
export function savedScenarioFromSimulation(input: {
  scenario: ScenarioDefinition;
  state: SimulationState;
  epochUnixSeconds: number;
  fixedStepSeconds: number;
  nowUnixMs?: number;
}): SavedScenario {
  const nowMs = input.nowUnixMs ?? Date.now();
  const id = `saved-${input.scenario.id}-${nowMs.toString(36)}`;
  return {
    id,
    name: `${input.scenario.name} (saved)`,
    description: `Saved from the Simulation environment at ${new Date(nowMs).toISOString()}.`,
    createdAtIso: new Date(nowMs).toISOString(),
    simulationConfig: createSimulationConfig({
      scenarioId: id,
      epochUnixSeconds: input.epochUnixSeconds,
      fixedStepSeconds: input.fixedStepSeconds,
      initialSpeedMultiplier: 1,
    }),
    satellites: input.state.satellites.map(satelliteDefinitionFromRuntime),
    groundStations: input.state.groundStations.map(groundStationDefinitionFromRuntime),
  };
}

/**
 * Build an editable InfrastructureConfiguration from a live runtime snapshot.
 * Used by Digital Twin -> Simulation transitions; definitions are copied so
 * the source state is never mutated.
 */
export function configurationFromRuntimeState(input: {
  id: string;
  name: string;
  description: string;
  state: SimulationState;
  epochUnixSeconds: number;
  interSatelliteLinksEnabled?: boolean;
  networkUpdateIntervalSeconds?: number;
  budget?: InfrastructureConfiguration["budget"];
}): InfrastructureConfiguration {
  return {
    id: input.id,
    name: input.name,
    description: input.description,
    epochUnixSeconds: input.epochUnixSeconds,
    satellites: input.state.satellites.map(satelliteDefinitionFromRuntime),
    groundStations: input.state.groundStations.map(groundStationDefinitionFromRuntime),
    interSatelliteLinksEnabled: input.interSatelliteLinksEnabled ?? false,
    networkUpdateIntervalSeconds: input.networkUpdateIntervalSeconds ?? 1,
    demandByNodeKey: { ...input.state.demandByNodeKey },
    failedLinkIds: [...input.state.failedLinkIds],
    budget: input.budget ?? { ...DEFAULT_INFRASTRUCTURE_BUDGET },
  };
}

/** Convert a saved scenario into an editable working-scenario configuration. */
export function configurationFromSavedScenario(saved: SavedScenario): InfrastructureConfiguration {
  return {
    id: `saved:${saved.id}`,
    name: saved.name,
    description: saved.description,
    epochUnixSeconds: saved.simulationConfig.epochUnixSeconds,
    satellites: saved.satellites.map((satellite) => ({ ...satellite, orbit: { ...satellite.orbit } })),
    groundStations: saved.groundStations.map((station) => ({
      ...station,
      visibleSatelliteIds: [],
      activeLinkIds: [],
    })),
    interSatelliteLinksEnabled: false,
    networkUpdateIntervalSeconds: 1,
    demandByNodeKey: {},
    failedLinkIds: [],
    budget: { ...DEFAULT_INFRASTRUCTURE_BUDGET },
  };
}
