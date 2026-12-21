# CONFLUX Development Roadmap

Last updated: 2026-12-20 (Phase 4 complete).

The roadmap follows the phase order defined for the project. A phase is complete
only when its behavior is implemented, tested, documented, and runnable.

## Status overview

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Architecture and foundation | **Complete** |
| 2 | Orbital mechanics | **Complete** |
| 3 | Infrastructure and network | **Complete** |
| 4 | Disruptions and failures | **Complete** |
| 5 | Resilience, analytics, experiments | Next |
| 6 | Refinement and hardening | Planned |

## Phase 1 — Architecture and foundation (complete)

Completed:

- [x] Next.js 16.5 (App Router, Turbopack), React 19.3, TypeScript 5.9 strict
  (`strict`, `noUncheckedIndexedAccess`), Tailwind CSS v4, ESLint 10.
- [x] Dependencies installed: Three.js, React Three Fiber, Drei, Zustand,
  Lucide, Recharts (reserved for Phase 5 analytics); dev: Vitest 5, Testing
  Library, jsdom.
- [x] Modular directory structure with simulation logic isolated from React,
  Zustand, and Three.js.
- [x] Domain types: `Satellite`, `SatelliteDefinition`, `OrbitalElements`,
  `GroundStation`, `CommunicationLink`, `SimulationState`, `SimulationConfig`,
  `SimulationMetrics`, `ActiveDisruption`, typed `SimulationEvent` union,
  `SavedScenario`.
- [x] Core engine contracts: `SimulationEngine`, `SimulationEventOutcome`,
  `SimulationConfig` validation, empty-state factory.
- [x] Deterministic `SimulationClock`: start/pause/reset, speed control, manual
  step, accumulator, delta clamp, step cap with backlog, snapshots.
- [x] Earth coordinate conventions in code: spherical geodetic → ECEF → ECI →
  Three.js scene; GMST rotation model; documented units and conventions.
- [x] Interactive 3D Earth: R3F Canvas, OrbitControls, local NASA-derived
  textures, day/night/cloud/atmosphere rendering, seeded star field. Earth
  orientation is computed from GMST(simulated UTC).
- [x] Application shell: sidebar, header with live simulated UTC, mobile drawer,
  responsive workspace; root route redirects to `/simulation`.
- [x] Simulation workspace: viewport overlays, start/pause/step/reset, speed
  presets, auto-rescaling T+ timeline, status readout, infrastructure panel.
- [x] Zustand stores without physics: `simulationStore`, `interfaceStore`,
  `scenarioStore`.
- [x] Storage abstraction: `StorageAdapter`, localStorage/memory adapters,
  versioned scenario storage with failure handling.
- [x] Documentation: `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`,
  `docs/SIMULATION_MODELS.md`, `docs/DEVELOPMENT_ROADMAP.md`,
  `docs/DECISIONS.md`, Earth texture attribution.
- [x] Experiments and Analytics routes show explicit "scheduled for Phase 5"
  notices with no placeholder data.

## Phase 2 — Orbital mechanics (complete)

Goal: real satellite states driven by a two-body model and time controls that
work end to end.

Completed:

- [x] `lib/simulation/space/orbitalMechanics.ts`: circular two-body propagation
  (`T = 2π sqrt(r³/μ)`, `n = sqrt(μ/r³)`, `v = sqrt(μ/r)`), ECI position and
  velocity from Keplerian elements (`Rz(RAAN) · Rx(i)` with argument of
  latitude), altitude ↔ orbital-radius conversion
  (`altitudeToOrbitalRadiusMeters`, `orbitalRadiusToAltitudeMeters`), validated
  orbit configuration (`createConfiguredCircularOrbit`, altitude 160–100,000 km,
  inclination 0–180°, normalized RAAN and mean anomaly), elliptical orbits
  rejected with a clear `RangeError`, circular path sampling, and
  `getCircularOrbitPlaneKey`.
- [x] `eciToGeodetic` in `coordinateTransforms.ts` (sub-satellite latitude,
  longitude, altitude) with pole handling aligned with `ecefToGeodetic`.
