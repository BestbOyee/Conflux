# AGENTS.md — CONFLUX

Guidance for AI coding agents and developers working in this repository. Read this
file, `docs/ARCHITECTURE.md`, and `docs/SIMULATION_MODELS.md` before changing
simulation code.

## Project purpose

CONFLUX ("Understand the systems that shape our world") is an interactive
complex-systems simulation platform for students. The first environment is
**Space Infrastructure**: Earth, satellites, orbital planes, ground stations,
inter-satellite and satellite-to-ground links, disruptions, coverage, and
resilience. The application must behave like a real mission-analysis tool, not a
visual mockup.

## Non-negotiable principles

1. **Functional correctness before visual polish.** Never draw a simulation
   feature before its model exists. Satellite motion must come from orbital
   mechanics. Links must come from visibility and network rules. Earth rotation
   comes from the GMST model.
2. **Simulation logic stays out of React and Zustand.** `lib/simulation/**` is
   pure TypeScript. It must not import React, Next.js, Zustand, or Three.js.
   Components render data; stores host and orchestrate state.
3. **Mathematical transparency.** Document every model, assumption, unit, and
   limitation in `docs/SIMULATION_MODELS.md`. Label illustrative effects (scene
   lighting, star field, textures) as such.
4. **Deterministic behavior.** Results depend on initial state, simulation
   time, and explicit event sequences — never on frame rate, wall-clock time, or
   unseeded randomness. Randomized scenarios need explicit seeds.
5. **Performance with separation of concerns.** The render loop may read the
   clock every frame. React readouts use throttled snapshots (10 Hz). Do not
   subscribe React components to per-frame updates.
6. **Maintainability.** Small focused modules, strict TypeScript, no duplicated
   calculations, no monolithic components, no unnecessary dependencies.

## Architecture at a glance

```text
app/ (routes, server components)
  └─ components/ (presentation, client components)
       ├─ hooks/ ── store/ ── lib/storage/ (persistence adapters)
       │                └── lib/simulation/ (pure engine + clock, no UI deps)
       └─ components/space/ (React Three Fiber scene, reads clock per frame)

types/ (dependency-free domain contracts)
lib/simulation/core/       clock, config, state factory, engine contract, events, orchestrator
lib/simulation/space/      coordinate transforms, orbital mechanics, ground stations,
                           visibility, space engine
lib/simulation/network/    communication graph, demand/capacity allocation, network model/metrics
lib/simulation/failures/   power model, event validation, consequence evaluation, comparison
lib/simulation/analysis/   resilience, coverage, bottlenecks, isolated evaluation, disruption tests, comparison
lib/simulation/optimization/ candidate generation, deterministic greedy optimizer, worker protocol
lib/simulation/shared/     constants, random, units, validation, type re-exports
lib/scenarios/             scenario definitions (demonstration, Global Ground Network, experiments A/B/C and D),
                           guided tracks and live experiment progress
workers/                   Web Worker entry for optimization
lib/format/                display-only time and geographic formatting
```

Dependency direction: `app → components → hooks → store → lib → types`.
`lib/simulation`, `lib/scenarios`, and `lib/storage` never import upward or
from React/Next/Three. `store/simulationStore.ts` owns the `SimulationClock`
instance and the `SimulationOrchestrator` (clock + `SpaceSimulationEngine`),
and publishes snapshots; it contains no physics.

See `docs/ARCHITECTURE.md` for module responsibilities and data flow.

## Important directories and files

