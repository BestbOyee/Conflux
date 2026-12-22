# CONFLUX

**Understand the systems that shape our world.**

CONFLUX is an interactive complex-systems simulation platform for students. It
lets learners explore interconnected real-world infrastructure, change system
parameters, introduce disruptions, and observe how the consequences propagate
through a network. The first simulation environment is **Space Infrastructure**:
Earth, satellites, orbital planes, ground stations, communication links,
failures, coverage, and resilience.

The platform is built as a real simulation application, not an animated mockup.
Every value shown to a user must come from a documented computational model.

## Current status — Phase 6 (Interface refinement, 3D visualization, and UX)

Phases 1–5 are complete: architecture/clock/Earth view, orbital mechanics,
ground stations/visibility/dynamic network, typed disruptions/cascades with
Experiments A–C, and resilience/bottleneck/optimization/experiment D analytics.
Phase 6 integrates those systems into one cohesive, accessible, responsive
workspace with a design-token system, five mode-based sections, ten independent
3D visualization layers, guided experiments, first-time onboarding, visual
feedback, collapsible mobile inspectors, engine-backed satellite management, and
a UX simplification pass with progressive disclosure across inspectors, controls,
analytics, and experiments (see `docs/UX_AUDIT.md`).

### Working now

- **Cohesive aerospace console design system**: reusable background, surface,
  border, text, accent, status, spacing, typography, radius, panel, and motion
  tokens in `app/globals.css`; shared `.cf-panel`, `.cf-input`, `.cf-btn*`,
  `.cf-badge*`, and section-label primitives; status badges use labels, symbols,
  and color together.
- **Five workspace modes**: Simulation, Infrastructure, Experiments, Analysis,
  and Optimization use one application shell and shared state instead of
  duplicate pages. On desktop a compact sidebar, simplified header, dominant
  viewport, compact control dock, and 336 px contextual panel share one screen.
  Analysis and Optimization share `/analytics` with a workspace switch and show
  only the active group's tabs.
- **Independent 3D visualization layers**: Earth surface, atmosphere, orbital
  trajectories, satellite markers, ground-station markers, active communication
  links, network connectivity highlighting, geographic coverage sampling grid,
  failed infrastructure, and analytical highlights. The Layers popover supports
  Save and Reset preferences in browser storage; toggles change presentation
  only and never alter simulation state. Default visibility avoids clutter.
- **Direct and list-based selection**: satellites, ground stations, and
  communication links have consistent selected-state highlighting and 3D labels;
  the contextual panel has Inspect, Manage, and Network tabs, and selecting an
  object from the scene or a list shows only its relevant inspector. The Network
  tab shows a selected link's endpoints, type, capacity, utilization, distance,
  demand, status, and failure reason.
- **Clarified time controls:** labelled Play/Pause, fixed 1 s step, Reset with
  confirmation, speed presets with plain-language descriptions in tooltips and
  accessible labels (for example `60× = 1 simulated minute per second`), live
  UTC/T+ readouts, and timeline event markers. History is not stored for
  reconstruction, so there is no fake timeline scrubber; the UI states this
  boundary.
- **Engine-backed satellite management:** search, category and status filters,
  add, edit (orbit, capacity, range, power), disable, restore, and confirmed
  remove all dispatch typed engine events (`SATELLITE_ADDED`,
  `SATELLITE_MODIFIED`, `SATELLITE_REMOVED`). Validation is shared with the
  engine; no satellite-management formulas live in components.
- **Refined disruption workflow:** selecting an infrastructure item preselects
  it as the disruption target; concise success/error toasts, a Latest change
  summary with direct/indirect counts, highlighted affected infrastructure,
  Event history with causal links, and confirmed Reset.
- **Guided experiments:** eight named guided tracks — The Broken Constellation,
  The Coverage Challenge, The Communication Blackout, The Global Ground Network,
  The Missing Satellite (recommended), The Ground Network Blackout, The Capacity
  Crisis, and Design a Resilient Constellation — reuse the existing scenario
  registry without duplicate scenario implementations. The catalog leads with a
  clear title, one-sentence description, learning objective, estimated difficulty,
  time estimate, and primary start action; initial configuration/metrics,
  instructions/criteria, and result explanations are expandable. A track selector
  replaces the sidebar list below `lg`. Live progress for Experiments A–C appears
  in the catalog and the compact simulation ribbon.
- **First-time onboarding:** a non-blocking, dismissible welcome card gives one
  concise introduction and three clear paths: CONFLUX Academy, The Missing
  Satellite sample experiment, or independent exploration. It can be reopened
  from the header help button.