- [x] `lib/simulation/shared/random.ts`: deterministic seeded PRNG (mulberry32),
  also reused by the star field.
- [x] `lib/scenarios/demonstrationConstellation.ts`: seeded (default `20260101`)
  12-satellite, 3-plane demonstration constellation, 4 per plane. Planes differ
  in altitude (1,200/700/1,800 km), inclination (53°/98°/28.5°), RAAN
  (15°/75°/135°), and category (communication/earth observation/weather), so
  periods and rendered shells differ. Clearly labeled as a demonstration, not a
  predefined experiment.
- [x] `lib/simulation/space/SpaceSimulationEngine.ts`: `createSpaceInitialState`,
  analytic per-step propagation, immutable snapshots, `SATELLITE_DISABLED`,
  `SATELLITE_ENABLED`, `ORBIT_MODIFIED`, disruption records, and explicit
  rejection with reason for invalid or not-yet-supported events.
- [x] `lib/simulation/core/SimulationOrchestrator.ts`: drives N engine steps from
  `SimulationClock.advance`, throttles snapshots (100 ms), supports manual step,
  reset, event dispatch, and overlays clock fields on engine state.
- [x] `store/simulationStore.ts`: owns clock, orchestrator, and space engine
  loaded with the demonstration constellation; deterministic event ids
  (`evt-0001` sequence reset on Reset); 10 Hz publish plus immediate explicit
  actions; `modifyOrbit` dispatches validated `ORBIT_MODIFIED` events.
- [x] `types/scenarios.ts`: `ScenarioDefinition` for code-defined scenarios.
- [x] 3D rendering: `SatelliteLayer` (satellites coloured by category + one
  deduplicated track per plane), `Satellite` (per-frame propagation from orbital
  elements, pointer selection, selection halo, dimmed offline state),
  `OrbitalPath` (line loop sampled from the orbital model), `satelliteVisuals`
  (category/plane colours and labels). Camera pulled back to fit the largest
  ring.
- [x] UI: constellation list with category legend, `SatelliteInspector` (live
  altitude, speed, sub-satellite latitude/longitude, orbital period,
  inclination, RAAN, orbital plane, eccentricity, ECI position, status badge,
  Disable/Enable event buttons), `OrbitEditor` (altitude, inclination, RAAN,
  and mean anomaly inputs with validation and an ORBIT_MODIFIED event), updated
  counts, reference-frame rows, Phase 2 labels, app copy.
- [x] Tests: added `tests/orbitalMechanics.test.ts`,
  `tests/spaceSimulationEngine.test.ts`, `tests/simulationOrchestrator.test.ts`,
  `tests/demonstrationConstellation.test.ts`; extended
  `tests/coordinateTransforms.test.ts` with `eciToGeodetic`. Later added
  altitude-conversion and orbit-configuration tests and updated the
  demonstration scenario tests. **8 files, 109 tests pass.**