| Path | Responsibility |
| --- | --- |
| `app/simulation/page.tsx` | Primary workspace route |
| `app/experiments/page.tsx`, `app/analytics/page.tsx` | Scenario Lab catalog (Experiments A–D) and Phase 5 resilience workspace |
| `components/analytics/` | Overview, Bottlenecks, Optimize, My Design, Compare, Time Series panels, Recharts charts, 3D visual helpers, formatting (Optimization/Design/Comparison/Time Series lazy-loaded in `ResilienceWorkspace`) |
| `components/experiments/` | `ExperimentCatalog` (eight guided tracks with initial metrics, criteria, live progress, reset) and `ExperimentRibbon` (compact active-track strip above the viewport) |
| `components/onboarding/` | Dismissible/reopenable first-time `OnboardingDialog` with recommended Missing Satellite start |
| `components/ui/` | Shared `StatusBadge`/`LinkStatusBadge`, `ConfirmDialog`, and `ToastRegion` |
| `components/layout/` | App shell, sidebar, header, navigation |
| `components/simulation/` | Workspace composition, viewport, `LayerControls` popover, controls, timeline, status |
| `components/space/` | `EarthScene` (client-only), `Earth`, `SpaceEnvironment`, `SatelliteLayer`, `Satellite`, `OrbitalPath`, `GroundStationLayer`, `GroundStationMarker`, `CommunicationLinkLayer`, `CommunicationLink`, `CoverageLayer`, `PreviewInfrastructureLayer`, `satelliteVisuals` (category/plane colours), `networkVisuals` (station/link colours), scene constants |
| `components/infrastructure/` | `InfrastructurePanel` (scenario selector, Inspect/Manage/Network tabs, selected inspector, disruption workflow/history/analysis, network analytics, reference model; collapsible context body below `lg`), `SatelliteManager` + `SatelliteForm` (search/filter/add/edit/disable/restore/remove), `SatelliteInspector` (orbit, connectivity, power/demand, events), `OrbitEditor`, `NetworkInspector` (metrics, clickable active/failed links, components, isolated nodes, nodes), `GroundStationManager`, `GroundStationInspector`, `GroundStationForm`, `DisruptionPanel`, `EventHistory`, `DisruptionAnalysis`, `LinkInspector` |
| `lib/simulation/core/SimulationClock.ts` | Deterministic fixed-step clock |
| `lib/simulation/core/SimulationEngine.ts` | Environment-agnostic engine contract |
| `lib/simulation/core/SimulationOrchestrator.ts` | Binds clock steps to engine steps; throttles snapshots |
| `lib/simulation/core/SimulationEvent.ts` | Typed event builders and guards |
| `lib/simulation/space/coordinateTransforms.ts` | Geodetic ↔ ECEF ↔ ECI ↔ scene, `eciToGeodetic` |
| `lib/simulation/space/orbitalMechanics.ts` | Two-body circular propagation, period/speed, altitude ↔ radius conversion, validated orbit configuration, path sampling, plane keys |
| `lib/simulation/space/groundStations.ts` | Validated ground-station builder and edits, geodetic → ECEF/ECI positions, local upward vector, deterministic ids |
| `lib/simulation/space/visibility.ts` | Satellite-ground elevation/range/LOS rules, segment-sphere Earth obstruction, satellite-satellite visibility |
| `lib/simulation/space/satellites.ts` | Validated satellite builder, deterministic unused-id helper, partial change application used by satellite CRUD events/forms |
| `lib/simulation/network/communicationGraph.ts` | Pure graph structure and algorithms: nodes/edges, neighbors, components, reachability, latency-weighted Dijkstra, Tarjan articulation points |
| `lib/simulation/analysis/` | Pure resilience/coverage/bottleneck/evaluation/disruption/comparison modules; no React/Zustand/Three imports |
| `lib/simulation/optimization/` | Pure candidate generation, deterministic greedy optimizer, worker protocol |
| `workers/optimization.worker.ts` | Off-main-thread optimizer execution |
| `lib/simulation/network/capacity.ts` | Demand overrides, local offered-demand allocation, endpoint capacity constraints, unserved demand |
| `lib/simulation/network/networkModel.ts` | Pair evaluation, failed-link marks, link construction, station lists, demand/overload metrics, graph analysis |
| `lib/simulation/network/connectivityHighlight.ts` | Pure network-connectivity layer highlighting helpers |
| `lib/simulation/failures/power.ts` | Deterministic battery energy stepping, threshold test, net-rate helpers |
| `lib/simulation/failures/eventValidation.ts` | Central payload validation for every event type |
| `lib/simulation/failures/impact.ts` | Pure consequence evaluation, lost links, hypothetical node-removal impact |
| `lib/simulation/failures/comparison.ts` | Baseline/current comparison rows with zero-baseline-safe percent change |
| `lib/simulation/space/SpaceSimulationEngine.ts` | Space engine: stepping/power, network rebuilds, central event/cascade processor, event history, baseline capture, rejection rules |
| `lib/scenarios/demonstrationConstellation.ts` | Seeded 12-satellite / 3-plane demonstration scenario with varied altitudes, inclinations, and categories |
| `lib/scenarios/globalGroundNetwork.ts` | "The Global Ground Network": 12 satellites + 6 regional stations + inter-satellite links enabled; investigation prompts |
| `lib/scenarios/disruptionExperiments.ts` | Registered Experiments A/B/C built on the Global Ground Network and event engine |
| `lib/scenarios/resilienceExperiment.ts` | Registered Experiment D — Design a Resilient Constellation |
| `lib/scenarios/guidedExperiments.ts` | Eight named guided tracks mapped onto existing registered scenarios (no duplicate scenario implementations) |
| `lib/scenarios/experimentProgress.ts` | Live progress for Experiments A–C derived from event history and current/baseline metrics |
| `lib/scenarios/scenarioRegistry.ts` | Available scenario summaries (including experiments A–D) and fresh scenario builder by id |
| `lib/simulation/shared/` | Physical constants, seeded PRNG, validation, unit helpers |
| `store/` | `simulationStore` (clock + orchestrator + scenario/working-scenario loading + satellite/station/event actions), `interfaceStore` (workspace mode, inspector tab, selection, layers/preferences, onboarding, mobile panel state), `feedbackStore` (bounded toasts), `scenarioStore`, `analyticsStore` (workspace UI state preserved across navigation) |
| `types/` | Domain models: space, network, simulation, scenarios, analysis, interface (layers/modes/toasts) |
| `tests/` | Vitest suites for clock, coordinates, orbital mechanics, ground stations, visibility, graph, network integration, engine, orchestrator, scenarios, config, storage, Phase 5 analytics/optimization/Experiment D, and Phase 6 satellite CRUD/layers/guided experiments/working scenario/component tests |
| `docs/` | Architecture, models, roadmap, decisions |
| `public/assets/earth/` | Local Earth textures + attribution |