- **Optimization progress and working scenario:** the worker reports live
  candidate-evaluation progress and accepted steps; results are explicitly
  labelled heuristic best-found, not a global optimum. `Apply to working
  scenario` loads the best-found configuration into an in-memory working
  scenario while preserving the baseline scenario in the registry.
- **Responsive and accessible:** on narrow screens the viewport, compact
  controls, and context-panel header stay first; the context panel opens as a
  scrollable bottom sheet when expanded or when an object is selected. The
  navigation drawer uses the five workspaces plus Academy, analytics tabs wrap
  instead of overflowing, and experiments use a mobile track selector. Keyboard
  focus rings, native labelled controls, accessible disclosures,
  Escape-closable Layers and dialogs, reduced-motion support, and non-color
  status markers are included.
- **Performance-aware interface:** analytics panels are lazily loaded, the
  optimizer runs in a Web Worker with progress, 3D rendering still reads the
  clock per frame without React updates, and the app was exercised with a
  16-satellite / 8-station configuration.
- **Interactive 3D Earth and constellation** (React Three Fiber): drag to orbit,
  scroll or pinch to zoom. Local day, night-lights, cloud, normal, and specular
  textures; a soft atmosphere shell; seeded star field.
- **Two-body circular orbital mechanics**: analytic ECI position and velocity
  from Keplerian elements (`eccentricity === 0`), with period and circular speed
  formulas. Elliptical orbits are rejected with a clear error until a Kepler
  solver is added.
- **Ground stations**: geodetic latitude, longitude, and elevation define each
  station. Positions are converted with the shared geodetic → ECEF → ECI
  (GMST) → scene chain, so stations rotate with the Earth mesh. Six simulated
  stations span North America, South America, Europe, Africa, Asia, and Oceania.
- **Geometric visibility rules**: every satellite-ground pair checks operational
  status, local horizon, minimum elevation, Earth obstruction, and both range
  limits. Satellite-to-satellite links use the same ECI geometry and
  obstruction test, with an optional/configurable enable flag.
- **Dynamic communication network**: pure graph construction and algorithms
  (nodes, active edges, neighbors, connected components, isolated nodes,
  reachability, reachability to stations, latency-weighted Dijkstra shortest
  paths). Active links are recomputed on scheduled simulated intervals (1 s
  default) and immediately after accepted infrastructure events.
- **Simplified demand and capacity model**: each link is limited by the smaller
  endpoint capacity; default link demand or explicit per-node demand overrides
  (Mbps) are allocated locally in deterministic link-id order subject to link
  and endpoint remaining capacity. Unserved demand, overloaded link/node counts,
  remaining capacity, and utilization are reported. These are model values, not
  measured bandwidth or routing.
- **Formal typed event system**: discriminated `SimulationEvent` types with id,
  simulation timestamp, target payload, source (`user`/`scenario`/`automatic`),
  and optional description. Central validation, duplicate-id rejection, immediate
  network recalculation, history recording, and deterministic automatic ids.
  Supported events include satellite/station disable/restore, communication
  link failure/restore, power depletion/restoration and battery changes, demand
  changes, and orbit modification.
- **Grounded disruptions and cascades**: manually failed links persist in
  `failedLinkIds` and never reappear as active edges until restored; restoration
  uses current visibility and endpoint status. Power drains deterministically
  with simulation time and automatically disables a satellite below its
  operational threshold. Indirect consequences (lost ground access, isolated
  operational nodes, component splits, unserved demand) are derived from
  before/after graph snapshots with causal ids; disconnected nodes are not marked
  physically failed. Cascades terminate at an empty queue or a safe limit (16),
  with no duplicate processing.
- **Disruption controls, history, and comparison**: integrated panel to disable/
  restore satellites and stations, fail/restore links, set/restore battery
  energy, change demand, reset the experiment, and toggle affected highlighting.
  Chronological selectable event history shows source, direct effects, explained
  consequences, and causal links. Before/after table compares baseline vs current
  metrics with zero-baseline-safe percent change, plus a pure hypothetical
  single-node removal calculation.
- **Link inspection**: click an active/failed link in the scene or network list
  to inspect endpoints, type, status, capacity, offered/allocated/unserved
  demand, utilization, distance, elevation, latency, and failure reason; interrupt
  or restore it from the inspector.