- [x] Verified: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`;
  headless browser check of 12 satellites and 3 rings, clock Start/speed/Reset/
  Step, satellite selection from list and 3D canvas, drag not clearing
  selection, empty click clearing selection, Disable/Enable with disruption
  count and dimmed marker, Reset restoring operational state, and scheduled
  pages with no console errors (only an upstream React Three Fiber `THREE.Clock`
  deprecation warning). Later re-verified with the varied planes and category
  legend: orbit editing (altitude, inclination, RAAN, mean anomaly) updates the
  inspector, period, position, ring, and plane count; an invalid altitude shows
  an alert and leaves state unchanged; Revert and Reset restore values; mobile
  layout has no horizontal overflow.
- [x] Documentation updated: `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`,
  `docs/SIMULATION_MODELS.md`, `docs/DECISIONS.md` (ADR-013 to ADR-016).

Deferred by design (do not treat as bugs):

- Elliptical orbits (Kepler solver) and orbital perturbations (drag, J2,
  third-body). Only circular two-body orbits are supported.
- Ground stations, visibility, links, network graph, coverage, and metrics were
  not simulated or rendered in Phase 2; ground stations, visibility, links,
  network graph, and network metrics are implemented in Phase 3. Coverage remains
  planned.
- Events other than the three satellite/orbit events are rejected with a clear
  reason.
- Earth is spherical; scene sunlight is illustrative; marker/ring colors are
  presentation only.

## Phase 3 — Infrastructure and network (complete)

Goal: ground stations, geometry-based visibility, and a dynamic communication
network graph driven by simulation time and events.

Completed:

- [x] `types/space.ts`, `types/network.ts`, `types/simulation.ts`,
  `types/scenarios.ts`: ground-station metadata/runtime lists and edit changes,
  network configuration, link distance/elevation/demand/remaining capacity,
  Phase 3 `SimulationMetrics`, ground-station event payloads, scenario network
  settings and investigation questions.
- [x] `lib/simulation/space/groundStations.ts`: validated station builder/edits
  (`createConfiguredGroundStation`, `applyGroundStationChanges`), deterministic
  custom ids, geodetic → ECEF/ECI positions and local upward vector through the
  shared transforms (Earth rotation via GMST).
- [x] `lib/simulation/space/visibility.ts`: satellite-ground visibility
  (operational status, local horizon, minimum elevation, range from both
  endpoints, segment-sphere Earth obstruction, explicit statuses/reasons),
  satellite-satellite visibility using the same ECI geometry and test, and
  exported obstruction helpers for grazing tests.
- [x] `lib/simulation/network/communicationGraph.ts`: pure reusable graph with
  node/edge add/remove, lookup, neighbors/degree, BFS connected components,
  reachability, reachable stations/satellites, connectivity checks, and
  latency-weighted Dijkstra shortest paths.
- [x] `lib/simulation/network/capacity.ts`: simplified link capacity =
  min(endpoint capacities), deterministic offered-demand allocation (120 Mbps
  sat-ground, 30 Mbps inter-sat), remaining node capacity constraints,
  utilization, remaining capacity, speed-of-light one-way latency.
- [x] `lib/simulation/network/networkModel.ts`: pair evaluation, active link
  construction, station visible/active lists, capacity allocation, graph
  analysis (components, isolated nodes, degrees, reachability), satellite
  connectivity summary, and all Phase 3 network metrics.
- [x] `lib/simulation/space/SpaceSimulationEngine.ts`: network rebuild on
  initialization/reset, on configured simulated interval (default 1 s), and
  immediately after accepted events. Supported events now include
  `GROUND_STATION_DISABLED`, `GROUND_STATION_ENABLED`,
  `GROUND_STATION_ADDED`, `GROUND_STATION_MODIFIED`, and
  `GROUND_STATION_REMOVED` in addition to the Phase 2 satellite/orbit events.
  Disruption records cover disabled satellites and stations; rejected events
  leave state unchanged.
- [x] `lib/scenarios/globalGroundNetwork.ts` and `scenarioRegistry.ts`: **The
  Global Ground Network** scenario (12 satellites, 6 regional stations,
  satellite-to-ground + inter-satellite links, 1 s rebuild interval, five
  investigation questions) and selectable Demonstration Constellation.
- [x] `store/simulationStore.ts`: defaults to the Global Ground Network;
  `loadScenario` rebuilds clock/orchestrator/engine; event actions for station
  add/edit/disable/enable/remove with deterministic event ids.
- [x] 3D rendering: `GroundStationLayer`/`GroundStationMarker` (pink diamond
  markers positioned per frame through geodetic → ECI → scene with GMST),
  `CommunicationLinkLayer`/`CommunicationLink` (only active engine links; cyan
  satellite-ground and amber inter-satellite straight tubes; endpoints tracked
  per frame; selected-node incident links highlighted, others dimmed), viewport
  legend, camera framing retained.
- [x] UI: `GroundStationInspector` (coordinates, elevation, region/country,
  status, minimum elevation, range, capacity, visible satellites, active links,
  edit, disable/enable, remove confirmation), `GroundStationManager` (list all +
  add), `GroundStationForm` (validated fields with inline errors and shared edit
  form), `NetworkInspector` (all metrics, connectivity status, active
  connections, components, isolated infrastructure, node degrees),
  `SatelliteInspector` network section (status, visible stations, active links,
  connected satellites), scenario selector with investigation prompts, updated
  Phase 3 labels/copy.
- [x] Tests: added `tests/groundStations.test.ts` (11),
  `tests/visibility.test.ts` (18), `tests/communicationGraph.test.ts` (7),
  `tests/networkIntegration.test.ts` (19); updated old unsupported-event test.
  **12 files, 164 tests pass.**
- [x] Verified: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`;
  headless browser checks with WebGL: 12 satellites, 6 regional station markers,
  3 initial active links (1 sat-ground + 2 inter-sat) with no console errors
  beyond the upstream THREE.Clock warning; station selection shows coordinates,
  visible satellites and active links; disabling/enabling Tokyo changes active
  links 3→2→3, disruptions 0→1→0, components 15→16→15, reachable stations 1→0→1;
  editing minimum elevation to 89° removes its link and restoring 10° restores
  it; latitude 95° shows an inline validation alert and leaves state unchanged;
  adding a station at Tokyo coordinates raises stations 6→7 and links 3→4, and
  confirmed removal restores 6/3; satellite AURORA-10 inspector shows
  "Connected to the ground network", Tokyo, AURORA-07, and 2 active links; a
  300× run over ~58 simulated minutes showed active links changing across
  [1,2,3,4,5,6,7,8,9] (31 transitions), components changing across 9 values, and
  every sample satisfying active = sat-ground + inter-sat; mobile 390 px has no
  horizontal overflow.