## Coding conventions

- **Strict TypeScript** (`strict`, `noUncheckedIndexedAccess`). Never silence
  type errors with `any`, `@ts-ignore`, or disabled lint rules.
- **Units:** SI internally. Every physical field name carries its unit suffix
  (`semiMajorAxisMeters`, `inclinationRad`, `epochUnixSeconds`,
  `communicationCapacityMbps`, `powerCapacityWh`). Angles are radians. No
  implicit km↔m mixing; use `lib/simulation/shared/units.ts`.
- **Frames:** ECI is the inertial scene frame. See the header of
  `coordinateTransforms.ts` before adding any transform.
- **Validation:** Throw `RangeError` with a clear message for invalid numeric
  inputs (see `lib/simulation/shared/validation.ts`). Do not clamp silently.
  Orbit edits use `createConfiguredCircularOrbit`: altitude 160–100,000 km,
  inclination 0–180°; RAAN and mean anomaly are normalized angles (0–360°).
- **Imports:** Use the `@/` path alias. Named exports for components; the
  `EarthScene` default export exists for `next/dynamic`.
- **Client components:** Add `"use client"` only where hooks, browser APIs, or
  R3F are used. Keep pages as server components when possible.
- **Styling:** Tailwind CSS v4 design tokens live in `app/globals.css`
  (`bg-panel`, `border-line`, `text-ink-muted`, `text-accent`, …). Dark aerospace
  console style; restrained accents; no decorative clutter.
- **Time formatting:** Display-only helpers live in `lib/format/time.ts`; all
  UTC output is locale-independent so SSR and client match.
- **Events:** Add new event types to `SimulationEventPayloads` in
  `types/simulation.ts`; `SimulationEvent.ts` has an exhaustive record that must
  be updated with them, and `failures/eventValidation.ts` must validate their
  payload. Events carry caller-assigned `id`, `occurredAtSimSeconds`, and
  `source`; never use random ids inside engine logic. Automatic secondary events
  use deterministic ids and `causedByEventId`. Do not mutate simulation arrays
  from components or stores; all disruptions must go through typed events and
  the central cascade processor.
- **Network boundary:** Visibility and graph algorithms live only in
  `lib/simulation/space/visibility.ts` and `lib/simulation/network/**`. The
  engine calls `computeNetwork` on its schedule and after accepted events.
  Components may call pure network formatting/summary helpers and pure
  propagation/geodetic transforms for rendering, but never compute visibility or
  graph edges themselves.
