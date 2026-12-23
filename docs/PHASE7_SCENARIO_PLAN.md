# Phase 7 — Advanced Scenarios and Complex Disruptions: Implementation Plan

> Status: implemented (2026-12-22). See `docs/SCENARIOS.md` for the scenario and
> evaluation reference and `docs/DEVELOPMENT_ROADMAP.md` for the completed list.

## 1. Audit summary

Existing systems reused as-is:

- Deterministic fixed-step `SimulationClock` and `SimulationOrchestrator`.
- `SpaceSimulationEngine` stepping, orbit propagation, visibility rules, network rebuilds, power model, typed event queue, cascade processor, event history, baseline capture.
- `computeNetwork`, `allocateLinkCapacities`, graph algorithms, resilience/bottleneck/comparison evaluation.
- Scenario registry (`lib/scenarios/scenarioRegistry.ts`) and `ScenarioDefinition`.
- Presentation layer, progressive disclosure (`Collapsible`), layer preferences, Academy explanations.

Missing capabilities to add:

1. Time-scheduled scenario progression with dependencies and deterministic event ids.
2. Environmental effects held in simulation state: space weather, communication interference, regional demand surge.
3. Link capacity degradation / temporary unavailability and demand modifiers in the existing network model.
4. Space-weather power modifiers and temporary `degraded` status with automatic recovery.
5. Scenario objectives, failure conditions, run observations, results summary.
6. Orbital congestion assessment (count/density indicators, explicitly not collision probability).
7. Scenario timeline (event/schedule history, no fake scrubbing).
8. Optional 3D layers for environmental effects, congested regions, disconnected components, degraded coverage.
9. Scenario panel, intervention shortcuts, congestion controls, and Academy explanations.

## 2. Architecture

### Types

- `types/environment.ts`: environmental effect records, orbital congestion configuration and assessment types.
- `types/simulation.ts`: new event payloads, `environmentalEffects`, `scenarioRun`, scenario schedule/run types, extra link metrics.
- `types/network.ts`: optional degraded/temporary fields on `CommunicationLink`.
- `types/scenarios.ts`: `advancedScenario` metadata and build options.
- `types/interface.ts`: new presentation layers and congestion threshold overrides.

### Pure simulation modules

- `lib/simulation/environment/effects.ts`: matching and aggregation of weather, interference, and surge parameters for satellites, stations, and links.
- `lib/simulation/environment/orbitalCongestion.ts`: altitude-shell density and plane occupancy indicators. No collision probability.
- `lib/simulation/environment/scenarioRun.ts`: scenario run factory, schedule/dependency resolution, observation tracking, validation.
- `lib/simulation/failures/power.ts`: add optional effective-rate stepping used by the engine.
- `lib/simulation/network/networkModel.ts` and `capacity.ts`: apply effective satellite capacity, interference capacity/unavailability, and demand surge modifiers inside the existing network calculation.
- `lib/simulation/space/SpaceSimulationEngine.ts`: apply new events, process due scheduled events and effect expiries by simulated time, complete scenarios, track observations and recovery.

### Scenarios and evaluation

- `lib/scenarios/advancedScenarios.ts`: four registered scenarios built on the existing Global Ground Network, event system, and (for congestion) configurable deterministic constellations.
- `lib/scenarios/scenarioEvaluation.ts`: objective evaluation against existing metrics + congestion indicators, results summary, phase comparison using baseline/observation/final metrics, bottleneck reuse.
- `lib/scenarios/guidedExperiments.ts`: four guided entries referencing the advanced scenario ids; progress derives from the real scenario objectives.

### Interface

- `components/scenarios/ScenarioPanel.tsx`: briefing, live objectives, active effects, interventions, timeline, results, congestion controls.
- `components/scenarios/ScenarioTimeline.tsx`: combined scenario schedule/history view with explicit note that scrubbing is not supported.
- `components/scenarios/CongestionOverview.tsx`: density indicators and user thresholds.
- 3D additions: optional `environmentalEffects`, `disconnectedComponents`, `degradedCoverageAreas`, `congestedOrbitalRegions` layers; degraded/temporary link styling.
- `InfrastructurePanel`, `ExperimentCatalog`, `LayerControls`, `SimulationViewport` legend, `explanationRegistry`.

### Tests

- `tests/environmentEffects.test.ts`: power degradation/recovery, link degradation/unavailability, demand surge, congestion indicators, validation.
- `tests/advancedScenarios.test.ts`: registry, schedule ordering/dependencies, determinism, four scenarios through completion, objectives/results, interventions, comparison, scenario isolation.