- [x] Documentation updated: `AGENTS.md`, `README.md`,
  `docs/ARCHITECTURE.md`, `docs/SIMULATION_MODELS.md`,
  `docs/DEVELOPMENT_ROADMAP.md`, `docs/DECISIONS.md` (ADR-019 to ADR-021).

Deferred / unfinished by design:

- Detailed antenna patterns, RF link budgets, interference, and measured
  bandwidth (only simplified Mbps capacity/demand is modeled).
- Routing/flow optimization, congestion dynamics, resilience score, coverage
  grids, and bottleneck analytics (Phase 5).
- Communication link failure, power depletion, demand-change events, disruption
  history/end records, and cascading failures (Phase 4).
- Elliptical orbits and perturbations remain unsupported.
- Scenario persistence UI is still not wired into the workspace (Phase 5).

## Phase 4 — Disruptions and failures (complete)

Goal: grounded disruptions, explained cascading consequences, restoration, and
before/after analysis on top of the existing event/network architecture.

Completed:

- [x] Formal typed event system: discriminated `SimulationEvent` union with id,
  type, simulation timestamp, target payload, source (`user`/`scenario`/
  `automatic`), optional description. Central payload validation
  (`failures/eventValidation.ts`), envelope guards, duplicate-id rejection, and
  deterministic automatic ids.
- [x] Supported events: satellite disable/restore, station disable/restore,
  communication failure/restore, `POWER_DEPLETED`, `POWER_RESTORED`,
  `SATELLITE_POWER_CHANGED`, `DEMAND_CHANGED`, `ORBIT_MODIFIED`, and station
  add/modify/remove.
- [x] Communication link failures persist in `failedLinkIds`; failed links are
  marked `failed`, excluded from graph edges, and never recreated by visibility
  rebuilds until explicitly restored. Restoration uses current visibility and
  endpoint availability.
- [x] Simplified deterministic power model: capacity, current energy,
  consumption/generation watts, operational threshold. Simulation-time battery
  stepping, automatic `POWER_DEPLETED` below threshold, manual battery changes,
  power restoration, and `SATELLITE_ENABLED` guard while power-depleted.
- [x] Demand and capacity model: per-node explicit demand overrides (Mbps),
  default link demand, `offeredDemandMbps`, local link allocation,
  `unservedDemandMbps`, remaining capacity, utilization, overloaded link and
  node counts. Demand overload does not auto-fail unrelated infrastructure.
- [x] Cascading processor: apply → rebuild network → evaluate modeled
  dependencies → queue legitimate automatic events → repeat to empty queue or
  `MAX_CASCADE_ITERATIONS` (16). Causal ids (`causedByEventId`, `causeEventId`),
  direct vs indirect distinction, no duplicate event processing.