- **Registered experiments and guided tracks**: Experiments A — The Missing
  Satellite, B — The Ground Network Blackout, and C — The Capacity Crisis
  (400 Mbps stations, 200 Mbps initial demand on initially linked satellites),
  plus D — Design a Resilient Constellation. Guided challenge tracks reuse
  these scenarios with different investigative goals. Outcomes emerge from the
  models, not scripts.
- **3D network layer**: ground-station diamond markers, spherical satellite
  markers, cyan satellite-ground links, amber inter-satellite links, red failed
  links, toggleable orange latest-event affected highlighting, degraded/offline
  styling, and clickable links. Endpoint positions are recalculated every frame
  from the same pure propagation and geodetic transforms. Selected nodes
  highlight their incident links and dim other links. Only links present in the
  engine snapshot are drawn.
- **Network analytics and inspector**: live totals, operational counts, active
  and failed link counts, link counts by type, ground-reachable satellites,
  connected components, isolated nodes, ground-unreachable satellites, reachable
  operational stations, available capacity, allocated/unserved demand,
  overloaded link/node counts, average visibility, density, average node degree,
  largest component size, and average link utilization; clickable connections,
  components, isolated infrastructure, and node degrees are listed.
- **Ground-station management**: select a station, add a station, edit
  coordinates/elevation/minimum elevation/range/capacity/metadata, enable or
  disable it, and remove it with inline confirmation. Every change is a typed
  event; invalid values show an inline error and leave state unchanged.
- **The Global Ground Network scenario**: the 12-satellite AURORA constellation
  (3 planes) plus 6 regional stations with satellite-to-ground and
  inter-satellite links enabled, and investigation prompts. The original
  Demonstration Constellation remains selectable.
- **Satellite inspection, orbit editing, and events**: click a satellite or
  pick one from the list. The inspector shows live orbital state, network
  connectivity (visible stations, active links, connected satellites, status),
  battery/power rates and demand. Orbit fields remain editable with validation;
  disable, enable, and restore power dispatch typed events.
- **Simulation engine and orchestrator**: builds runtime satellite and station
  state, propagates analytically and advances battery energy on every fixed
  step, rebuilds the network on schedule or after events, and processes all
  typed events through one central validation/cascade pipeline with baseline
  capture and event history.
- **Modeled Earth orientation**: the Earth-fixed frame rotates by GMST computed
  from the simulated UTC clock. At 60× the Earth visibly rotates.
- **Deterministic simulation clock**: fixed 1 s timestep, 60× default rate;
  Start/Pause, single fixed step, Reset, and speed presets (1×, 10×, 60×, 300×,
  1800×). Real frame deltas are clamped and converted to whole fixed steps with
  an accumulator.
- **Application shell** (dark aerospace console): sidebar navigation, header
  with live simulated UTC, mobile drawer, responsive workspace.
- **Resilience overview and score**: separate availability, network
  connectivity, capacity/demand, and geographic coverage dimensions;
  CONFLUX-defined `R = 100(w_a A + w_c C + w_g G + w_b B)` with 0.25 neutral
  default weights, immediate recalculation when weights change, visible
  component contributions, explicit handling of missing metrics, and a separate
  baseline-relative performance ratio `P = Q_after / Q_baseline` with
  zero-baseline handling.
- **Geographic coverage sampling**: deterministic lat/lon grid points evaluated
  with satellite altitude/position, explicit minimum elevation, and spherical
  Earth line-of-sight; geometric visibility, operational coverage, and
  ground-network-access definitions; Global, regional, and custom target areas;
  documented sampling limitations.
- **Bottleneck analysis**: hypothetical single-node removal on isolated copies
  (active simulation untouched), Tarjan articulation points, transparent
  criticality formula with exposed component losses, overloaded/near-capacity
  links, high-utilization stations, constrained satellites, and 3D highlight.
- **Network optimizer**: independent deterministic greedy local search in a Web
  Worker, cloned immutable configurations, relative simulated cost/budget model,
  six objectives, budget/count/coverage/connectivity/demand/post-disruption
  constraints, candidate satellites/stations/orbit adjustments/capacity/demand,
  explicit no-feasible reporting, and best-found (not global optimum) labeling.
- **Disruption testing, comparison, and time series**: repeatable typed-event
  disruption tests with restoration, shared-epoch/shared-time scenario comparison
  with tables, Recharts charts, and configuration differences, and multi-time
  sampling with averages, minimums, full-connectivity fraction, outage intervals
  and durations, plus 3D preview of proposed/custom infrastructure.
- **Analytics workspace** (`/analytics`): Overview, Bottlenecks, Optimize,
  My Design, Compare, and Time Series tabs, with state preserved across 3D
  navigation and contextual explanations of redundancy, bottlenecks, coverage,
  capacity utilization, resilience, and trade-offs.