- **Ground stations:** Authoritative location is geodetic latitude (rad),
  longitude (rad), and elevation (m). Always use `groundStationEciMeters` /
  `geodeticToEci`; never place a marker with a separate formula. Runtime
  `visibleSatelliteIds` and `activeLinkIds` are derived by the engine and must
  not be set by UI code. Use `createConfiguredGroundStation` and
  `applyGroundStationChanges` for validation (no clamping).
- **Network links:** Only create links when visibility status is `visible`.
  Link endpoints, capacity, utilization, distance, elevation, and latency come
  from `computeNetwork`; presentation code only reads them. Inter-satellite
  links are off unless enabled in engine/scenario options.
- **State:** Components select narrow Zustand slices. Do not place derived
  physics or orbital formulas in stores or selectors that run formulas; call
  pure engine functions instead. Components may call pure propagation functions
  for rendering when the data is not in the throttled snapshot (for example,
  `Satellite` and `OrbitalPath` use the same `propagateOrbit` /
  `sampleCircularOrbitEci` as the engine).
- **Phase 5 analysis boundary:** Keep all analytical/optimization logic in
  `lib/simulation/analysis/**` and `lib/simulation/optimization/**` (pure; no
  React/Next/Zustand/Three imports). Clone `InfrastructureConfiguration` before
  editing; evaluate hypothetical configurations with fresh isolated engines or
  isolated graph copies, never the active simulation runtime. Use existing
  visibility/network/event systems; do not create a second failure/physics
  implementation. Use explicit `null` for missing/zero-denominator metrics and
  never substitute zero for a missing component of the resilience score. Label
  optimizer output as best-found, never as a proven global optimum unless a
  mathematical guarantee exists. Run heavy optimization in the existing Web
  Worker with explicit evaluation/iteration limits and timeout handling.

## Design-system and interface conventions (Phase 6+)

- **Tokens first.** Use the semantic tokens in `app/globals.css`
  (`bg-abyss`, `bg-void`, `bg-panel`, `border-line`, `text-ink`, `text-ink-muted`,
  `text-ink-faint`, `text-accent`, `text-accent-strong`, `signal`, `warn`,
  `danger`) and shared primitives (`cf-panel`, `cf-panel-inset`, `cf-input`,
  `cf-btn`, `cf-btn-primary`, `cf-btn-danger`, `cf-badge*`, `cf-section-label`).
  Do not introduce near-duplicate hardcoded colors or spacing values.
- **Color is never the only signal.** Operational state must include text and,
  where useful, a symbol (`StatusBadge`, `LinkStatusBadge`). Keep failure,
  degradation, selection, and offline states distinguishable in grayscale.
- **One selection path.** Use `useInterfaceStore.selectEntity` with a
  discriminated `{ kind, id }` for satellites, ground stations, and links.
  3D markers, Manage/Network lists, and disruption targets all read/write that
  store key. Inspectors subscribe to the active simulation snapshot and render
  only relevant fields; avoid local duplicate selection state.
- **Mode-based navigation.** `workspaceMode` plus store tabs (`inspectorTab`,
  `analyticsStore.activeTab`) are the single source of truth for which workspace
  section is active. Do not add duplicate pages purely to create a mode. Update
  `workspaceMode` when a navigation or editor tab changes.
- **Layers are presentation only.** Add layer ids/metadata/defaults to
  `types/interface.ts`, store toggles/preferences in `interfaceStore` (saved at
  `conflux:layer-preferences:v1`), and make 3D components read the flag for
  drawing only. Layer toggles must not touch `simulationStore`, engine state, or
  analytics results.
- **Engine-backed CRUD.** Infrastructure add/edit/remove goes through typed
  engine events and validated pure builders (`lib/simulation/space/satellites.ts`,
  `groundStations.ts`); components and stores never mutate arrays directly or
  duplicate validation. Accepted edits rebuild the network in the engine.
- **Feedback and confirmations.** Use `feedbackStore.notify` / `ToastRegion` for
  concise success, warning, error, and info messages; keep the queue short (max
  4). Use `ConfirmDialog` only for destructive or consequential actions (reset,
  remove, discarding a working scenario). Do not add placeholder controls; if a
  feature is not implemented (for example timeline scrubbing), say so in the UI.
