# CONFLUX Development Roadmap

Last updated: 2026-12-25 (Phase 16 complete).

The roadmap follows the phase order defined for the project. A phase is complete
only when its behavior is implemented, tested, documented, and runnable.

## Status overview

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Architecture and foundation | **Complete** |
| 2 | Orbital mechanics | **Complete** |
| 3 | Infrastructure and network | **Complete** |
| 4 | Disruptions and failures | **Complete** |
| 5 | Resilience, analytics, experiments | **Complete** |
| 6 | Interface refinement, 3D visualization, UX | **Complete** |
| 6+ | CONFLUX Academy and UX simplification | **Complete** |
| 7 | Advanced scenarios and complex disruptions | **Complete** |
| 8 | Advanced systems intelligence, dependency analysis, predictive vulnerability assessment | **Complete** |
| 9 | Engineering Design Laboratory, custom constellation builder, infrastructure design optimization | **Complete** |
| 11 | Space infrastructure operations, mission planning, dynamic resource management, guided operations challenges | **Complete** |
| 12 | Real-world space data integration, satellite tracking, pass prediction, comparison, Digital Twin | **Complete** |
| 13 | Space sustainability, orbital debris, conjunction analysis, avoidance lab, long-term modeling | **Complete** |
| 14 | Autonomous space systems, multi-agent coordination, intelligent mission control, decision policies, human oversight | **Complete** |
| 15 | Unified platform architecture and workspace consolidation: four environments, landing screen, contextual inspectors, cross-environment transitions | **Complete** |
| 16 | High-fidelity Earth rendering, geographic detail, and advanced planetary visualization: quality-tiered textures, terrain, atmosphere, clouds, day/night, Natural Earth geography, visualization modes, camera/search, infrastructure readability | **Complete** |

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
  (`T = 2π√r³ ÷ √μ`, `n = √μ ÷ √r³`, `v = √μ ÷ √r`), ECI position and
  velocity from Keplerian elements rotated by RAAN and inclination with
  argument of latitude, altitude ↔ orbital-radius conversion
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
  smaller endpoint capacity, deterministic offered-demand allocation (120 Mbps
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

## Phase 5 — Resilience, analytics, and experiments (complete)

Completed:

- [x] Pure resilience analysis module (`lib/simulation/analysis/**`, types in
  `types/analysis.ts`): separate availability, connectivity, capacity/demand, and
  geographic coverage dimensions; explicit `null` for missing/zero-denominator
  metrics; composite score `R = 100 × Σ wᵢxᵢ`, where xᵢ are availability,
  connectivity, coverage, and demand served, with 0.25 neutral default weights,
  validation, proportional normalization, and visible component contributions;
  separate baseline-relative performance
  `P = served demand after ÷ baseline served demand` with explicit zero-baseline
  handling.
- [x] Geographic coverage sampling on a deterministic lat/lon grid with explicit
  minimum elevation and spherical line-of-sight via
  `evaluateGeodeticPointVisibility`; geometric, operational, and
  ground-network-access definitions; Global, regional, and custom target areas;
  documented grid-spacing limitations.
- [x] Bottleneck analysis: Tarjan articulation points, single-node hypothetical
  removal on isolated copies (no mutation/no events), transparent criticality
  ranking formula with exposed components, overloaded/near-capacity links,
  high-utilization stations, constrained satellites, and 3D highlight buttons.
- [x] Network optimization engine independent of React/stores: immutable cloned
  configurations, simulated relative cost/budget model (satellite 100, station
  60, capacity upgrade 10 per 100 Mbps above reference), six objectives,
  structural/budget/count/coverage/connectivity/demand/post-disruption
  constraints, candidate satellites/stations/orbit changes/capacity/demand,
  deterministic greedy local search, limits, explicit no-feasible reporting,
  and best-found-not-global labeling. Runs in a Web Worker with a 15 s UI cap.
- [x] Disruption-based resilience testing using existing typed Phase 4 events and
  inverse-event restoration on isolated engines: single/multiple satellite,
  ground station, link, capacity overload, and combined tests; before/after/
  restored assessments; repeatable across configurations.
- [x] Scenario comparison at a shared absolute epoch and identical sample times,
  weights, coverage options, and disruption tests; metric table, Recharts bar
  and line charts, configuration differences, repeatable disruption results,
  and honest missing-metric handling.
- [x] Multi-time evaluation: configurable observation window and sampling
  interval; average/minimum coverage and connectivity metrics; full-connectivity
  fraction; outage intervals, total outage duration, and maximum uninterrupted
  outage duration; deterministic and explicitly sampling-resolution dependent.
- [x] Analytics workspace (`/analytics`) with Overview, Bottlenecks, Optimize,
  My Design, Compare, and Time Series tabs; weights/coverage controls; 3D
  highlight/preview integration and workspace state preserved across navigation.
- [x] Experiment D — Design a Resilient Constellation registered with an
  8-satellite/4-station baseline, 1,400 simulated budget, coverage/connectivity/
  disruption targets, candidate additions/orbit adjustments, interactive design
  evaluation, optimizer recommendation, and same-condition comparison.
- [x] Scenario Lab page updated to list all four experiments with open buttons;
  navigation/header/sidebar/version updated to Phase 5 / v0.5.0.
- [x] Tests: added `tests/phase5Fixtures.ts`, `tests/resilience.test.ts` (13),
  `tests/bottlenecks.test.ts` (7), `tests/optimization.test.ts` (14),
  `tests/comparison.test.ts` (8), `tests/timeSeries.test.ts` (7),
  `tests/experimentD.test.ts` (3). **21 files, 251 tests pass.**
- [x] Verified: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`,
  production server, headless browser with WebGL for overview weights/coverage,
  bottlenecks/3D highlight, optimizer worker (~0.4 s, 62 evaluations on
  Experiment D), budget overrun enforcement, no-feasible handling, design
  evaluation, comparison tables/charts/3D preview, time-series chart/samples,
  mobile overflow, and console output.
- [x] Documentation updated: `docs/SIMULATION_MODELS.md`,
  `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT_ROADMAP.md`, `docs/DECISIONS.md`,
  `AGENTS.md`, `README.md`.

Known limitations (carried into Phase 6):

- Coverage is sampled on a configurable lat/lon grid; coarse grids can miss
  narrow gaps and custom areas use the same fixed grid spacing.
- Demand allocation remains local per link (no network-wide routing, queuing, or
  congestion dynamics); capacity totals avoid endpoint double-counting but are
  not a flow solver.
- The optimizer is a deterministic greedy heuristic; it is not proven globally
  optimal and can miss combinations needing a non-improving first step. Search
  is bounded by evaluation/iteration limits and the 15 s UI cap.
- Time-series outage durations are piecewise-constant estimates between samples,
  not continuous guarantees.
- Single-node removal covers one node at a time; multi-node simultaneous effects
  are explored through predefined disruption tests, not arbitrary n-node search.
- Costs are simulated relative units, not commercial deployment estimates.
- Saved custom designs are not yet persisted through `scenarioStorage`; workspace
  state survives client navigation but not a full page reload.
- Earth remains spherical; orbits remain circular two-body; restoration is
  immediate at current geometry/status.

## Phase 6 — Interface refinement, 3D visualization, and UX (complete)

Completed:

- [x] **Cohesive visual system:** semantic design tokens in `app/globals.css`
  (surfaces, borders, text hierarchy, accents, operational states, spacing,
  typography, radii, panel dimensions, motion) and shared `cf-panel`, `cf-input`,
  `cf-btn*`, `cf-badge*`, and section-label primitives. Status uses label,
  symbol, and color together. Focus-visible outlines and reduced-motion rules
  are global.
- [x] **Unified workspace and navigation:** five modes (Simulation,
  Infrastructure, Experiments, Analysis, Optimization) share one shell and
  mode/tab state; no duplicate routes. Toolbar contains compact clock/help
  header, sidebar, 3D viewport, control dock, timeline, and 360 px contextual
  panel on desktop.
- [x] **Ten visualization layers:** Earth surface, atmosphere, orbital
  trajectories, satellite markers, ground-station markers, active links,
  network connectivity, geographic coverage, failed infrastructure, and
  analytical highlights. The Layers popover supports Save/Reset preferences in
  browser storage; toggles never alter simulation state. Coverage sampling
  uses the existing pure coverage evaluator; connectivity highlighting lives in
  `lib/simulation/network/connectivityHighlight.ts`.
- [x] **Interaction and inspection:** consistent selected-state highlighting
  and 3D labels for satellites, stations, and links; contextual panel tabs
  Inspect / Manage / Network; selecting an object shows only its inspector;
  Network tab shows selected-link details immediately. Satellite/station/link
  list selection offers a non-3D alternative.
- [x] **Simulation controls and timeline:** Play/Pause, fixed 1 s step, Reset
  with confirmation, labelled speed presets with plain-language descriptions,
  live UTC/T+ readouts, live event markers, and a timeline scrubber that
  recalculates positions, links, outages, metrics, and event history at the
  target fixed step by stepping forward or replaying recorded user events.
- [x] **Infrastructure management:** search/category/status filters, add, edit,
  disable, restore, and confirmed remove for satellites; shared validated
  `SatelliteForm` and existing `GroundStationForm`; new typed engine events
  `SATELLITE_ADDED`, `SATELLITE_MODIFIED`, `SATELLITE_REMOVED` with pure helpers
  in `lib/simulation/space/satellites.ts`; every edit rebuilds the network
  through the engine.
- [x] **Disruption workflow:** selecting an item preselects the disruption
  target; concise feedback, Latest change summary with direct/indirect counts,
  clear user/automatic/source badges, affected highlighting, conflict-free
  restore/reset, and confirmed experiment reset.
- [x] **Guided experiments:** eight named tracks in
  `lib/scenarios/guidedExperiments.ts` reuse the six registered scenarios without
  duplicate implementations. Catalog shows learning objective, initial
  infrastructure and real initial metrics, instructions, indicators, completion
  criteria, and explanation. Live progress for A–C is derived in
  `lib/scenarios/experimentProgress.ts` and shown in the catalog and simulation
  ribbon; challenge tracks share scenarios with different goals.
- [x] **Onboarding:** dismissible, reopenable welcome dialog explains the
  interconnected-system message, Earth interaction, selection, time, disruption,
  and experiments, and recommends The Missing Satellite.
- [x] **Resilience and optimization UX:** lazy-loaded analytics panels; worker
  progress and accepted-step feedback; explicit heuristic best-found labelling;
  `Apply to working scenario` creates isolated in-memory working scenario while
  preserving registry baselines; working scenario reset/switching rules and
  confirmation.
- [x] **Accessibility and responsiveness:** keyboard focus rings and native
  controls, Escape-closable Layers/dialogs/drawer, labelled inputs, live-region
  toasts, non-color status symbols, reduced-motion support; mobile drawer,
  full-width viewport, collapsible context panel below `lg` (auto-opens on
  selection), tablet layout, touch-action manipulation, and no horizontal
  overflow at 390/820/1440 widths.
- [x] **Feedback consistency:** concise toasts for CRUD, disruptions,
  restoration, reset, layer preferences, experiment loads, and optimizer
  completion/failure; confirmation dialogs for destructive/consequential
  actions; no placeholder controls remain in primary sections.
- [x] **Tests:** added `tests/satelliteManagement.test.ts`,
  `tests/layersAndInterface.test.ts`, `tests/guidedExperiments.test.ts`,
  `tests/workingScenario.test.ts`, `tests/phase6Components.test.tsx`.
  **26 files, 277 tests pass**; existing physics/network/failure/optimization
  tests remain green.
- [x] **Verification:** `npx tsc --noEmit`, `npm run lint`, `npm test`,
  `npm run build`; production server browser checks with WebGL for onboarding,
  all five modes, Layers save/reset/Escape, satellite/station/link selection,
  infrastructure add/edit/remove, disruption disable/restore, guided tracks and
  reset, analytics tabs and worker optimization with progress, best-found apply
  to working scenario, layers, keyboard focus, reduced motion, 390 px mobile
  drawer/collapsible panel, 820 px tablet, and a 16-satellite / 8-station
  configuration. Console showed no errors; only the upstream React Three Fiber
  `THREE.Clock` deprecation warning.
- [x] **Documentation:** updated `README.md`, `AGENTS.md`,
  `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT_ROADMAP.md`, `docs/DECISIONS.md`,
  and `docs/SIMULATION_MODELS.md`; version bumped to 0.6.0.

Remaining limitations (honest):

- Timeline scrubbing replays only the current scenario session and recorded
  store events; it has no branching history, snapshot checkpoints, or persisted
  replay log across page reloads.
- Working scenario, custom designs, and optimizer results are in-memory; they do
  not persist across a full page reload.
- Satellite/station markers are individual meshes, not instanced; very large
  constellations may need instancing or frame-budget work. A 16-satellite /
  8-station browser check passed, but this is not a formal benchmark.
- No automated end-to-end browser suite; component/store/engine tests are
  automated, while browser verification was manual via headless Chrome.
- Coverage remains sampled; local link demand allocation and greedy optimizer
  limitations from Phase 5 remain.
- On phones, complex analytics remain table/chart-heavy; panels scroll and fit
  without overflow, but a dedicated mobile analytics simplification is still
  possible.

## Phase 6 extension — CONFLUX Academy (complete)

- [x] Pure typed tutorial domain in `lib/tutorial/**` (types, five missions /
  33 steps, condition evaluator, observation projection, explanation registry,
  versioned `StorageAdapter` storage).
- [x] Tutorial store, provider observation/click bridge, compact spotlight
  overlay with validated Continue/pause/exit/skip and mission-complete actions.
- [x] `/academy` catalog with progress, resume/replay/reset, linked registered
  scenarios, concept chips, and clear Academy vs normal experiment labeling.
- [x] Shared explanation dialog and persistent "What am I looking at?" inspect/
  search panel; explanation buttons in inspectors, controls, analytics cards,
  and panels. All required concepts covered in one registry.
- [x] Non-modal onboarding with three paths and dismissible first-time state.
- [x] Mission scenario linkage through the real registry and launcher:
  Global Ground Network, The Missing Satellite, and Experiment D; no scenario
  logic duplicated.
- [x] Tests for engine validation, incorrect actions, skipping, completion,
  resume, persistence, reset, explanation lookup, real simulation interaction,
  isolation, full five-mission workflow, onboarding, overlay, and provider.

Remaining limitations:

- Tutorial progress is saved, but per-step conversation/session interaction is
  intentionally not persisted; reloading mid-step keeps the step and requires
  the current-step action/explanation again if it happened in the previous
  session. Completed steps and mission progress are preserved.
- Mission 2's linked scenario policy loads Global Ground Network only when no
  ground stations exist (or on replay); resuming an in-progress mission from
  `/academy` restores the entry view, so a learner who exited from Analysis may
  need to reopen a tab to match the current step.
- On phones the sidebar navigation remains in a drawer; mission 4's Analysis
  step hint mentions opening the menu first.
- No automated browser E2E suite; manual browser verification is documented in
  the phase report.

## Phase 6 extension — UX simplification and information architecture (complete)

- [x] **UX audit:** inspected all major workspaces on desktop and mobile and wrote
  `docs/UX_AUDIT.md` with the major density, duplication, navigation, and mobile
  problems plus proposed solutions.
- [x] **Five-workspace shell:** compact sidebar/header/navigation focus on
  Simulation, Infrastructure, Experiments, Analysis, and Optimization, plus
  CONFLUX Academy; removed sidebar descriptions, legend block, and environment
  card. Analysis and Optimization share `/analytics` with only the active
  workspace's tabs visible.
- [x] **Viewport-first simulation:** dominant 3D viewport, compact status and
  transport controls, speed presets, compact timeline, docked Layers and Legend/
  view-info controls, and a narrower 336 px context panel. Below `lg`, a 54dvh
  viewport and fixed bottom-sheet context panel keep the 3D scene and controls
  first.
- [x] **Progressive disclosure:** added accessible `components/ui/Collapsible`;
  satellite/station/link/network inspectors show essential summaries first;
  advanced orbit, power, capacity, component, disruption, history/analysis, and
  scoring/coverage details are expandable. Disruptions stays collapsed until
  opened, with satellite disable/restore still visible in the inspector.
- [x] **Analytics and optimization:** Overview emphasizes resilience score and
  four essential metric cards with visible explanations; scoring weights,
  coverage settings, and capacity details are expandable. Optimization exposes
  objective, budget, constraint summary, and Run first; cost model, constraint
  inputs, window, and tests are under Advanced settings. Bottlenecks and Compare
  use top findings/collapsed details.
- [x] **Experiments and onboarding:** catalog leads with title, one-sentence
  description, learning objective, difficulty, time, and Start action; config,
  steps, and results are expandable; mobile uses a track selector. Onboarding was
  shortened to one concise introduction with three paths.
- [x] **Tutorial compatibility:** updated Mission 5 selectors/instructions for the
  Analysis/Optimization workspace switch while keeping five missions and 33
  validated steps.
- [x] **Validation:** added `tests/uxRedesign.test.tsx`; full suite **31 files,
  316 tests**. Typecheck, lint, production build, and desktop/mobile production
  browser checks passed. Final report includes remaining usability limitations.

## Phase 7 — Advanced scenarios and complex disruptions (complete)

- [x] **Scenario architecture:** extended `ScenarioDefinition` with
  `advancedScenario` metadata (identity, learning objectives, assumptions,
  schedule, dependencies, objectives, failure conditions, completion criteria,
  congestion config, hints). Registered four data-driven scenarios through the
  existing registry with fresh builders and validated build options.
- [x] **Simulated-time execution:** extended `SpaceSimulationEngine` with
  `environmentalEffects` and `scenarioRun`; scheduled events, dependencies,
  effect expiries, completion, and recovery observation run on simulated time
  with deterministic ids and ordering. Existing typed event/cascade path reused.
- [x] **Disruption models:** simplified space weather (configurable satellite
  selection, power generation/consumption multipliers, capacity degradation,
  temporary degraded status, duration/recovery), communication interference
  (capacity reduction and temporary link/station outage by link/station/region),
  infrastructure demand surge (regional/all-node multiplier + offset), and
  orbital congestion indicators (configurable populations, altitude shells,
  shared-plane occupancy, validated user thresholds; explicitly not collision
  probability).
- [x] **Four multi-stage scenarios:** The Solar Storm, The Global Communications
  Crisis, The Congested Orbit, and The Compound Failure, each initialized and
  playable to completion using real engine/network/power mechanics.
- [x] **Objectives, results, interventions:** transparent objective evaluation
  with plain-language criteria; completion results summary (initial/final,
  disruptions, lowest observed, unserved demand, disconnected infrastructure,
  recovery, bottlenecks, objective status); user interventions use real
  application actions and are tracked as separate user events; no arbitrary
  scores.
- [x] **Comparison:** equivalent-condition configuration comparison reused from
  Phase 5; observed phase comparison explicitly labels conditions as not
  equivalent; Analysis Compare lists the new registered scenarios.
- [x] **Interface and visualization:** Scenario panel (briefing, live objectives,
  active effects, intervention shortcuts, timeline, congestion controls,
  results, assumptions) inside Infrastructure; event-history timeline with no
  fake scrubber; four default-off/optional new layers plus engine-state visuals
  for degraded/temporary/permanent/recovery/overloaded states and congested
  shells/coverage; independent presentation-only toggles; Academy explanations
  for new concepts and panels; advanced parameters behind `Collapsible`.
- [x] **Documentation:** added `docs/SCENARIOS.md`; updated AGENTS.md, README.md,
  ARCHITECTURE.md, SIMULATION_MODELS.md, this roadmap, DECISIONS.md (ADR-036,
  ADR-037), and the Phase 7 plan.
- [x] **Validation:** `tests/environmentEffects.test.ts`,
  `tests/advancedScenarios.test.ts`, `tests/phase7Components.test.tsx`; full
  suite **34 files, 350 tests**; typecheck, lint, production build, and manual
  desktop/mobile browser checks of the four scenarios.
- Known Phase 7 limits: simplified engineering approximations for weather,
  interference, and surge; congestion is not collision risk; no routing/queues;
  restoration is immediate at current geometry/status; no event replay or
  timeline scrubbing; battery/congestion UI uses configurable defaults rather
  than full physical propagation.

## Phase 8 — Advanced systems intelligence, dependency analysis, and vulnerability assessment (complete)

- [x] **Pure intelligence engine:** `types/intelligence.ts` and
  `lib/simulation/intelligence/` (`hypothetical`, `dependencyAnalysis`,
  `criticality`, `vulnerabilityAssessment`, `failurePropagation`,
  `stressTesting`, `topologyAnalysis`, `recommendations`, `intelligenceEngine`)
  with no React/Three.js/store imports. Reuses the existing graph, network
  recomputation, resilience/coverage, and budget models; no duplicate
  simulation engine.
- [x] **Shared graph algorithms:** extended `communicationGraph.ts` with
  Tarjan `getBridges()` and Brandes `getBetweennessCentrality()` (unweighted,
  undirected) alongside existing articulation points, components, shortest path,
  reachability, and diagnostics.
- [x] **Typed dependency analysis:** separate direct communication, operational
  ground-access routes, alternative routes, shared bottleneck resources, and
  sampled geographic service dependencies; profiles answer which satellites
  depend on a station, which regions rely on a satellite, which nodes share a
  bottleneck, which satellites lack alternatives, and which components connect
  separate regions.
- [x] **Critical infrastructure:** individual degree, betweenness, articulation,
  dependent count, reachable/alternative routes, service importance, capacity/
  utilization, and isolated node-removal consequences; documented composite node
  and link formulas, normalization, weights, explanation, and limitations.
- [x] **Vulnerability assessment:** rule-based findings across SPOF, geographic
  coverage, redundancy, capacity, station dependence, isolation, weak
  connectivity, limited alternative routes, and power reserves, each with
  severity/rationale, affected infrastructure, metrics, evidence, cause,
  consequences, and mitigations; documented severity criteria and no arbitrary
  warnings.
- [x] **Isolated stress testing:** single satellite/station removal, link
  failure, multiple simultaneous failures (including custom selections), regional
  loss, percentage loss, capacity reduction, and demand increase. Recomputes
  visibility/links/connectivity/capacity/coverage/resilience at the snapshot
  time, compares with baseline, never mutates active state, and reports
  batch/combination counts, hard limits, progress, cancellation, and
  not-applicable reasons.
- [x] **Failure propagation:** causal stages limited to calculation-supported
  direct failure, network disconnection, capacity shift, coverage loss, and
  genuine secondary node failure; disconnection/unserved demand are not
  relabeled as failed nodes.
- [x] **Topology analysis:** fragmentation, components, diameter/path lengths,
  alternative paths, bridges/articulation, density, isolation, redundancy
  distribution, and a deterministic optional SVG graph synchronized with live
  state and selectable into the existing inspector.
- [x] **Explainable deterministic recommendations:** problem, evidence,
  intervention, expected improvement, tradeoffs, modeled/untested cost; tested
  actions (add station/satellite, increase capacity, reduce demand) are evaluated
  in isolated copies and clearly distinguished from untested suggestions; no
  generative AI.
- [x] **Infrastructure Intelligence workspace:** `/intelligence` with Overview,
  Dependency Explorer, Vulnerability Assessment, Stress Testing, and optional
  Topology; concise defaults, expandable evidence/details, cache/throttle via
  `useIntelligenceReport`, async chunked stress batches with progress/cancel.
- [x] **3D analytical layers:** five new default-off presentation layers
  (critical, vulnerable, dependency connections, capacity bottlenecks, coverage
  weaknesses) with selectable highlighted components; toggles never mutate
  simulation state. `EarthScene` computes a cheap overlay report only when a
  layer is enabled.
- [x] **Scenario integration:** investigation prompts per advanced scenario;
  new fifth scenario **The Hidden Bottleneck** (`advanced-hidden-bottleneck`)
  with hidden gateway, stress-test investigation, pre-disruption intervention,
  real T+90 s Tokyo outage, verifiable objectives, guided track, progress step,
  and scenario comparison; Solar Storm power-reserve vulnerability and existing
  scenario investigation supported.
- [x] **Academy:** concepts for network centrality, articulation points, single
  points of failure, network fragmentation, infrastructure dependencies,
  redundancy, vulnerability assessment, stress testing, failure propagation,
  and bottleneck analysis, plus interface explanations for the workspace panels.
- [x] **Documentation:** updated AGENTS.md, README.md, ARCHITECTURE.md,
  SIMULATION_MODELS.md, SCENARIOS.md, this roadmap, and DECISIONS.md (ADR-038,
  ADR-039); documented algorithms, formulas, severity rules, stress
  methodology, recommendation logic, caching, and known limitations.
- [x] **Validation:** `tests/intelligence.test.ts` (17 tests) and
  `tests/intelligenceComponents.test.tsx` (7 tests); full suite **36 files,
  374 tests**; typecheck, lint, production build; manual desktop/mobile browser
  verification of `/intelligence`, stress tests across scenarios, Hidden
  Bottleneck, 3D layers, and simulation-state isolation.
- Known Phase 8 limits: all findings are deterministic analyses of the simplified
  snapshot model, not real-world engineering predictions or failure
  probabilities; coverage uses sampled grids; stress tests are single-instant
  isolated recalculations without future orbital motion, time-dependent cascades,
  queues, load-aware routing, repair, or stochastic risk; composite weights and
  severity thresholds are transparent model rules, not empirically calibrated;
  recommendation action set is small and costs use relative budget units;
  topology layout is diagrammatic, not geographic.

## Phase 9 — Engineering Design Laboratory, custom constellation builder, and infrastructure design optimization (complete)

Completed:

- [x] **Pure design engine (`lib/simulation/design/`):** serializable
  `EngineeringDesign` built on the existing satellite/ground-station/network/
  orbital/resilience/disruption/intelligence models; satellite and ground
  station CRUD with shared validation and immutability; circular orbit fields,
  presets, and calculated period/speed; illustrative relative cost model;
  structural/pre-evaluation validation; deterministic content fingerprint;
  baseline classification (existing/added/modified); duplicate helpers.
- [x] **Objectives and constraints:** coverage, connectivity, resilience,
  capacity, cost-efficiency, and balanced objectives with explicit formulas,
  normalized weights, separate raw values, and measured tradeoff notes;
  target-region selection; coverage definition; budgets/count limits and
  performance constraints; no silent configuration changes.
- [x] **Isolated evaluation and disruptions:** deterministic `evaluateDesign`
  with progress stages, invalid-report path, coverage/connectivity/capacity/
  resilience/disruption results, Infrastructure Intelligence reuse, structured
  reasons/suggestions/limitations; all seven existing disruption models can be
  selected; evaluation never mutates the draft or active simulation.
- [x] **Constraint-aware optimization:** deterministic greedy hill-climbing
  with local-search candidate actions reusing Phase 5 candidate generation/
  application; actual simulation outcomes; budget/constraint checks; explicit
  evaluation/iteration limits (80/4 defaults, 500/20 caps); best-found-not-
  global-proof note; proposed-only overlay; explicit Accept/Reject with stale-
  fingerprint guard.
- [x] **Workers, hooks, store, persistence:** off-main-thread evaluation and
  optimization workers with progress/cancel and main-thread fallback;
  `designStore`; versioned `conflux.designs.v1` browser envelope for designs
  and saved reports with corrupt-data rejection and report cascade deletion.
- [x] **Five-stage workspace (`/design`):** progressive Objectives → Build
  Infrastructure → Orbital & Network → Simulate & Test → Evaluate & Compare
  navigation without forcing a rigid workflow; design library, dirty/saved/
  stale indicators, Save/Duplicate/Reset/Evaluate actions, responsive desktop/
  mobile layout, and contextual explanations.
- [x] **Custom infrastructure editor and 3D preview:** add/remove/duplicate/
  rename/configure satellites (categories, orbit, capacity, power, operational
  settings) and ground stations (geodetic placement, elevation, capacity,
  range, status); interactive map and 3D globe placement; separate R3F design
  preview with actual propagated positions, orbit tracks/planes, stations,
  links, coverage, existing/added/modified colors, violet proposed overlay,
  preview-time slider, and shared presentation-only layer controls.
- [x] **Comparison, challenges, and reports:** saved-report charts/tables with
  equivalent-condition checks, advantages, tradeoffs, and disruption rows;
  structured measured report with inventory/orbits/network/cost/coverage/
  connectivity/capacity/resilience/disruptions/vulnerabilities/constraints/
  suggestions/limitations; four calibrated challenges (Global Communication
  Network, Resilient Constellation, Remote Communities, Maximum Performance/
  Minimum Cost) with criteria, hints, completion conditions, and debriefs.
- [x] **Academy and navigation:** ten design concepts and workspace/panel
  interface explanations; `/design` added to workspace navigation, header, and
  route metadata.
- [x] **Documentation and validation:** updated README.md, AGENTS.md,
  ARCHITECTURE.md, SIMULATION_MODELS.md, and this roadmap; added
  `tests/design.test.ts` and `tests/designWorkspace.test.tsx`; full suite **38
  files, 390 tests**; typecheck, lint, production build, and manual desktop/
  mobile browser verification of the design workspace, challenges, saving/
  loading, optimization, and comparison; active-simulation isolation is checked
  in automated engine and workspace tests.
- Known Phase 9 limits: circular two-body orbits only; simplified relative costs
  and coarse unweighted coverage grid; deterministic disruption targets and
  simplified capacity allocation; heuristic optimizer not globally optimal;
  browser-local persistence for designs/reports only (proposals and workspace
  state are not persisted); educational model, not mission-certified analysis.

## Phase 11 — Space Infrastructure Operations, mission planning, and dynamic resource management (complete)

Completed:

- [x] **Operations Control workspace (`/operations`):** eighth workspace mode
  with the shared 3D viewport dominant, six-metric overview, simulated-time
  controls and speed presets, contextual operations panel with Missions,
  Schedule & Timeline, Assets, Maintenance, Communication Resources, Decision
  Support, Operational Analytics and Operations Challenges tabs, progressive
  disclosure/help, event notifications, responsive desktop/tablet/mobile
  layout and end-of-period banner.
- [x] **Deterministic simulated-time scheduler:** typed satellite
  activation/deactivation, ground-station outage/restoration, satellite and
  station maintenance, capacity changes, demand changes, power depletion,
  simplified satellite repositioning, infrastructure upgrades and space
  weather; generated maintenance/repositioning completion events; chronological
  and same-time deterministic ordering; live revalidation and failures without
  silent mutation; no duplicate execution; pause, acceleration, reset and
  automatic clock pause at run completion.
- [x] **Priority traffic allocation:** strict global priority
  (`emergency > critical-infrastructure > navigation-timing > scientific >
  general`), proportional per-link and throughput-first deterministic policies
  integrated in the existing network pass; per-link/class served and unserved
  demand, overloaded links and network demand metrics; documented sandbox
  demand seeding.
- [x] **Mission planning:** five templates; typed success/failure metric
  conditions; evaluation from recorded telemetry and real state with scheduled,
  active, completed and failed statuses; deterministic read-only evaluation and
  no manual completion.
- [x] **Decision support and resources:** deterministic rule-based warnings and
  recommendations tied to real conditions; measured vs tested vs predicted
  labels; isolated intervention tests through an engine copy; explicit apply
  only; six transparent resource budget categories with documented illustrative
  units and cost rules; maintenance previews with dependencies, alternatives
  and tested immediate outcomes.
- [x] **Analytics and challenges:** telemetry-driven availability, demand vs
  capacity, power, mission performance, utilization, unserved demand,
  maintenance impact and recovery analytics; four calibrated guided challenges
  (72-Hour Communications, Emergency Network Activation, Maintenance Without
  Blackout, Resource Allocation Crisis) with objective, initial conditions,
  constraints, criteria, hints, completion conditions and debriefs, evaluated
  only from real engine results.
- [x] **Integrations:** experiment catalog operations challenge section;
  Design Lab "Operate saved design" working-scenario handoff without
  overwriting saved designs; Academy six-step Operations Control tutorial via
  `ALL_TUTORIAL_MISSIONS` while preserving the original five missions/33 steps;
  operations concepts and interface help; saved scenarios, designs, experiments
  and progress remain backward-compatible.
- [x] **Documentation and validation:** added `docs/OPERATIONS.md`; updated
  `README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/SIMULATION_MODELS.md`
  §4.8 and this roadmap; added seven operations test files (41 new tests).
  Full suite **45 files, 431 tests**; `npx tsc --noEmit`, `npx eslint .` and
  `npm run build` pass. Desktop headless Chrome smoke check loaded
  `/operations`, all eight tabs and the tutorial overlay with software WebGL
  and zero console errors. Mobile/tablet layouts were not visually inspected.
- Known Phase 11 limits: repositioning is a simplified duration/cost/orbit
  replacement, not delta-v; maintenance is a timed offline window without
  condition or spares; no demand queues/packets/routing; power/space-weather
  models inherit existing simplifications (no eclipse/recharge); budget units
  are illustrative relative units; warnings/recommendations are deterministic
  rules rather than probabilistic risk; telemetry is sampled at a fixed
  interval; operational state is runtime/scenario state rather than a saved
  timeline; challenge criteria are fixed definitions; and this remains an
  educational model, not certified mission operations.

## Phase 12 — Real-World Space Data Integration, Satellite Tracking, and Digital Twin Simulation (complete)

Goal: connect CONFLUX to public real-world orbital data and let learners explore
actual space infrastructure alongside the platform's existing simulated systems,
without treating public orbital data as operational truth.

Completed:
- [x] **Data models and provenance:** `types/realWorld.ts`, `types/internal/realWorld/ParseResult.ts`, source/retrieval/epoch/transform provenance, freshness thresholds (current ≤2 h, aging ≤72 h, stale >72 h, warn >7 days, refuse >30 days), and REAL DATA / CALCULATED / SIMULATED / ASSUMED labels.
- [x] **Ingestion and caching:** modular adapters for CelesTrak GP/OMM and optional server-only Space-Track credentials; fixed 20-object bundled snapshot clearly labeled offline; local TLE import; OMM/TLE parsers; validation, malformed-record rejection, duplicate removal, per-source 2 h server/browser caches, offline fallback preferring cached data over bundled data; `/api/real-world/catalog` server route.
- [x] **SGP4 propagation:** maintained `satellite.js@6.0.2` behind `SGP4Propagator`; TEME/ECI/ECEF/geodetic/scene transforms reusing existing GMST/spherical Earth conventions; typed errors, expiry/warning handling, and official Vallado reference-vector tests.
- [x] **Real-World Space workspace (`/real-world`):** shared Earth 3D scene with real category-colored markers, orbit trajectories, observer marker, camera follow, playback time controls, search/filter/sort catalog, inspector with sourced vs calculated values, overview, source panel, six-step persisted introduction, and nine-workspace navigation integration.
- [x] **Tracking and pass prediction:** observer ENU look angles, threshold visibility, approximate pass prediction with sampling + bisection rise/set + golden-section max elevation, pass list with elevation chart/sky path/timeline, and assumption/limitation notes.
- [x] **Comparison and analytics:** side-by-side real group vs saved design/custom configuration with geometric single-snapshot coverage, altitude/inclination/category/orbit-class distributions, altitude × inclination heatmap, searchable paginated table, and 3D highlight selection; all computed from loaded records.
- [x] **Digital Twin Mode:** isolated manager/factory built on existing engine/clock/orchestrator, equivalent circular orbit conversion from real elements, ASSUMED capabilities/stations with defaults, playback/step/disable/restore/reset, SIMULATED metrics and event history, and isolation tests against catalog/source fields/saved designs/default simulation.
- [x] **Guided experiments:** four real-world experiments (Explore Earth's Orbital Infrastructure, Predict the Next Satellite Pass, Real Orbits/Hypothetical Networks, Build a Better Constellation) with action-based progress evaluation.
- [x] **Tests and documentation:** four new test files (17 ingestion/provenance/cache tests, 7 propagation, 8 tracking/pass, 8 twin/experiments) — 49 files, 471 tests; updated `README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/SIMULATION_MODELS.md` §4.9, and this roadmap; added `docs/REAL_WORLD_SPACE.md`.
- [x] **Validation:** `npx tsc --noEmit`, `npx eslint .`, `npm test`, and `npm run build` pass; headless Chrome smoke check of `/real-world` recorded in the final report (desktop-width layout only; live CelesTrak/Space-Track network access not verified in this environment).
- Known Phase 12 limits: public orbital data has no operational status, health, capacity, power, mission priorities, or actual network links; TEME is treated as CONFLUX ECI without J2000/GCRF rotation; geodetic/coverage uses spherical Earth, not WGS-84; SGP4 accuracy degrades with element age (>7 days warned, >30 days refused); pass prediction is geometric, approximate visibility only; comparison coverage is one snapshot on a 30° grid at ≥10°; Digital Twin uses equivalent circular orbits and ASSUMED capabilities, not eccentric SGP4; live source availability depends on provider/network and credentials; category assignment and observer/station presets are assumptions; 20-object catalog is intentionally small, with scalable search/table architecture.

## Phase 13 — Space Sustainability, Orbital Debris, and Conjunction Analysis (complete)

- [x] **Catalog extension:** `RealSatelliteCategory`/`RealSatelliteRecord` extended with `cataloged-debris`, `rocket-body`, `inactive-satellite`, `other-object`, classification source, and optional physical fields (unknown remains null). CelesTrak-only whitelisted group queries added to the server API (active/debris/rocket-bodies and three debris clouds, capped at 300 sampled records with warning); existing cache, credentials, fallback, and freshness preserved. Classification/status is never inferred from orbital elements.
- [x] **Space Sustainability workspace (`/sustainability`):** dominant 3D Earth with real/hypothetical object distinction, layer toggles, time controls, legend, marker-cap note, region highlighting, object inspector and two-object compare; five tabs (Orbital Environment, Conjunctions, Avoidance Laboratory, Sustainability, Experiments); route, header, and navigation mode added.
- [x] **Orbital Environment Explorer:** documented exploration regions (LEO, MEO, GEO belt, high/HEO), filters by category/altitude/inclination/eccentricity/period/name/id, mean-altitude shell density (objects per million km³) and altitude × inclination counts from complete selected data, population summaries, and debris impact/cascade display.
- [x] **Conjunction screening and inspector:** deterministic radial broad-phase (100 km guard, capped pairs), SGP4 reuse for real objects and two-body Kepler for hypotheticals/fragments, coarse sampling + local minima + golden-section refinement, async progress/cancel, validation and propagation-failure handling, dedup/ranking, versioned JSON report, separation-vs-time from propagated positions, relative encounter projection, and foundational/intermediate/advanced explanations. Explicitly geometric screening (`operationalAssessment: false`, `collisionProbability: null`) — no invented collision probabilities.
- [x] **Collision Avoidance Laboratory:** isolated impulsive RTN Δv and element-adjustment maneuvers, post-burn two-body propagation, recalculated closest approach vs original/baseline on the same interval, miss-distance/relative-velocity changes, rocket-equation propellant estimate with ASSUMED mass/Isp, optional budget constraints, osculating changes, single-snapshot geometric coverage tradeoff, saved/discarded proposals, and strict catalog non-mutation.
- [x] **Debris generation and bounded cascade:** four seeded hypothetical event types, RTN velocity perturbations, size-class distribution, optional mass, unique/deterministic ids and lineage, perigee/invalid discards, dynamic two-body propagation, isolation from real records, local population/density/pair/close-approach impact, and collision-only bounded cascade (no arbitrary chains).
- [x] **Long-term sustainability model and Clean Up Earth's Orbit:** editable annual mean-field scenario inputs, transparent metric definitions (screening/collision metrics null unless supplied), policies A–D, component-wise comparisons with no composite score, four-criterion cleanup challenge against a no-intervention baseline with tradeoffs and explicit lead time/removal assumptions.
- [x] **Four guided experiments:** The Crowded Orbit, The Close Approach, Avoid the Collision, The Future of Earth's Orbit — progress derived from real workspace actions and actual calculations.
- [x] **Platform integration:** Real-World Space handoff; Digital Twin/real-object isolation; Operations Control read-only avoidance maneuver review against operational budget constraints (no auto-booking); Design Lab optional orbital sustainability check and population comparison; Infrastructure Intelligence sustainability signals with evidence; Academy explanations; Analytics Sustainability tab using shared store results.
- [x] **Tests and documentation:** four new test files (26 tests) covering environment/classification/density, analytic conjunction reference/determinism/broad phase/report, maneuvers/catalog immutability, seeded debris/impact/cascade, scenarios/policies/cleanup/experiments, injected-fetch group ingestion, and store workflow — total 54 files, 501 tests passing. Added `docs/SPACE_SUSTAINABILITY.md`; updated `README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md` §6.8, `docs/SIMULATION_MODELS.md` §4.10, `docs/DECISIONS.md`, `docs/REAL_WORLD_SPACE.md`, and this roadmap.
- [x] **Final validation/build:** `npm run typecheck && npm run lint && npm test && npm run build` passed — 0 TypeScript errors, 0 ESLint errors/warnings, 54 test files / 501 tests passing, production build compiled with `/sustainability` prerendered. Live CelesTrak network access was not verified in this environment. No browser/visual screenshot check was run in this pass.
- Known Phase 13 limits: public GP data has no covariance/uncertainty, so screening is geometric only with no collision probability and is not operational assessment; TEME is treated as ECI without J2000/GCRF rotation; two-body propagation omits perturbations and SGP4-vs-two-body differences affect maneuver deltas; fragmentation/size/cascade radius and resource costs are simplified ASSUMED models; long-term model is annual mean-field expected-value accounting with no spatial propagation or density-derived collisions and is not a forecast; group responses capped at 300 sampled records; bundled snapshot has no debris; 3D markers/trajectories are capped for performance while calculations use all filtered objects; live provider network availability was not verified.

## Phase 14 — Autonomous Space Systems, Multi-Agent Coordination, and Intelligent Mission Control (complete)

- [x] **Reusable agent architecture:** pure `lib/agents/**` with typed contracts in `types/agents.ts`; six agent types with fixed capabilities; deterministic lifecycle validation; observation from actual `SimulationState`; modular state estimator, candidate generation/validation, policy selection, authorization, conflict resolution, execution through `AgentCommandPort`, and post-action evaluation; no agent logic in React.
- [x] **Decision engine and transparency:** rule-based, priority-based, utility-based `U = w₁P + w₂R + w₃C − w₄K`, and cooperative policies; normalized utility scoring, risk penalty, cooperative bonus; every decision records trigger, observations, candidates, feasibility, constraints, scores, selection reason, expected/actual result, authorization, and execution ids.
- [x] **Communication and coordination:** typed messages routed by deterministic BFS over active modeled links; global control node linked only to operational ground stations; capacity reservation, hop delay, duplicate rejection, disconnection failure, and delivery-time route revalidation; conflict resolver sorts by priority/risk/agent/target and reserves exclusive targets per cycle.
- [x] **Tasks and disruption response:** validated task states/transitions, dependency cycle/blocker checks, capability/reachability/workload assignment, completion from actual state; disruption observations and response for satellite/station/link/power/overload/demand/weather/congestion/maintenance conditions using existing events; supported recovery only; cascading behavior from changed state.
- [x] **Autonomy levels and human oversight:** Levels 1–4 Monitoring Only, Recommendation, Supervised Autonomy, and Constrained Autonomy; centralized authorization; approval queue; restricted actions always require approval and unsupported restricted actions never execute; human approve/reject/override, per-agent and global pause/resume, disable autonomy, configurable approval requirements, and complete audit history.
- [x] **Bounded adaptation and comparison:** optional deterministic, explainable, reversible weight/risk adjustment with logged reasons and reset; no machine-learning claims; isolated identical-condition comparisons of four policies and four autonomy strategies; Design Lab isolated autonomy comparison; actual runtime metrics and limitations.
- [x] **Autonomous Systems workspace (`/autonomy`):** dominant 3D Earth with `AgentOverlayLayer` (actual agent rings, message/coordination lines, selected/alert labels); compact runtime overview; Agent Network, Agent Configuration, Mission Coordination, Decision Analysis, and Autonomy Laboratory; contextual inspector, decision timeline/explanation, real SVG coordination graph, audit/adaptation logs, pending approvals, policy/constraint/objective/peer editing, agent and task creation, Digital Twin isolated runs, policy comparisons, four guided experiments, eight-step tutorial, and activity-based completion.
- [x] **Platform integration:** Simulation overlay and runtime ticker; Operations Control Autonomy tab using existing controls/events; Analytics Autonomy tab; Design Lab Autonomy subtab; Digital Twin isolated agent runtime and link; Sustainability agent observation of actual density/screening with explicit non-certification notice; Intelligence distinction between analytical findings and agent decisions; Academy explanations for autonomous systems, multi-agent systems, distributed decision-making, coordination protocols, decision policies, human oversight, autonomy levels, fault tolerance, resource allocation, and bounded policy adaptation.
- [x] **Formula formatting:** all displayed formula text uses readable mathematical notation with Unicode subscripts/superscripts and no underscores, parentheses, or brackets; utility/design/criticality/resilience/tutorial/orbital formulas and documentation were audited and updated; tests verify formula arithmetic/explanation and formatted text.
- [x] **Tests and documentation:** three new test files (25 tests) covering lifecycle/catalog/capabilities, deterministic utility/decisions/constraints, action authorization, bounded/reversible adaptation, task dependencies/completion, isolated policy/strategy/design comparisons, experiments/tutorial, routing/capacity/delay/disconnection/duplicate/revalidation, deterministic conflicts, approvals/rejections/overrides/pause/disable, modeled disruption recovery, and store integration without mutating saved designs — total 57 files, 526 tests passing. Added `docs/AUTONOMOUS_SYSTEMS.md`; updated `README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md` §6.9, `docs/SIMULATION_MODELS.md` §4.11, `docs/DECISIONS.md`, and this roadmap.
- [x] **Final validation/build:** `npm run typecheck && npm run lint && npm test && npm run build` passed — 0 TypeScript errors, 0 ESLint errors/warnings, 57 test files / 526 tests passing, production build compiled with `/autonomy` prerendered. Live CelesTrak network access was not verified in this environment. No browser/visual screenshot or interaction check was run for `/autonomy` in this pass.
- Known Phase 14 limits: simulated agents are deterministic educational models, not real spacecraft autonomy; no generative AI or trained machine learning; no certified collision avoidance or operational conjunction assessment; message routing is simplified capacity reservation, not RF or packet-level networking; only actions supported by existing simulation/operations are allowed and physical repair/orbit maneuvers/critical config changes remain restricted or unsupported; comparisons use a short deterministic event sequence and are not exhaustive optimizations; policy adaptation is bounded deterministic weight adjustment only; live CelesTrak network access and browser/visual review were not verified in this environment.

## Phase 15 — Unified Platform Architecture and Workspace Consolidation (complete)

- [x] **Application audit and consolidation plan:** inventoried all routes, workspaces, components, stores, models, persistence keys, tutorials, and cross-feature links; documented the original architecture, four-environment target, complete feature mapping, shared state, inspectors, and compatibility decisions in `docs/WORKSPACE_CONSOLIDATION.md`.
- [x] **Four primary environments:** exactly Simulation (`/simulation`), Engineering (`/engineering`), Intelligence (`/intelligence`), and Explore (`/explore`) in `components/layout/Navigation.tsx`. Active state resolves canonical and legacy paths via `lib/navigation/environments.ts`; internal tools use contextual `EnvironmentSubNav` instead of primary sidebar entries.
- [x] **Environment consolidation:** Engineering wraps existing Design Laboratory, Operations Workspace, and Optimization Laboratory (`ResilienceWorkspace lockedGroup="optimization"`); Intelligence wraps Infrastructure Intelligence, ResilienceWorkspace (`lockedGroup="analysis"`), and AutonomyWorkspace; Explore wraps existing Real-World, Sustainability, AcademyCatalog, and ExperimentCatalog. No simulation/engineering/analysis logic was duplicated or removed.
- [x] **Unified landing screen (`/`):** concise CONFLUX introduction, Open Simulation CTA, Start Building/Academy links, Continue your work (active scenario/time, recent environment via separate `conflux.recent-work.v1`, saved design/scenario counts, Academy progress), four-environment overview, recommended guided experiments, and Academy entry.
- [x] **Simulation composition and object inspectors:** compact `SimulationTopBar` (scenario name/status, transport controls, time, Save/Load saved scenario using existing schema, Tools toggle); collapsible overlay `SimulationToolPanel` (layers, list shortcuts, settings, ScenarioPanel, disruptions, history, analysis); larger viewport by default; contextual `AgentInspector` and `GroupInspector` integrated in `InfrastructurePanel`, related assigned agents on satellite/station selections, explicit Overview/Technical details/Actions labels in existing inspectors, and default-detail reductions in the inspector.
- [x] **Cross-environment integration:** `useInspectInSimulation` plus vulnerability/node selection helpers connect Intelligence Overview, Dependency Explorer, Vulnerability Assessment, and Topology to Simulation with the affected entity selected and simulation state/time preserved. `AgentInspector` links to Autonomous Systems on the same agent; `AgentInspector` actions run through real autonomy store operations. `DigitalTwinPanel` adds Open in Simulation, converting twin definitions into a separate labeled working scenario through `configurationFromRuntimeState` without touching real catalog records or saved data. Legacy optimizer/design/simulation handoffs remain functional.
- [x] **Simplified UX, onboarding, and progressive disclosure:** onboarding offers Start Learning, Explore a Simulation, Start Building, and Skip for now; help remains available from `?`; WhatAmILookingAt defaults cover the new routes; tutorial mission 4 targets Intelligence → Resilience and Risk and mission 5 targets Engineering Optimization/legacy Analysis switch while preserving existing legacy workflow tests; responsive behavior reuses desktop/sidebar, tablet/mobile drawer, 54dvh viewport, bottom sheets, wrapping sub-navigation, and non-overflowing landing grid.
- [x] **Persistence and compatibility:** existing storage keys and schemas are unchanged (`conflux.scenarios.v1`, `conflux.designs.v1`, `conflux:layer-preferences:v1`, `conflux:onboarding-dismissed:v1`, tutorial storage). Recent work uses a separate validated versioned key with safe fallback. Legacy routes `/design`, `/operations`, `/analytics`, `/autonomy`, `/real-world`, `/sustainability`, `/academy`, `/experiments` remain functional compatibility wrappers/deep-link routes.
- [x] **Tests and documentation:** added `tests/phase15Architecture.test.tsx` (14 tests) covering environment model/legacy resolution, wrapper tool switching, legacy page wrappers, landing content/resume/recommended experiment, state-preserving Simulation jump and selection helpers, Agent/Group inspectors, contextual panel integration, saved-scenario conversion, and recent-work validation/isolation. Updated `tests/phase6Components.test.tsx` navigation and `tests/tutorialComponents.test.tsx` onboarding assertions; total 58 test files, 541 tests passing. Added `docs/WORKSPACE_CONSOLIDATION.md`; updated `README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md` §6.10/§9, and this roadmap.
- [x] **Final validation/build:** `npm run typecheck && npm run lint && npm test && npm run build` passed — 0 TypeScript errors, 0 ESLint errors/warnings, 58 test files / 541 tests passing, production build succeeded with `/`, `/simulation`, `/engineering`, `/intelligence`, `/explore`, and legacy routes compiled. Live CelesTrak network access was not verified in this environment. No browser/visual screenshot or manual desktop/tablet/mobile interaction check was run in this pass.
- Known Phase 15 limits: saved scenarios use the existing initial-definition schema (demand, inter-satellite link setting, and budget are not persisted in `SavedScenario` and use defaults on load); Digital Twin → Simulation copies definitions into a working scenario but not isolated twin event history/clock position; AgentInspector requires an initialized autonomy runtime (offers explicit initialization) and does not auto-start background agents; legacy `/analytics` remains a direct workspace route for tutorial/deep-link compatibility; UI responsiveness and visual polish were not browser-verified in this environment.

## Phase 16 — High-Fidelity Earth Rendering, Geographic Detail, and Advanced Planetary Visualization (complete)

Goal: evolve the Earth globe into a detailed, interactive planetary environment
suitable for aerospace engineering visualization while preserving simulation
accuracy, coordinate consistency, and the existing infrastructure systems.

- [x] **Audit and architecture:** documented the original Earth geometry,
textures, lighting, coordinate chains, camera, infrastructure translation, and
mobile limits in `docs/EARTH_RENDERING_ARCHITECTURE.md`. Verified the pre-Phase
16 baseline (58 files, 541 tests) and kept the simulation engine, orbital
propagation, ground stations, visibility, links, coverage, scenarios, tutorials,
and saved data intact except two pure direction helpers.
- [x] **High-resolution surface textures:** quality-tiered local NASA-derived
day/night/cloud/elevation/water maps — Low 1024/512, Medium 2048/1024, High
4096/2048 day; mipmapping, anisotropy caps 2/4/8, sRGB/linear color spaces,
progressive swap, disposal, lazy 50m boundaries at High, and no unnecessary 4K
loads on Low/Medium. Details and sizes in `docs/GEOGRAPHIC_DATA_SOURCES.md`.
- [x] **Terrain and elevation:** custom shader displacement (max 0.0045 scene
units, ~3× true scale at close range, LOD-scaled) plus elevation-derived
relief normals and restrained hypsometric Terrain mode; ocean mask/sea-level
threshold avoids a spherical spike/ocean bump artifact; coarse 360×180, 50 m
step inspection grid for approximate clicked-point elevation only. Terrain
never feeds physics or line-of-sight.
- [x] **Atmosphere, clouds, and day/night:** separate additive back-side atmosphere shell with adjustable intensity; independent cloud sphere with
simulated-time drift (10-day relative rotation), adjustable opacity, and
toggleable layer (static visual approximation, not live weather); single custom
surface shader with day texture, Black Marble/DMSP city lights on the dark
side, oceanic specular, and a presentation-only solar direction shared by
surface, clouds, atmosphere, and directional light. Solar model assumptions and
accuracy are documented.
- [x] **Geography and interaction:** Natural Earth 1:110m countries and major
cities bundled, 1:50m lazy High-quality boundaries; antimeridian-safe boundary
segments; 30° graticule; distance/screen-space-limited labels; selection marker;
actual raycast click → `scenePointToGeodeticAtTime` inspection (lat/lon, country,
region, nearest city, approximate elevation, nearby stations/satellites);
search for countries, cities, coordinate formats, ground stations, and
satellites with smooth camera focus; independent geographic and entity
selection; right-drag pan with target clamp; smooth focus/reset animation.
- [x] **Visualization modes and layer controls:** five unified Earth view modes
(Natural Earth, Infrastructure, Coverage, Terrain, Sustainability) applying full
layer presets without touching simulation; compact Layers panel adds mode
selector, Auto/Low/Medium/High quality, cloud opacity, atmosphere intensity, and
25 total layer toggles in eight environment/geography + infrastructure/network/
analysis groups; backward-compatible with older saved layer preferences.
- [x] **Infrastructure readability:** unchanged geometry and simulation
placement; added dark contrast backing meshes for satellite/station markers and
thin dark underlays for communication links; reduced surface exposure and
cloud/boundary clutter in infrastructure-focused modes; selection and status
styling preserved.
- [x] **Quality, LOD, and asset strategy:** device detection for coarse pointer,
small viewport, low memory/cores, data-saver, and optional max texture size;
DPR ranges; throttled LOD with hysteresis; merged line geometry; independent
toggleable layers; documented resource ownership/disposal and conservative
estimated GPU texture memory (7.3/29.3/85.3 MiB). Mobile optimizations are
implemented but were not measured on a physical device or mobile browser.
- [x] **Tests and documentation:** added `tests/phase16Earth.test.ts` (31 tests)
and `tests/phase16Components.test.tsx` (6 tests) covering coordinate alignment,
ground station consistency, click inversion, solar/terminator, geography
lookup/search/boundaries, elevation, terrain limits, quality/LOD/asset
manifest, modes, persistence, selection independence, inspector, and search.
Existing 541 tests remain unchanged. Added
`docs/EARTH_RENDERING_ARCHITECTURE.md`, `docs/GEOGRAPHIC_DATA_SOURCES.md`, and
`docs/RENDERING_PERFORMANCE.md`; updated `README.md`, `AGENTS.md`,
`docs/ARCHITECTURE.md` §6.11/§7/§8, `public/assets/earth/ATTRIBUTION.md`, and
this roadmap.
- [x] **Validation/build:** `npm run typecheck && npm run lint && npm test && npm run build`
passed — 0 TypeScript errors, 0 ESLint errors/warnings, 60 test files / 578 tests
passing, production build succeeded for all routes. Baseline before Phase 16
was 58 files / 541 tests. A production `next start` was also checked in headless
Chrome (SwiftShader software WebGL): desktop 1440×900 Auto selected High and
loaded the High-tier maps plus lazy 50m boundaries, rendered the Earth with
day/night/city lights/clouds/atmosphere/boundaries/infrastructure, and switched
to Terrain mode with no exceptions/errors; emulated touch mobile 390×844 DPR 2
Auto selected Medium, loaded only Medium maps (no 4096 map or 50m fetch),
rendered at 585×683 canvas backing, and showed the mobile layout with no
exceptions/errors.
- Known Phase 16 limits: the browser check used headless software WebGL, not a
physical GPU or phone; desktop/mobile FPS, GPU memory, thermals, and heap/leak
profiling were not measured; the Low tier was not browser-exercised; GPU-
compressed textures (KTX2/Basis) are not implemented; cloud imagery is a static
visual approximation and not live weather; elevation is coarse derived relief
with no bathymetry; Natural Earth boundaries are simplified and not
authoritative; solar direction is a low-precision visual model; maximum texture
size and some device hints are not consistently available across browsers.

## Next development phase (recommended)

Phase 17: run measured desktop and physical-mobile browser/WebGL profiling
(FPS, GPU memory, texture load/disposal, thermal behavior) and address any
observed issues; add an optional GPU-compressed texture tier (KTX2/Basis); if
engineering requirements call for it, introduce an explicit terrain-aware
geographic service for mask angles/elevation with documented assumptions rather
than reading render geometry; evaluate higher-resolution elevation/bathymetry
and physically based atmospheric scattering or optional live weather/cloud data
with clear provenance; and complete wider accessibility/responsive verification.

## Working agreements

- Do not skip phases. A later UI must not display data that no model computes.
- Every phase ends with green `typecheck`, `lint`, `test`, and `build`.
- Update this roadmap, `docs/SIMULATION_MODELS.md`, and `docs/DECISIONS.md` in
  the same change as the implementation.