- **Scenario Lab and Experiment D**: `/experiments` lists Experiments A–D.
  Experiment D — Design a Resilient Constellation provides an 8-satellite /
  4-station baseline, 1,400 simulated budget, coverage/connectivity/disruption
  targets, candidate additions, interactive design evaluation, optimizer
  recommendation, and same-condition comparison. Outcomes are calculated by the
  real engine, not scripted.
- **Scenario persistence layer**: storage adapter abstraction with localStorage
  and in-memory adapters, versioned envelope, corrupt-data and failure handling.
- **316 passing tests** across 31 suites covering clock, transforms, orbits,
  ground stations, visibility, graph, network, engines, scenarios, storage,
  events, disruptions, cascades, resilience metrics, bottlenecks, optimization,
  comparison, time series, Experiment D, satellite CRUD, layer/interface state,
  guided experiments and progress, working-scenario isolation, Academy engine and
  workflow, and React component tests for progressive disclosures, inspectors,
  experiments, analytics workspace switching, navigation, layers, contextual
  panels, dialogs, status badges, and toasts.

### Not implemented yet (by design)

- Elliptical orbit propagation (Kepler equation) and orbital perturbations.
- Event replay engine and automatic in-run recovery policies.
- Capacity-aware routing/flow across multiple paths, queuing/congestion dynamics,
  and overload-triggered secondary failures.
- Detailed power subsystem (eclipse, solar panel sizing, thermal) and RF budgets.
- Persisting custom designs/optimizer results through `scenarioStorage` across a
  full page reload (workspace state survives client navigation only).
- Timeline scrubbing/history reconstruction (the event history is not designed
  as a replay log for arbitrary past state; no superficial scrubber is shown).
- Continuous coverage/time-series guarantees beyond configured sampling grids
  and intervals; greedy optimization is not a global optimality proof.
- Instanced rendering for very large satellite constellations; markers remain
  individual meshes rendered from engine positions.

See `docs/DEVELOPMENT_ROADMAP.md` for Phase 6 completed items and limitations.

## Technology stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16.5 (App Router, Turbopack), React 19.3 |
| Language | TypeScript 5.9, strict mode (`noUncheckedIndexedAccess`) |
| Styling | Tailwind CSS v4 (design tokens in `app/globals.css`) |
| Icons | Lucide React |
| 3D | Three.js 0.187, React Three Fiber 9, Drei 10 |
| State | Zustand 5 (stores host orchestration; physics and graph logic live in lib/simulation) |
| Analytics charts | Recharts 3 (dynamically imported client-side) |
| Testing | Vitest 5, jsdom, React Testing Library (component and unit tests) |
| Quality | ESLint 10 (`eslint-config-next` core-web-vitals + TypeScript), `tsc --noEmit` |
| Persistence | Browser localStorage behind a `StorageAdapter` interface |

No backend, authentication, paid API, or external runtime asset host is used.

## Requirements

- Node.js **24.15 or later** recommended (required by Vitest 5 / jsdom 31).
  npm 10+.

## Setup and commands

```bash
npm install        # install dependencies
npm run dev        # start the dev server at http://localhost:3000
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint
npm run typecheck  # TypeScript, no emit
npm test           # run Vitest once
npm run test:watch # Vitest in watch mode
```

Open <http://localhost:3000>. The root route redirects to `/simulation`.

### Routes

| Route | Description |
| --- | --- |
| `/` | Redirects to `/simulation` |
| `/simulation` | Primary workspace: 3D Earth, ten visualization layers, satellites, ground stations, active/failed links, simulation controls, timeline, Inspect/Manage/Network context panel, satellite and station management, disruption workflow, event history, and scenario selector |
| `/experiments` | Compact experiment catalog: eight tracks built on the existing scenario registry with title, description, learning objective, difficulty, start action, live progress, and expandable configuration/instructions/results |
| `/analytics` | Analysis and optimization workspace with a workspace switch: Analysis shows Overview, Bottlenecks, Compare, Time Series; Optimization shows Optimize and My Design |
| `/academy` | CONFLUX Academy: five interactive guided missions using the real simulation and registered scenarios, saved progress, resume/replay, concept explanations, and reset progress |

### Try it