- **Guided experiments reuse scenarios.** Tracks live in
  `lib/scenarios/guidedExperiments.ts` and reference registry scenario ids. Do not
  copy scenario implementations. Progress helpers must derive only from actual
  engine state/history and stay deterministic; reset clears it. Catalog copy
  should present initial metrics from the real engine.
- **Working scenario isolation.** Apply optimizer/design configurations only via
  `loadWorkingScenario`; never overwrite a registry baseline. Reset restores the
  working starting configuration; leaving a working scenario is confirmed and
  discards the in-memory copy.
- **Accessibility and responsiveness.** Use native labelled controls and
  `aria-label`/`aria-pressed`/`aria-expanded` as appropriate, keep visible
  `:focus-visible` styling, preserve reduced-motion support, and make touch
  targets usable. Below `lg`, the sidebar is a drawer and the context panel body
  is collapsible from its header (it auto-opens on selection); keep mobile layouts
  free of horizontal overflow and keep essential controls out of hover-only
  paths. Complex analytics must remain scrollable and usable on small screens.
- **Performance.** Keep clock reads inside R3F `useFrame`; use narrow Zustand
  selectors; lazy-load heavy analytics panels; run optimization in the existing
  worker and surface progress; do not add main-thread heavy work to components.

## Simulation assumptions (current)

- Earth is a **sphere** of mean radius 6,371,000 m. WGS84 flattening is not
  modeled yet.
- Earth rotation uses the **IAU 1982 linear GMST formula** with UT1 ≈ UTC and
  ignores precession, nutation, polar motion, and leap seconds.
- The 3D scene is the **ECI frame mapped to Three.js Y-up**; 1 scene unit =
  6,371 km. The Earth mesh rotates about scene +Y by GMST(simulated UTC).
- **Orbital model (Phase 2):** circular two-body orbits only
  (`eccentricity === 0`); analytic ECI position and velocity from Keplerian
  elements with μ = 3.986004418 × 10¹⁴ m³/s². Elliptical orbits throw
  `RangeError` until a Kepler solver is added. No drag, J2, third-body effects,
  radiation pressure, or maneuvers.
- **Engine and orchestration:** `SpaceSimulationEngine` recomputes kinematics on
  every fixed step from orbital elements and simulation time;
  `SimulationOrchestrator` runs one engine step per clock step and throttles
  snapshots. Supported events: `SATELLITE_DISABLED`, `SATELLITE_ENABLED`,
  `ORBIT_MODIFIED`, `GROUND_STATION_DISABLED`, `GROUND_STATION_ENABLED`,
  `GROUND_STATION_ADDED`, `GROUND_STATION_MODIFIED`,
  `GROUND_STATION_REMOVED`, `SATELLITE_ADDED`, `SATELLITE_MODIFIED`,
  `SATELLITE_REMOVED`, `COMMUNICATION_FAILURE`, `COMMUNICATION_RESTORED`,
  `POWER_DEPLETED`, `POWER_RESTORED`, `SATELLITE_POWER_CHANGED`, and
  `DEMAND_CHANGED`. Duplicate ids and invalid events are rejected without
  committing state.
- **Ground stations:** spherical geodetic latitude/longitude/elevation converted
  through the shared geodetic → ECEF → ECI chain with GMST Earth rotation.
  Bounds: latitude ±90°, longitude wrapped, elevation −1,000 to 10,000 m, minimum
  elevation 0–90°, range 1–200,000 km, capacity up to 1,000,000 Mbps. Scenarios:
  The Global Ground Network has six simulated stations (Boulder, Atacama,
  Svalbard, Nairobi, Tokyo, Alice Springs) with 10° minimum elevation, 2,600 km
  range, and 800 Mbps capacity each.
- **Visibility and obstruction:** satellite-ground visibility checks operational
  status, geodetic ECI station position and local radial up, elevation ≥ 0,
  elevation ≥ station minimum, line-of-sight segment versus spherical Earth
  (closest approach < R_E − 1 mm blocks), and distance ≤ min(station range,
  satellite range). Inter-satellite links use the same ECI positions and segment
  test with distance ≤ min(two satellite ranges). Tangency is clear.