- [x] Chronological deterministic `eventHistory` with source badges, direct
  effects, explained consequences, affected nodes/links; baseline/current
  comparison with zero-denominator handling; reset to scenario initial state;
  pure hypothetical single-node removal analysis.
- [x] Three registered experiments in `lib/scenarios/disruptionExperiments.ts`:
  A — The Missing Satellite, B — The Ground Network Blackout, C — The Capacity
  Crisis (400 Mbps stations, 200 Mbps initial demand on initially linked
  satellites). Objective, completion criteria, concepts, and investigation
  prompts are shown in the workspace Experiment guide.
- [x] UI: `DisruptionPanel`, `EventHistory`, `DisruptionAnalysis`,
  `LinkInspector`; updated `InfrastructurePanel`, `NetworkInspector`,
  `SatelliteInspector`; clickable active/failed link rows; scenario experiment
  guide; updated `/experiments` and `/analytics` copy to reflect Phase 4.
- [x] 3D visualization: clickable active/failed links, failed links red, latest
  event affected nodes/links orange highlight (toggleable), degraded/offline
  styling, selection/dimming, legend updates, updated aria label.
- [x] Tests: added `tests/phase4Fixtures.ts`, `tests/eventSystem.test.ts` (7),
  `tests/disruptions.test.ts` (20), `tests/cascades.test.ts` (8); updated old
  fixtures/assertions. **15 files, 199 tests pass.**
- [x] Verified: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`,
  headless browser checks with WebGL for disruptions, restoration, cascades,
  experiments, before/after analysis, link inspector, affected highlighting,
  mobile overflow, and console output.
- [x] Documentation updated: `AGENTS.md`, `README.md`,
  `docs/ARCHITECTURE.md`, `docs/SIMULATION_MODELS.md`,
  `docs/DEVELOPMENT_ROADMAP.md`, `docs/DECISIONS.md` (ADR-022+).

Unfinished / limitations (by design for Phase 5+):

- No event replay engine (history is deterministic and ordered, but replay is
  not yet implemented); no automatic recovery/optimization strategies.
- Demand allocation is local to links; no routing across multiple paths,
  queuing/congestion dynamics, or overload-triggered secondary failures.
- Power subsystem is simplified; no eclipse, solar panel, or thermal model.
- No separate recovery-process state; restoration is immediate at current
  visibility/endpoint conditions.
- Timeline event markers, coverage grids, resilience scoring, bottleneck
  analytics, Scenario Lab extension UI, and Recharts analytics pages remain
  Phase 5 work.

## Phase 5 — Resilience, analytics, and experiments

1. Coverage model: target-area grid sampling from satellite footprints with
   explicit coverage assumptions; coverage fraction and gap visualization.
2. Resilience and performance analytics with transparent formulas; graph-based
   bottleneck detection and a documented resilience score.
3. Capacity-aware routing/flow and congestion dynamics; overload policies beyond
   the Phase 4 local allocation model.
4. Resilience optimization and recovery strategies across disruptions (no
   automatic strategy is implemented in Phase 4).
5. Scenario Lab extension UI, budget tracking, saved custom designs through
   `scenarioStorage`, and Analytics page charts driven by real metrics; replace
   the scheduled `/analytics` `ModuleNotice`.

## Phase 6 — Refinement and hardening

1. Visual polish guided by real usage; accessibility review (keyboard, focus,
   reduced motion, screen-reader labels).
2. Responsive refinements for mobile.
3. Performance profiling: large constellations, coverage grids, React render
   counts; introduce a Web Worker only if measurements require it.
4. User guidance: experiment instructions, onboarding hints, model explanations
   in the interface.
5. Expand tests (component tests with React Testing Library, engine scenarios,
   determinism/golden tests).
6. Final documentation pass and deployment checks on Vercel.

## Working agreements

- Do not skip phases. A later UI must not display data that no model computes.
- Every phase ends with green `typecheck`, `lint`, `test`, and `build`.
- Update this roadmap, `docs/SIMULATION_MODELS.md`, and `docs/DECISIONS.md` in
  the same change as the implementation.