1. Open `/simulation`. The first visit shows a non-blocking welcome guide with
   three paths: **Start CONFLUX Academy**, **Open a sample experiment** (The
   Missing Satellite), or **Explore the simulation independently**. The default
   scenario is **The Global Ground Network**: 12 satellites on three colored
   orbital rings, six pink ground-station diamonds, and active cyan
   satellite-ground / amber inter-satellite links. Use the header **What am I
   looking at?** button at any time for contextual explanations and inspect mode.
   Open `/academy` to start, resume, replay, or reset the five guided missions.
2. Open **Layers** in the viewport to toggle the ten visualization layers. Try
   **Geographic coverage** or **Network connectivity**, then **Save** or
   **Reset** preferences. These toggles change presentation only.
3. Click a pink ground-station marker or select a station in **Context panel →
   Manage → Ground stations**. The **Inspect** tab shows coordinates, elevation,
   region, operational status, capacity, visible satellites, and active links.
4. Press **Play** and choose 300× or 1800×. Links appear and disappear as
   satellites pass over stations and cross the horizon, and the Network tab
   updates counts, components, isolated nodes, and reachable stations. Press
   **Pause** to stop.
5. Expand **Disruptions** in the Inspect tab (or select a station first, which
   preselects it as the target). Press **Disable station**. Its active links
   disappear, the disruption counter rises, the Latest change summary and Event
   history update, and network metrics change immediately. Press **Restore
   station** to bring it back.
6. In **Manage → Ground stations**, click **Add ground station**, enter a name
   and coordinates (for example Tokyo at latitude 35.6762, longitude 139.6503),
   and submit. The new station appears on the globe and participates in
   visibility and link checks immediately. Satellites support add, edit (orbit,
   capacity, range, power), disable, restore, and confirmed remove in **Manage →
   Satellites**.
7. Click a satellite marker or choose one in **Manage → Satellites**, then open
   **Inspect**. The compact inspector first shows altitude, period, inclination,
   active links, and status. Open **Orbit, position & editing** or **Power &
   connections** when you need advanced details. The selected object gets a 3D
   label and its active links are highlighted.
8. Use the **Scenario** selector to switch scenarios. Expand **About this
   scenario** for its description and reference notes.
9. Open `/experiments` to choose one of eight guided tracks. **The Missing
   Satellite** is recommended; the active track shows live progress above the
   viewport and in the catalog.
10. In **Disruption controls**, pick a satellite, station, or link and apply a
    disruption: disable a satellite or station, fail a link, lower a battery to
    trigger power depletion, or change node demand. Use **Event history** to
    inspect direct effects and explained indirect consequences, and **Before /
    after** to compare baseline vs current metrics. Restore infrastructure from
    the controls, the selected-object inspector, or the link inspector. Reset
    buttons ask for confirmation because they clear events and edits.
11. Select a satellite or ground station to see the **Hypothetical node removal**
    calculation (it never changes the simulation). In the **Network** tab, click
    a connection to inspect its endpoints, type, capacity, utilization, distance,
    status, and failure reason.
12. Open `/experiments`, choose **Experiment D — Design a Resilient
    Constellation**, and open the Analytics workspace. In **Optimize**, run the
    optimizer to see live worker progress and a best-found feasible proposal under
    the 1,400 budget. Use **Apply to working scenario** to inspect it in 3D
    without changing the baseline. In **My Design**, select candidate additions
    and evaluate your design. In **Compare**, compare your design or the optimizer
    recommendation with the baseline under equivalent conditions. Use
    **Bottlenecks** for 3D highlighting and **Time Series** to inspect sampling.

## Project structure