- **Dynamic network:** at each scheduled rebuild (default every 1 s of simulated
  time) and immediately after accepted events, all satellite-ground pairs and
  (when enabled) all satellite-satellite pairs are evaluated, links are rebuilt
  from scratch, and station `visibleSatelliteIds` / `activeLinkIds`, graph
  metrics, and components are recomputed. Manually failed link ids in
  `failedLinkIds` produce `failed` link records with valid geometry, are excluded
  from graph edges/allocations, and persist across visibility rebuilds until
  `COMMUNICATION_RESTORED`. Restoration respects current geometry and endpoint
  availability.
- **Capacity and demand:** link capacity = min(endpoint capacities). Default
  offered demand is 120 Mbps satellite-ground / 30 Mbps inter-satellite; explicit
  node demand overrides (`demandByNodeKey`, Mbps) make an active link offer
  `max(explicit endpoint demand)` (explicit 0 respected). Allocation runs locally
  on each active link in deterministic link-id order, capped by link and remaining
  node capacity. Unserved demand, overloaded link/node counts, remaining
  capacity, and utilization are computed. Overload never auto-fails endpoints.
  Latency is one-way speed-of-light propagation. These are simplified model
  values, not measured bandwidth or routing.
- **Power:** each satellite has capacity/current Wh, consumption/generation W,
  and an operational threshold. Available satellites change energy by
  `(generation − consumption) × dt / 3600`, clamped to [0, capacity]; offline
  satellites do not drain/generate. Strictly below threshold triggers automatic
  `POWER_DEPLETED` (offline, 0 Wh). Manual power changes below/above threshold
  queue depletion/restoration. Defaults: 240 W consumption, 150 W generation,
  500 Wh threshold; demo satellites have 5,000 Wh capacity.
- **Cascading and history:** each accepted event is applied, the network is
  rebuilt, consequences are derived from before/after graph snapshots, and only
  legitimate automatic follow-ups are queued; power depletion is the only
  automatic secondary failure. The loop stops at an empty queue or
  `MAX_CASCADE_ITERATIONS = 16`. History stores source, direct effects,
  explained consequences with `causeEventId`, affected keys, and
  `causedByEventId`. Disconnected nodes remain operational; they are indirect
  consequences, not failed infrastructure. Baseline metrics are captured only
  at initialize/reset.
- **Network metrics:** totals/operational counts, active links by type, failed
  links, connected components, isolated nodes, ground-unreachable satellites,
  ground-reachable satellites, reachable operational stations, average geometric
  visibility, density, average degree, largest component size, average link
  utilization, available link capacity, allocated demand, unserved demand, and
  overloaded link/node counts.
- **Demonstration constellation:** 12 satellites in 3 circular planes of 4.
  Plane 1: 1,200 km, 53°, RAAN 15°, communication; Plane 2: 700 km, 98°, RAAN
  75°, earth observation; Plane 3: 1,800 km, 28.5°, RAAN 135°, weather. Seeded
  by default with `DEMONSTRATION_SEED = 20260101`. Labeled as a demonstration,
  not one of the predefined experiments.
- **Scenarios:** default is **The Global Ground Network** (`global-ground-network`):
  the 12-satellite constellation + 6 stations, inter-satellite links enabled,
  1 s rebuild interval. `Demonstration Constellation` remains selectable with no
  stations and inter-satellite links off. Registered Phase 4 experiments:
  A — The Missing Satellite, B — The Ground Network Blackout, C — The Capacity
  Crisis (400 Mbps station capacity; 200 Mbps initial demand on initially linked
  satellites `demo-sat-05/07/10/12`). Experiment metadata (objective, completion
  criteria, concepts) comes from `ScenarioDefinition`, not hardcoded UI.
- **Orbit configuration:** the selected satellite's altitude (160–100,000 km),
  inclination (0–180°), RAAN, and mean anomaly at epoch can be edited in the
  inspector. The pure builder validates and converts to SI; accepted edits
  dispatch one `ORBIT_MODIFIED` event. Reset restores the scenario orbits.
- **Display conventions:** off-nominal displays are presentation only (marker
  colours by satellite category and station/link colours, orbit-ring colours by
  plane, diamond station markers, selection halos, dimmed offline objects,
  red failed links, toggleable orange latest-event affected highlighting, amber
  degraded nodes, legends, link tube radius). Satellite/station positions, orbit
  rings, link endpoints, and failure states are calculated by pure models.
