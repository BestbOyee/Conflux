# CONFLUX Development Roadmap

Last updated: 2026-12-18 (Phase 2 complete).

The roadmap follows the phase order defined for the project. A phase is complete
only when its behavior is implemented, tested, documented, and runnable.

## Status overview

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Architecture and foundation | **Complete** |
| 2 | Orbital mechanics | **Complete** |
| 3 | Infrastructure and network | Next |
| 4 | Disruptions and failures | Planned |
| 5 | Resilience, analytics, experiments | Planned |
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
  latitude), elliptical orbits rejected with a clear `RangeError`, circular
  path sampling, and `getCircularOrbitPlaneKey`.
- [x] `eciToGeodetic` in `coordinateTransforms.ts` (sub-satellite latitude,
  longitude, altitude) with pole handling aligned with `ecefToGeodetic`.
- [x] `lib/simulation/shared/random.ts`: deterministic seeded PRNG (mulberry32),
  also reused by the star field.
- [x] `lib/scenarios/demonstrationConstellation.ts`: seeded (default `20260101`)
  12-satellite, 3-plane demonstration constellation, 4 per plane, 1,200 km
  altitude, 53° inclination, RAAN 15°/75°/135°; clearly labeled as a
  demonstration, not a predefined experiment.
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
  actions.
- [x] `types/scenarios.ts`: `ScenarioDefinition` for code-defined scenarios.
- [x] 3D rendering: `SatelliteLayer` (satellites + one deduplicated track per
  plane), `Satellite` (per-frame propagation from orbital elements, pointer
  selection, selection halo, dimmed offline state), `OrbitalPath` (line loop
  sampled from the orbital model). Camera pulled back to fit the constellation.
- [x] UI: constellation list, `SatelliteInspector` (live altitude, speed,
  sub-satellite latitude/longitude, period, inclination, RAAN, eccentricity, ECI
  position, status badge, Disable/Enable event buttons), updated counts,
  reference-frame rows, Phase 2 labels, app copy.
- [x] Tests: added `tests/orbitalMechanics.test.ts`,
  `tests/spaceSimulationEngine.test.ts`, `tests/simulationOrchestrator.test.ts`,
  `tests/demonstrationConstellation.test.ts`; extended
  `tests/coordinateTransforms.test.ts` with `eciToGeodetic`. **8 files, 104
  tests pass.**
- [x] Verified: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`;
  headless browser check of 12 satellites and 3 rings, clock Start/speed/Reset/
  Step, satellite selection from list and 3D canvas, drag not clearing
  selection, empty click clearing selection, Disable/Enable with disruption
  count and dimmed marker, Reset restoring operational state, mobile layout,
  and scheduled pages with no console errors (only an upstream React Three Fiber
  `THREE.Clock` deprecation warning).
- [x] Documentation updated: `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`,
  `docs/SIMULATION_MODELS.md`, `docs/DECISIONS.md` (ADR-013 to ADR-016).

Deferred by design (do not treat as bugs):

- Elliptical orbits (Kepler solver) and orbital perturbations (drag, J2,
  third-body). Only circular two-body orbits are supported.
- Ground stations, visibility, links, network graph, coverage, and metrics are
  not simulated or rendered yet.
- Events other than the three satellite/orbit events are rejected with a clear
  reason.
- Earth is spherical; scene sunlight is illustrative; marker/ring colors are
  presentation only.

## Phase 3 — Infrastructure and network (next)

1. Ground-station model integration, marker rendering via `geodeticToEci` →
   `eciToScene`, station inspector.
2. Visibility rules: minimum elevation, range limits, Earth obstruction for
   station–satellite and satellite–satellite paths, with unit tests for grazing,
   range, and blocked cases.
3. Dynamic network graph `G(t) = (V, E(t))`: graph construction, link lifecycle
   from visibility, connected components, reachability, shortest path,
   capacity-aware routing.
4. `CommunicationLink.tsx` rendering actual active links with utilization.
5. Ground-station and network inspectors; link selection.
6. Network metrics: active links, components, reachability, capacity
   utilization; tests for failure-driven changes.
7. Scenario content for ground stations (the demonstration constellation
   currently has none) with explicit seeds and documented assumptions.

## Phase 4 — Disruptions and failures

1. Failure engine: event processing for ground-station disable/enable,
   communication failure, and power depletion (satellite disable/enable already
   exists in the space engine and should share the disruption model).
2. On each event: update operational state, remove unavailable links, recompute
   connectivity, coverage, metrics, and record `ActiveDisruption`.
3. Disruption history in the interface and timeline markers.
4. Dependency-based cascading failures, with explicit dependency rules and tests.
5. Initial failure analytics and tests for before/after behavior.

## Phase 5 — Resilience, analytics, and experiments

1. Coverage model: target-area grid sampling from satellite footprints with
   explicit coverage assumptions; coverage fraction and gap visualization.
2. Resilience and performance analytics with transparent formulas; bottleneck
   detection.
3. Scenario registry and the three predefined experiments:
   - Experiment 01 — The Broken Constellation (12 satellites, 3 ground stations,
     multiple planes; disable a satellite).
   - Experiment 02 — The Coverage Challenge (target area, satellite budget,
     adjustable orbital parameters).
   - Experiment 03 — The Communication Blackout (disable a ground station).
4. Scenario Lab UI, disruption panel, budget tracking, comparison of designs,
   localStorage persistence through `scenarioStorage`.
5. Analytics page with Recharts/Canvas/SVG charts driven by real metrics;
   replace the scheduled `ModuleNotice` pages.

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