```text
app/                          Next.js routes (/, /simulation, /experiments, /analytics, /academy)
components/
  layout/                     AppShell, Sidebar, Navigation, Header, ModuleNotice
  education/                  ExplanationButton, ExplanationDialog, WhatAmILookingAt
  tutorial/                   TutorialProvider, TutorialOverlay, AcademyCatalog,
                              useAcademyLauncher
  simulation/                 Workspace, Viewport, LayerControls, Controls, Timeline, Status
  space/                      EarthScene, Earth, SpaceEnvironment, SatelliteLayer,
                              Satellite, OrbitalPath, GroundStationLayer,
                              GroundStationMarker, CommunicationLinkLayer,
                              CommunicationLink, CoverageLayer, PreviewInfrastructureLayer,
                              satelliteVisuals, networkVisuals, sceneConstants
  infrastructure/             InfrastructurePanel, SatelliteManager, SatelliteForm,
                              SatelliteInspector, OrbitEditor, GroundStationInspector,
                              GroundStationManager, GroundStationForm, NetworkInspector,
                              DisruptionPanel, EventHistory, DisruptionAnalysis, LinkInspector
  analytics/                  ResilienceWorkspace, OverviewPanel, BottleneckPanel,
                              OptimizationPanel, DesignPanel, ComparisonPanel,
                              TimeSeriesPanel, Recharts charts, 3D helpers
  experiments/                ExperimentCatalog, ExperimentRibbon
  onboarding/                 OnboardingDialog (non-modal, three starting paths)
  ui/                         StatusBadge, ConfirmDialog, ToastRegion, Collapsible
lib/
  simulation/
    core/                     SimulationClock, SimulationConfig, SimulationState,
                              SimulationEngine contract, SimulationEvent helpers,
                              SimulationOrchestrator
    space/                    coordinateTransforms, orbitalMechanics, groundStations,
                              visibility, satellites, SpaceSimulationEngine
    network/                  communicationGraph, capacity, networkModel, connectivityHighlight
    failures/                 power, eventValidation, impact, comparison
    analysis/                 defaults, resilience, configuration, evaluation,
                              disruptionTesting, bottlenecks, comparison
    optimization/             candidates, optimizer, workerProtocol
    shared/                   constants, random, units, validation, type re-exports
  scenarios/                  demonstrationConstellation, globalGroundNetwork,
                              disruptionExperiments, resilienceExperiment,
                              guidedExperiments, experimentProgress, scenarioRegistry
  tutorial/                   tutorialEngine, tutorialMissions, observation,
                              explanationRegistry, tutorialStorage
  format/                     time.ts, geo.ts (display-only formatting)
  storage/                    StorageAdapter implementations and scenarioStorage
  utils/cn.ts                 Conditional class-name helper
workers/                      optimization.worker.ts
store/                        simulationStore (clock + orchestrator + scenario),
                              interfaceStore, scenarioStore, analyticsStore,
                              feedbackStore, tutorialStore
hooks/                        useSimulationClock, useSimulation, useSelectedEntity, useClientReady
types/                        space, network, simulation, scenarios, analysis, interface
tests/                        Vitest suites
docs/                         Architecture, models, roadmap, decisions, UX audit
public/assets/earth/          Local Earth textures + ATTRIBUTION.md
```

## Architecture summary

- `lib/simulation/**` and `lib/scenarios/**` are pure TypeScript with no React,
  Next.js, Zustand, or Three.js imports.
- `simulationStore` owns the active scenario's `SimulationClock`, an
  orchestrator, and a `SpaceSimulationEngine`. It publishes UI snapshots at
  10 Hz. It contains no orbital, visibility, or graph algorithms.
- `SimulationEngine.step` propagates satellites and advances battery energy on
  every fixed step, rebuilds the network graph on the configured interval
  (default 1 s), and dispatches automatic power-depletion events when needed.
  Every accepted event immediately rebuilds the network, evaluates indirect
  consequences, records history, and processes legitimate automatic follow-ups;
  rejected events leave state unchanged.
- Ground-station visibility uses the station's geodetic → ECI position at the
  current simulated time, its local radial up vector, elevation, range, and a
  segment-to-sphere Earth obstruction test. Inter-satellite links use the same
  ECI geometry and test.
- The communication graph (`CommunicationGraph`) is a pure reusable structure
  with connected components, reachability, and latency-weighted shortest paths.
  `networkModel` builds links, station visibility lists, capacity allocations,
  and metrics from one simulation time.
- The R3F scene reads the clock directly each frame for Earth rotation,
  satellite positions, ground-station positions, and link endpoints, so 60 fps
  rendering does not trigger React re-renders. Link existence still comes only
  from the engine snapshot.
- Events are explicit typed changes with caller-assigned ids, sources, and
  simulation times for deterministic ordering. The store generates sequential
  `evt-0001` ids and resets the sequence on Reset or scenario load. Automatic
  events use deterministic `auto-...` ids and `causedByEventId`; every indirect
  consequence has `causeEventId`. Failed links persist in `failedLinkIds`
  separately from geometric visibility, and baselines are captured only at
  initialize/reset.

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Simulation assumptions

**Modeled / approximation**

- Spherical Earth with mean radius 6,371,000 m (no WGS84 flattening yet).
- GMST from the IAU 1982 linear formula, UT1 ≈ UTC; precession, nutation, polar
  motion, and leap seconds are omitted.
- Two-body circular orbits only (`eccentricity = 0`): point-mass Earth, no
  drag, J2 oblateness, third-body gravity, radiation pressure, or maneuvers.
  Position and velocity are analytic in absolute simulated time.