- **Simulated epoch:** 2026-01-01T00:00:00Z is t = 0. The clock uses a fixed 1 s
  default step, a 60× default rate, delta clamping (0.25 s), and a per-update
  step cap with backlog retention.
- **Illustrative, not simulated:** sun direction for scene lighting, star field,
  Earth textures and atmosphere shader.
- **Phase 6 interface (implemented):** five workspace modes, ten presentation-only
  visualization layers with saved preferences, selection/inspector store path,
  engine-backed satellite CRUD events, in-memory working scenario for optimizer
  results, eight guided tracks over six registered scenarios, live A–C progress,
  onboarding, toasts, confirmations, collapsible mobile/tablet context panel,
  keyboard/focus/reduced-motion support, lazy analytics panels, and worker
  progress. Timeline scrubbing is not implemented because past state cannot be
  reconstructed; the UI says so.
- **Phase 5 analytics (implemented):** separate resilience dimensions
  (availability, connectivity, capacity/demand, geographic coverage), composite
  score `R = 100(w_a A + w_c C + w_g G + w_b B)` with 0.25 neutral defaults and
  explicit missing-metric handling, separate baseline-relative performance
  `P = Q_after / Q_baseline` with zero-baseline handling, geographic coverage
  sample grids (default 15°, explicit minimum elevation, spherical LOS) for
  global/regions/custom areas, Tarjan articulation points and non-mutating
  hypothetical node removal, deterministic greedy optimization under simulated
  budget/constraints (best-found, not global proof) in a Web Worker, disruption
  tests via existing typed events, shared-condition scenario comparison,
  multi-time sampled metrics/outage intervals, and Experiment D. Known limits:
  sampled coverage grid, local link allocation without routing, heuristic
  optimizer, piecewise-constant outage durations, relative simulated costs.
- **Not implemented yet:** elliptical orbits; event replay / timeline scrubbing;
  automatic in-run recovery policies; separate recovery-process states;
  capacity-aware routing/flow and congestion dynamics; overload-triggered
  secondary failures; eclipse/power subsystem; persistence of custom designs,
  optimizer results, and working scenarios through `scenarioStorage` (they are
  in-memory only across client navigation); instanced marker rendering for very
  large constellations. Do not render or claim these until the corresponding
  model exists.

Full detail: `docs/SIMULATION_MODELS.md`.

## Commands

```bash
npm install          # install dependencies
npm run dev          # start dev server at http://localhost:3000
npm run build        # production build
npm run start        # serve the production build
npm run lint         # ESLint (Next core-web-vitals + TypeScript)
npm run typecheck    # tsc --noEmit
npm test             # Vitest run (single pass)
npm run test:watch   # Vitest watch mode
```

Run this check set before finishing any change:
`npm run typecheck && npm run lint && npm test && npm run build`. Current test
suite: **26 files, 277 tests**.
The app requires no backend, authentication, or external API keys. Node.js 24.15
or later is recommended (Vitest 5 / jsdom 31 requirement).

## Rules for future AI coding agents

1. Inspect existing code and docs first. Do not overwrite working work.
2. Follow the phase order in `docs/DEVELOPMENT_ROADMAP.md`. Do not jump ahead to
   visual features while the underlying engine is missing. Phase 6 is complete;
   the next implementation phase is Phase 7 (history/replay if timeline scrubbing
   is wanted, optional persistence, instancing for very large constellations, and
   deployment checks).
3. For every new model, add: pure functions in `lib/simulation/**`, unit tests in
   `tests/`, documentation in `docs/SIMULATION_MODELS.md`, and an entry in
   `docs/DECISIONS.md` when a significant choice is made.
4. Add new dependencies only when the project needs them. No backend, auth, or
   paid APIs unless a requirement genuinely demands it. Do not add AI features.
5. Never fabricate simulation results, seeded numbers, or fake objects. If a
   feature is not ready, show an honest status (as the Scenario Lab and Analytics
   pages do).
6. Keep `docs/`, `README.md`, and this file synchronized with the implementation.
7. Verify with the smallest relevant checks; when a check fails, fix the cause.
   Never weaken tests or suppress lint/type errors to make a check pass.
8. Keep React components free of physics/math. Use the engine's exported
   functions and stores' actions.
9. Preserve determinism: fixed-step updates, explicit seeds, deterministic event
   ids/times, no wall-clock reads in simulation code.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