- Ground stations are geodetic points on the same spherical Earth. Minimum
  elevation and range are editable constraints; Earth obstruction is a
  straight-segment versus sphere test.
- Communication links are straight-line geometric connections, not radio
  propagation simulations. Capacity, offered/allocated/unserved demand, overload,
  and utilization use a documented simplified local allocation model in Mbps,
  constrained by endpoint capacities and explicit per-node demand overrides; they
  are not measured bandwidth or real routing.
- Satellite power uses a simplified deterministic battery model (capacity/current
  Wh, consumption/generation W, operational threshold); available satellites
  change energy with simulated time and automatically fail below threshold.
  Offline satellites neither drain nor generate. No eclipse or spacecraft power
  subsystem is modeled.
- Failed links remain marked until explicitly restored; restoration and node
  restoration recalculate links from current visibility and endpoint status.
  Indirect consequences are derived from before/after graph snapshots; disconnected
  nodes stay operational and do not become physically failed.
- Link latency is one-way propagation at the speed of light in vacuum.
- Network rebuilds at most every `networkUpdateIntervalSeconds` of simulated time
  (1 s default) and immediately after accepted events. Between rebuilds, link
  existence can lag simulated time by at most that interval; render positions
  still track live endpoints.
- Fixed-step clock (1 s default), speed = simulated seconds per real second,
  0.25 s real-delta clamp, 1,000-step per-update cap with pending time kept.
- Default epoch: 2026-01-01T00:00:00Z = t = 0.
- Absolute time is stored as Unix seconds in double precision (~0.24 µs
  resolution at the 2026 epoch), which leaves sub-millimeter position jitter
  over an orbit.

**Illustrative only (not simulation)**

- Scene sunlight direction (fixed; not a solar ephemeris).
- Procedural star field (fixed-seed PRNG).
- Earth textures, clouds, city lights, and atmosphere shader.
- Satellite/ground-station marker colours and shapes, orbit-ring and link
  colours, red failed links, orange latest-event affected highlighting, legends,
  selection halos, and link tube thickness are presentation only.

Full mathematics and limitations: [`docs/SIMULATION_MODELS.md`](docs/SIMULATION_MODELS.md).

## Tests

```bash
npm test
```

| Suite | Coverage |
| --- | --- |
| `tests/simulationClock.test.ts` | Defaults, option validation, pausing, accumulation, float boundaries, speed changes, clamping, backlog cap, manual stepping, reset, deterministic slicing, immutable snapshots |
| `tests/coordinateTransforms.test.ts` | Unit helpers, geodetic ↔ ECEF round trips, cardinal points, GMST value and rate, sidereal day, ECI ↔ ECEF rotation, ECI → geodetic, scene mapping, Earth mesh rotation consistency |
| `tests/orbitalMechanics.test.ts` | Period, mean motion, circular speed, geometry, invariants, periodicity, analytic time independence, elliptical rejection, path sampling, plane keys, altitude conversion, validated orbit configuration |
| `tests/spaceSimulationEngine.test.ts` | Initial state and validation, analytic stepping, snapshot immutability, satellite disable/enable, orbit modification, rejected events, reset, determinism |
| `tests/simulationOrchestrator.test.ts` | Engine initialization, clock field overlay, stepped advance, snapshot throttling, manual step, reset, event dispatch, determinism |
| `tests/demonstrationConstellation.test.ts` | Seed determinism, varied planes/altitudes/inclinations/RAAN/categories, engine loading, distinct planes and positions |
| `tests/groundStations.test.ts` | Cardinal/known geodetic positions, elevation, GMST rotation, validation and edits, deterministic ids, Global Ground Network station distribution |
| `tests/visibility.test.ts` | Overhead/clear line of sight, horizon and minimum-elevation boundaries, range limits, Earth obstruction and tangency, offline endpoints, Earth rotation, satellite-satellite clear/blocked/range/offline |
| `tests/communicationGraph.test.ts` | Node/edge add/remove, neighbors/degree, components/isolated nodes, reachability to stations, Dijkstra shortest path and rerouting, empty graph |
| `tests/networkIntegration.test.ts` | Dynamic link creation/removal with orbital motion, disable/enable and orbit events, station add/edit/remove events, capacity/node constraints, scenario metrics consistency, configured rebuild interval, determinism |
| `tests/simulationConfig.test.ts` | Config validation, defaults/overrides, empty state factory |
| `tests/scenarioStorage.test.ts` | Scenario CRUD, envelope versioning, corrupt data handling, storage failure handling |
| `tests/eventSystem.test.ts` | Typed event validation, correct application, ordering, determinism, invalid/duplicate rejection |
| `tests/disruptions.test.ts` | Satellite/station/link failures and restoration, failed-link persistence, power stepping/depletion/restoration, demand below/equal/above capacity, unserved demand, overload/utilization, baseline/reset comparison |
| `tests/cascades.test.ts` | Direct vs indirect consequences, causal ids, cascade termination, no duplicate consequences, disconnected nodes remain operational, hypothetical node removal non-mutation |

| `tests/resilience.test.ts` | Availability, connectivity, capacity/demand, coverage sampling/definitions, composite score, weight validation/normalization, zero denominators, missing metrics, baseline ratio |
| `tests/bottlenecks.test.ts` | Tarjan articulation points, non-mutating node removal, critical ranking, capacity bottlenecks |
| `tests/optimization.test.ts` | Candidate generation, constraints/budget, objectives, invalid rejection, deterministic search, no-feasible handling, best-found ranking |
| `tests/comparison.test.ts` | Shared epoch/times, differences, metric rows, missing metrics, repeatable disruption tests |
| `tests/timeSeries.test.ts` | Sample counts/boundaries, averages/minima, outage intervals/durations, determinism |
| `tests/experimentD.test.ts` | Experiment D baseline, real-engine recommendation, budget/disruption constraints, comparison |
| `tests/satelliteManagement.test.ts` | Satellite definition validation, deterministic ids, partial changes, engine add/modify/remove events, invalid payload rejection, store actions |
| `tests/layersAndInterface.test.ts` | All ten layer definitions, default visibility, toggle/save/load/reset preferences, simulation-state isolation, workspace/tab/selection state, onboarding dismissal, bounded toast queue |
| `tests/guidedExperiments.test.ts` | Eight required guided tracks, scenario reuse, completion criteria, real-engine initial metrics, live progress and reset for Experiments A–C |
| `tests/workingScenario.test.ts` | Isolated working-scenario loading, reset behavior, baseline preservation, optimizer progress callback, best-found application |
| `tests/phase6Components.test.tsx` | Five-mode navigation, layer popover toggles/save/reset, contextual panel tabs and satellite selection, non-color status badges, confirmation dialog, toast live region |
| `tests/tutorialEngine.test.ts` | Five missions / 33 steps, required concept registry and interface lookup/search, every condition type, incorrect actions, requirement mismatch, Continue gating, optional/core skip rules, pause/resume/exit/replay, branching, progress normalization |
| `tests/tutorialPersistence.test.ts` | Save/load current step and skips, completion persistence, pause/exit, replay, reset, corrupt/version handling, isolation from simulation state and saved scenario storage |
| `tests/tutorialWorkflow.test.ts` | Complete five-mission workflow against the real simulation: scenario loads, satellite/link selection, real satellite disable and event history, baseline/analytics metrics, and real optimizer execution |
| `tests/tutorialComponents.test.tsx` | Onboarding three paths, overlay validation/pause/skip/mission complete, explanation dialog and help panel inspect/search, inspector explanation access + real disable action, provider click recording on SimulationControls |
| `tests/uxRedesign.test.tsx` | Accessible disclosure behavior, compact satellite inspector with collapsed advanced controls, simplified experiment discovery and mobile selector, Analysis/Optimization workspace tab grouping |

Current result: **31 files, 316 tests, all passing.**

## Documentation

- [`AGENTS.md`](AGENTS.md) — purpose, principles, architecture, conventions,
  assumptions, commands, and rules for AI coding agents.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — modules, dependencies, data
  flow, rendering and persistence design.
- [`docs/SIMULATION_MODELS.md`](docs/SIMULATION_MODELS.md) — math, frames,
  units, assumptions, limitations, and planned models.
- [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md) — phases,
  completed work, next priorities.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — architectural decisions and
  reasoning.

## Assets and attribution

Earth textures are local copies of the Earth maps from the MIT-licensed
three.js examples (`examples/textures/planets`), derived from public-domain NASA
Earth imagery. See [`public/assets/earth/ATTRIBUTION.md`](public/assets/earth/ATTRIBUTION.md).

## Deployment

The app is a standard Next.js application with no server-side data sources,
environment variables, or external services. It deploys to Vercel with the
default Next.js preset (`npm run build`).

## Next development phase

Phase 7 can focus on history/replay support for safe timeline scrubbing,
optional persistence of custom designs and results, instanced rendering for very
large constellations, and deployment checks. See
[`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md).
