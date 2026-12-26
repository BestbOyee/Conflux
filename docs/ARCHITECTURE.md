# CONFLUX Architecture

## 1. Purpose and design goals

CONFLUX simulates interconnected infrastructure so students can change system
parameters, introduce failures, and observe real computational consequences. The
architecture is built to support multiple simulation environments over time; the
first is **Space Infrastructure**.

Goals, in priority order:

1. **Correctness** — every displayed simulation value comes from a model.
2. **Separation** — simulation logic is independent of React, Next.js, Zustand,
   and Three.js.
3. **Determinism** — identical initial state, simulation time, and events give
   identical results.
4. **Extensibility** — new environments, models, and UI modules plug in without
   rewriting existing layers.
5. **Performance** — per-frame rendering is decoupled from React re-renders.

## 2. Layered structure and dependency rules

```text
┌──────────────────────────────────────────────────────────────────────┐
│ app/  (Next.js App Router: server components, routes, metadata)      │
│   / (landing), /simulation, /engineering, /intelligence, /explore    │
│   legacy compatibility routes: /design, /operations, /analytics,     │
│   /autonomy, /real-world, /sustainability, /academy, /experiments    │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ renders
┌───────────────────────────────▼──────────────────────────────────────┐
│ components/  (presentation; client components where interaction)      │
│   layout/  simulation/  infrastructure/  space/ (React Three Fiber)   │
└───────────────┬──────────────────────────────────┬───────────────────┘
                │ hooks                            │ per-frame reads
┌───────────────▼──────────────────┐   ┌───────────▼───────────────────┐
│ hooks/ → store/ (Zustand)        │   │ components/space/             │
│   simulationStore, interfaceStore│   │   R3F useFrame reads clock;    │
│   scenarioStore                  │   │   uses coordinate transforms   │
└──────┬──────────────────┬────────┘   └───────────┬───────────────────┘
       │                  │                        │
┌──────▼────────┐  ┌──────▼───────────┐  ┌─────────▼───────────────────┐
│ lib/storage/  │  │ lib/simulation/  │◄─┤ lib/simulation/space/       │
│ adapters      │  │ core, space,     │  │ transforms + orbital model  │
│               │  │ shared (pure TS) │  └─────────────────────────────┘
└───────────────┘  └──────┬───────────┘
                          │
                   ┌──────▼──────┐
                   │ types/      │  dependency-free contracts
                   └─────────────┘
```

Hard rules:

- `types/**` has no imports from the application.
- `lib/simulation/**` is pure TypeScript. It must not import React, Next.js,
  Zustand, or Three.js. It may import from `types/**` and other
  `lib/simulation/**` modules through the `@/` alias. `coordinateTransforms`
  returns plain `Vec3` values, not Three.js objects.
- `store/**` may import engine modules; engine modules never import stores.
- Components must not contain orbital, network, failure, or metric formulas.
  They render values and call actions.
- Server components are the default. `"use client"` is used only for
  interaction, hooks, browser storage access, and the 3D scene.

## 3. Module responsibilities (implemented in Phases 1–4)

### Domain contracts (`types/`)

| File | Contents |
| --- | --- |
| `types/space.ts` | `Vec3`, `SatelliteCategory`, `OperationalStatus`, `OrbitalElements`, `SatelliteDefinition`, `Satellite`, `GroundStation` (with region/country metadata and derived visible/active link lists), `GroundStationChanges` |
| `types/network.ts` | `NodeKind`, `NetworkNodeRef`, `CommunicationLinkType`, `LinkStatus`, `CommunicationLink` (capacity, utilization, distance, elevation, demand, remaining capacity, latency), `NetworkConfiguration` |
| `types/simulation.ts` | `SimulationState`, `SimulationConfig`, `SimulationMetrics`, `ActiveDisruption`, `EntitySelection`, typed `SimulationEvent` union and payload map, `SimulationEventRecord`, `DisruptionConsequence`, event sources |
| `types/scenarios.ts` | `ScenarioDefinition` (predefined/code scenarios), `SavedScenario` (initial-condition definitions for persistence) |

`SatelliteDefinition` stores initial conditions. `Satellite` adds engine-derived
kinematics (`positionEciMeters`, `velocityEciMetersPerSecond`), status, and
battery energy. `GroundStation` stores geodetic coordinates, communication
parameters, status, optional region/country labels, and engine-derived
`visibleSatelliteIds` / `activeLinkIds`. Persisted scenarios store initial
conditions; runtime network fields are always rebuilt by the engine.

### Simulation core (`lib/simulation/core/`)

| Module | Responsibility |
| --- | --- |
| `SimulationClock.ts` | Fixed-step deterministic clock: run/pause/reset, speed control, manual step, accumulator, delta clamp, per-update step cap with backlog, immutable snapshots. No wall-clock reads. |
| `SimulationConfig.ts` | `DEFAULT_SIMULATION_CONFIG`, `createSimulationConfig`, `assertValidSimulationConfig`. Validates and merges configuration. |
| `SimulationState.ts` | `createEmptySimulationState(config)`: empty arrays, `metrics: null`, `baselineMetrics: null`, empty history/failed links/demand map. |
| `SimulationEngine.ts` | Environment-agnostic `SimulationEngine` contract and `SimulationEventOutcome`. |
| `SimulationEvent.ts` | Typed event envelope construction/guards, source/description options, exhaustive runtime event type list. |
| `SimulationOrchestrator.ts` | Binds a `SimulationClock` to a `SimulationEngine`: runs one engine step per fixed clock step, throttles snapshots (`snapshotIntervalMs`, default 100 ms), supports `stepOnce`, `reset`, `dispatchEvent`, and overlays clock fields onto `getState()`. |

### Space model (`lib/simulation/space/`)

| Module | Responsibility |
| --- | --- |
| `coordinateTransforms.ts` | Spherical geodetic ↔ ECEF ↔ ECI, `eciToGeodetic` (sub-satellite point), GMST from Unix time, ECI → Three.js scene coordinates. All conventions are in the module header and `docs/SIMULATION_MODELS.md`. |
| `orbitalMechanics.ts` | Two-body circular propagation (`propagateOrbit`, `propagateCircularOrbit`), period/mean-motion/speed formulas, altitude ↔ orbital-radius conversion, validated orbit configuration (`createConfiguredCircularOrbit`), circular-orbit assertion (elliptical throws), circular path sampling, and deduplicated orbit-plane keys. |
| `groundStations.ts` | Validated station builder and parameter edits (`createConfiguredGroundStation`, `applyGroundStationChanges`), geodetic → ECEF/ECI position and local upward vector via the shared transforms, deterministic `gs-custom-NN` ids. |
| `satellites.ts` | Validated satellite builder (`createConfiguredSatellite`), deterministic unused-id helper (`createSatelliteId`), and partial change application (`applySatelliteChanges`) shared by satellite management events and forms. |
| `visibility.ts` | Satellite-ground elevation/range/LOS evaluation, segment-to-sphere Earth obstruction test, satellite-satellite visibility, explicit visibility statuses and reasons. |
| `SpaceSimulationEngine.ts` | `SimulationEngine` implementation: `createSpaceInitialState`, per-step analytic propagation and battery updates, scheduled and event-driven network rebuilds, central event/cascade processor, `ActiveDisruption` records, chronological `eventHistory`, baseline capture, rejection rules, immutable snapshots. |

### Failure and disruption model (`lib/simulation/failures/`)

| Module | Responsibility |
| --- | --- |
| `power.ts` | Simplified deterministic battery model: net power rate, per-step energy advance for available satellites, threshold check, clamping helpers. |
| `eventValidation.ts` | Central payload validation for every event type (bounds, ids, finite numbers, node refs, orbit/station payload shapes). |
| `impact.ts` | Pure consequence evaluation from before/after graph snapshots (lost ground access, disconnection, station isolation, component split, unserved demand), lost-link detection, latest-event helper, and separate hypothetical node-removal impact. |
| `comparison.ts` | Pure baseline/current comparison rows with absolute and percentage change; `percentChange` is `null` when baseline is zero. |

### Network model (`lib/simulation/network/`)

| Module | Responsibility |
| --- | --- |
| `communicationGraph.ts` | `CommunicationGraph` with node/edge add/remove, lookup, neighbors, degree, connected components (BFS), reachability, reachable ground stations / satellites, connectivity check, and latency-weighted Dijkstra shortest path. Kind-qualified `nodeKey`. No React/Three/Zustand. |
| `capacity.ts` | Simplified local demand allocation: explicit per-node demand overrides or default link demand, offered demand equal to the largest explicit endpoint demand, allocation in deterministic link-id order within link and endpoint capacity, utilization, remaining capacity, unserved demand. |
| `networkModel.ts` | `computeNetwork`: evaluates all satellite-ground pairs (and optional inter-satellite pairs), respects persisted `failedLinkIds`, creates active/failed link records, refreshes station visible/link lists, allocates demand, computes network metrics including unserved/overloaded counts. Also graph creation and satellite connectivity summary. |

### Environmental effects and scenario runtime (`lib/simulation/environment/`)

| Module | Responsibility |
| --- | --- |
| `effects.ts` | Pure matching and aggregation of active `EnvironmentalEffect` records: satellite power/capacity/status modifiers (by affected satellite ids or all), link capacity multipliers and temporary unavailability (by station `region` or all), and demand multipliers/offsets (by region or all). No React/Three/Zustand imports. |
| `orbitalCongestion.ts` | Deterministic altitude-shell grouping, spherical-shell density (satellites per billion km³), busiest shared-plane occupancy per shell, configurable thresholds/status, allowed range validation. Explicitly returns `collisionRiskModeled: false`; never estimates collision probability. |
| `scenarioRun.ts` | Scenario run factory, validated schedule entries, due-time resolution (`atSimSeconds` or `afterEventId`/`delaySeconds`), dependency ids, deterministic schedule event id helper, observation/recovery tracking (`ObservedScenarioRun` extremes, first baseline recovery time, scenario/user event id sets). |

### Shared helpers (`lib/simulation/shared/`)

| Module | Responsibility |
| --- | --- |
| `constants.ts` | Earth and astronomy constants, simulation defaults, speed presets, validation bounds. |
| `units.ts` | Degree/radian and km/m conversions, angle normalization. |
| `validation.ts` | Numeric assertions (`RangeError`) and validators for orbital elements, satellites, and ground stations. |
| `random.ts` | Deterministic seeded PRNG (mulberry32) for scenario generation and the star field. |
| `types.ts` | Re-export surface for simulation modules. |

### Scenario definitions (`lib/scenarios/`)

| Module | Responsibility |
| --- | --- |
| `demonstrationConstellation.ts` | Builds the seeded 12-satellite, 3-plane demonstration constellation (`createDemonstrationScenario`) from pure orbital definitions. The three planes differ in altitude (700/1,200/1,800 km), inclination (98°/53°/28.5°), RAAN (15°/75°/135°), and category (earth observation/communication/weather). Clearly labeled as a demonstration, not one of the predefined experiments. |
| `globalGroundNetwork.ts` | "The Global Ground Network": the 12-satellite constellation plus six simulated stations (Boulder, Atacama, Svalbard, Nairobi, Tokyo, Alice Springs), inter-satellite links enabled, 1 s network rebuild interval, and investigation prompts. Also builds the default launch variant "Global Ground Network — Expanded" (same assets, 8,500 km satellite communication range, 15 active links at launch) without changing the base scenario. |
| `disruptionExperiments.ts` | Three registered experiments built on the Global Ground Network and event system: A — The Missing Satellite, B — The Ground Network Blackout, C — The Capacity Crisis (400 Mbps station capacity, 200 Mbps initial demand on initially linked satellites). Includes objective, completion criteria, concepts, and investigation prompts. |
| `resilienceExperiment.ts` | Registered Experiment D — Design a Resilient Constellation baseline and evaluation metadata. |
| `advancedScenarios.ts` | Four Phase 7 data-driven scenarios: The Solar Storm, The Global Communications Crisis, The Congested Orbit (configurable orbital population, validated options), The Compound Failure. Each defines identity, assumptions, initial overrides, scheduled entries/dependencies, objectives, failure condition, completion duration, hints, and congestion config where applicable. |
| `scenarioEvaluation.ts` | Transparent objective evaluation against existing metrics/congestion indicators with plain-language criteria; completion results (initial/final, major disruptions, extremes, unserved demand, disconnected infrastructure, recovery, bottlenecks, interventions separately); incremental phase comparison with explicit non-equivalence caveat; equivalent-condition configuration comparison reusing Phase 5. |
| `scenarioRegistry.ts` | `SCENARIO_SUMMARIES` (including experiments and Phase 7 scenarios), `DEFAULT_SCENARIO_ID` (Global Ground Network — Expanded), `DEFAULT_PRESELECTED_SATELLITE_ID` (`demo-sat-10`), `DISRUPTION_EXPERIMENT_IDS`, `ADVANCED_SCENARIO_IDS`, `isDisruptionExperiment`, `isAdvancedScenario`, and `createScenarioById(id, options)` returning fresh definitions (validating advanced build options). |
| `guidedExperiments.ts` | Twelve named guided tracks mapped onto the existing registered scenarios (including four Phase 7 scenarios) with learning objective, instructions, indicators, completion criteria, and explanation; includes primary-track lookup for the simulation ribbon. |
| `experimentProgress.ts` | Deterministic live progress for simulate-and-observe Experiments A–C derived only from event history and current metrics; advanced scenario progress derives from real objective evaluation plus completion; baseline/working scenarios report no steps. |

### Presentation support

| Module | Responsibility |
| --- | --- |
| `lib/format/time.ts` | Locale-independent UTC, elapsed-time, and timeline-label formatting for display only. |
| `lib/format/geo.ts` | Display-only latitude/longitude/angle/kilometer/percent/Mbps formatting. |
| `lib/utils/cn.ts` | Join conditional class names. |
| `lib/storage/storageAdapter.ts` | `StorageAdapter` interface, `MemoryStorageAdapter`, `LocalStorageAdapter` (never throws), browser detection, fallback factory. |
| `lib/storage/scenarioStorage.ts` | Versioned (`conflux.scenarios.v1`) scenario save/list/get/remove on top of a `StorageAdapter`. |

### Stores (`store/`)

| Store | Responsibility |
| --- | --- |
| `simulationStore.ts` | Owns the active scenario runtime: one `SimulationClock`, `SimulationOrchestrator`, and `SpaceSimulationEngine`. Defaults to Global Ground Network — Expanded; `loadScenario(id, options?)` rebuilds from `createScenarioById` with scenario initial demand/failed links/initial battery overrides and advanced `scenarioRun` metadata, resetting the event sequence without mutating registry baselines. `loadWorkingScenario(config, name)` builds an isolated in-memory `working-scenario` from an optimizer/design configuration; `reset()` restores that working configuration, while switching scenarios discards it. Actions cover transport, satellite CRUD (`addSatellite`, `updateSatellite`, `removeSatellite`), orbit/station management, and disruptions with deterministic `evt-0001` ids. No physics, visibility, failure, or graph logic. |
| `interfaceStore.ts` | Workspace mode, inspector tab, selection (`selectedEntity` for satellite/ground station/communication link, initially AURORA-10 at launch), latest-event `highlightAffected`, fourteen-layer `layerVisibility` with save/load/reset preferences (`conflux:layer-preferences:v1`), onboarding open/dismissed state (`conflux:onboarding-dismissed:v1`), selected guided track, congestion threshold overrides (`congestionThresholds`), and mobile drawer state. No simulation state. |
| `feedbackStore.ts` | Bounded queue of concise success/info/warning/error toasts with deterministic incrementing ids and dismiss/clear actions. |
| `scenarioStore.ts` | `activeScenarioId`, `savedScenarios`, and persistence actions delegated to `scenarioStorage`. |

### Hooks (`hooks/`)

| Hook | Responsibility |
| --- | --- |
| `useSimulationClockDriver()` | Mounted once in `AppShell`. Converts `requestAnimationFrame` timestamps into real deltas and calls `simulationStore.advance`. No physics. |
| `useSimulationClock()` | Subscribes to the throttled `clockState`. |
| `useSimulation()` | Convenience access to clock snapshot, simulation state, and control actions. |
| `useSelectedEntity()` | Read/set the selected infrastructure object. |

### Components (`components/`)

- **layout/** — `AppShell` (persistent sidebar, header, mobile drawer, clock
  driver), `Sidebar`, `Navigation`, `Header` (route title + live simulated UTC
  chip), `ModuleNotice` (honest "scheduled" panel for inactive modules).
- **simulation/** — `SimulationWorkspace` (responsive layout),
  `SimulationViewport` (client-only dynamic `EarthScene` + overlay legend),
  `SimulationControls` (start/pause, step, reset, speed presets),
  `SimulationTimeline` (auto-rescaling T+ scrubber with event markers and playhead),
  `SatelliteLayer`/`OrbitalPath` (generous click targets for satellites, stations, links, and orbit paths),
  `SimulationStatus` (state, simulated UTC, elapsed time, step count).
- **scenarios/** — `ScenarioPanel` (advanced scenario briefing, live objectives,
  active effects, intervention shortcuts, timeline, congestion controls, results
  summary, assumptions), `ScenarioTimeline` (scenario start, scheduled/active/
  recovery/user/completion event history with source badges; no scrubber),
  `CongestionOverview` (density/plane indicators, threshold status, validated
  user threshold and population controls).
- **space/** — `EarthScene` (R3F `Canvas`, camera, OrbitControls, lighting,
  stars, click-empty-space selection clearing with drag guard; composes Earth,
  ground stations, links, satellites, optional environmental effects and
  congested orbital layers), `Earth` (rotating Earth-fixed group,
  day/night/cloud/atmosphere rendering), `SpaceEnvironment` (illustrative sun
  light and seeded star field), `SatelliteLayer` (satellites coloured by
  category plus deduplicated orbital tracks coloured by plane), `Satellite`
  (per-frame propagation, pointer selection, selection halo, dimmed offline
  state), `OrbitalPath` (line loop sampled from the propagation model),
  `GroundStationLayer` / `GroundStationMarker` (per-frame geodetic → ECI → scene
  diamond markers, degraded/affected styling), `CommunicationLinkLayer` /
  `CommunicationLink` (active and failed engine links drawn as clickable
  endpoint-tracking tubes, failed red, selected-node incidence highlight,
  latest-event affected highlight, selection dimming), `satelliteVisuals.ts` and
  `networkVisuals.ts` (presentation-only colours and labels), `stateVisuals.ts`
  (shared state/recovery visual derivation from engine status and history),
  `EnvironmentalEffectsLayer.tsx` and `CongestedOrbitalLayer.tsx` (optional
  active-effect and congested-shell visuals), `sceneConstants.ts`
  (textures, camera, sun direction, radii).
- **infrastructure/** — `InfrastructurePanel` (scenario selector, capability
  badges, experiment guide, live counts, selected inspector including link
  inspector, disruption controls/history/analysis, network inspector, station
  manager, constellation list, assumptions), `SatelliteInspector` (orbital
  state, network connectivity, power/battery and demand, visible stations,
  active links, connected satellites, Disable/Enable/Restore power),
  `OrbitEditor`, `NetworkInspector` (metrics including failed links, capacity,
  unserved demand, overload counts, clickable active/failed connections,
  components, isolated nodes, node degrees), `GroundStationManager`,
  `GroundStationInspector` (coordinates, status, visible satellites, active
  links, capacity, edit/enable-disable/remove confirmation), `GroundStationForm`,
  `DisruptionPanel` (satellite/station disable/restore, link fail/restore,
  battery set/restore, demand set, reset experiment, affected-highlight toggle,
  validation feedback), `EventHistory` (chronological selectable history with
  source badges, direct effects, explained consequences, causal links),
  `DisruptionAnalysis` (baseline/current comparison with zero-baseline handling,
  hypothetical node-removal impact), `LinkInspector` (properties, failure state,
  interrupt/restore).

## 4. Data flow

### 4.1 Real-time loop and simulation time

```text
requestAnimationFrame(t)
  └─ useSimulationClockDriver (AppShell)
       └─ simulationStore.advance(realDeltaSeconds)
            └─ SimulationOrchestrator.advance(realDeltaSeconds)
                 ├─ SimulationClock.advance(realDeltaSeconds)
                 │    • clamp delta to maxRealDeltaSeconds (0.25 s)
                 │    • add delta × speedMultiplier to pending simulated time
                 │    • spend whole fixed steps (default 1 s)
                 │    • cap steps per call; keep the rest pending
                 │    • return step count N
                 ├─ for each of the N steps: engine.step(fixedStepSeconds)
                 │    • recompute satellite ECI position/velocity from model
                 │    • every networkUpdateIntervalSeconds (default 1 s):
                 │      rebuild visibility, links, graph, metrics
                 └─ if ≥ snapshotIntervalMs (100 ms), return getState()
            └─ publish clockState + simulationState to React
```

The clock, not the frame rate, defines simulation time. Engine steps are
deterministic fixed steps; satellite motion is analytic in time, so rendering
needs no interpolation. Explicit actions (`stepOnce`, accepted events, reset,
speed changes) publish immediately.

### 4.2 Rendering loop

- The R3F `Canvas` renders continuously at display frame rate.
- `Earth` reads `simulationStore.clock` directly inside `useFrame` (no React
  subscription at 60 Hz) and sets the Earth-fixed group rotation to
  `gmstRadFromUnixSeconds(epoch + timeSeconds)`.
- Each `Satellite` also reads the clock inside `useFrame`, propagates its orbit
  with `propagateOrbit(orbit, epoch + timeSeconds)`, and maps the result through
  `eciToScene`. Orbit tracks are static inertial line loops built once per plane
  from `sampleCircularOrbitEci`.
- Each `GroundStationMarker` reads the clock inside `useFrame`, converts its
  geodetic position with `groundStationEciMeters(station, epoch + timeSeconds)`
  (GMST included), and maps it with `eciToScene`, so markers stay on the
  rotating Earth.
- `CommunicationLinkLayer` renders only links from the latest engine snapshot.
  Each `CommunicationLink` reads the clock every frame, recomputes both endpoint
  positions (satellite propagation or station geodetic transform), and places a
  straight tube between them. Link existence never comes from rendering code.
- React readouts (header clock, viewport status, timeline, controls, inspectors,
  metrics, station list) update at 10 Hz from throttled snapshots.
- The `EarthScene` module is loaded with `next/dynamic(..., { ssr: false })`
  because it uses WebGL and browser-only resources. The rest of the workspace is
  server-rendered.

### 4.3 Event flow, disruption engine, and propagation

Event architecture is layered: definitions/contracts in `types/simulation.ts`
and `core/SimulationEvent.ts`; payload validation in
`failures/eventValidation.ts`; application, consequence evaluation, and cascade
queuing in `SpaceSimulationEngine.ts`; pure impact/comparison helpers in
`failures/impact.ts` and `comparison.ts`; UI actions in `simulationStore.ts`.
None of the simulation layers imports React, Next.js, Zustand, or Three.js.

```text
User action (UI) or engine step
  └─ SimulationEvent with deterministic id, type, sim timestamp, target payload,
     source (user | scenario | automatic), optional description
       └─ engine.dispatchEvent(event)
            ├─ validate envelope + typed payload centrally
            ├─ reject duplicate id / invalid target / invalid transition unchanged
            └─ processEventSequence(state, event):
                 1. apply direct state change (status, failedLinkIds, power, demand, orbit, station list)
                 2. refreshNetwork(): rebuild links, station lists, graph, metrics
                 3. evaluateDisruptionConsequences(before, after): derived consequences
                 4. append SimulationEventRecord to eventHistory (direct effects, consequences,
                    affected keys, causedByEventId)
                 5. enqueue legitimate automatic follow-ups (POWER_DEPLETED / POWER_RESTORED)
                 6. repeat until queue empty or MAX_CASCADE_ITERATIONS (16)
       └─ outcome { accepted } | { accepted: false, reason }; new state snapshot published
```

Supported events: `SATELLITE_DISABLED`, `SATELLITE_ENABLED`, `ORBIT_MODIFIED`,
`SATELLITE_ADDED`, `SATELLITE_MODIFIED`, `SATELLITE_REMOVED`,
`GROUND_STATION_DISABLED`, `GROUND_STATION_ENABLED`, `GROUND_STATION_ADDED`,
`GROUND_STATION_MODIFIED`, `GROUND_STATION_REMOVED`, `COMMUNICATION_FAILURE`,
`COMMUNICATION_RESTORED`, `POWER_DEPLETED`, `POWER_RESTORED`,
`SATELLITE_POWER_CHANGED`, and `DEMAND_CHANGED`. Duplicate ids and invalid
payloads/transitions are rejected without committing any state. Automatic
events are deterministic (`auto-<type>-<target>-<simTime>` with suffix), and
every automatic event records `causedByEventId`; every indirect consequence
records `causeEventId`. Satellite add/modify/remove validate definitions via
`lib/simulation/space/satellites.ts` and cleanup incident links, failed-link
marks, active disruptions, and demand entries on removal.

### 4.4 Network update process

```text
simulation time t = epochUnixSeconds + simulationTimeSeconds
  ├─ engine.step(dt):
  │    ├─ propagate every satellite analytically at t
  │    ├─ advance available-satellite battery by net rate × dt / 3600
  │    ├─ if any available satellite falls below threshold:
  │    │    ├─ refresh network at t
  │    │    └─ dispatch automatic POWER_DEPLETED through processEventSequence
  │    ├─ else if t − lastNetworkUpdate ≥ networkUpdateIntervalSeconds:
  │    │    └─ refreshNetwork({satellites, groundStations, unixSeconds: t,
  │    │                      interSatelliteLinksEnabled, failedLinkIds, demandByNodeKey})
  │    └─ else keep last links/metrics (positions are newer than graph)
  └─ accepted event:
       ├─ apply operational/orbit/station/link/power/demand change
       ├─ refreshNetwork(...) now, reset lastNetworkUpdate = t
       └─ evaluate consequences and enqueue automatic follow-ups

refreshNetwork / computeNetwork:
  1. for each satellite–ground pair: evaluateSatelliteGroundVisibility at t
  2. if enabled, for each satellite pair: evaluateSatelliteSatelliteVisibility
  3. create link records for visible pairs with available endpoints; status is
     "failed" when id is in failedLinkIds (marked, not an active edge) else "active"
  4. allocate local demand in link-id order (link and node limits; explicit overrides)
  5. build CommunicationGraph with all nodes + active edges only
  6. derive station visible/active lists, components, degrees, demand/overload metrics
```

Propagation, power stepping, visibility, graph construction, and rendering are
separate stages: propagation and power run every fixed step, network evaluation
on its schedule or after events, and rendering every display frame. Snapshots
(links, metrics, station lists, history, disruptions) publish to React at 10 Hz;
link endpoint geometry tracks live positions between snapshots. With the default
1 s interval and 1 s fixed step, the graph is current every step. Failed link
marks persist in state across scheduled rebuilds until explicitly restored.
The baseline snapshot is captured only at engine initialize/reset.

### 4.5 Persistence flow

```text
scenarioStore action → scenarioStorage (save/list/get/remove)
                         └─ StorageAdapter
                              ├─ LocalStorageAdapter (browser)
                              └─ MemoryStorageAdapter (server/tests/fallback)
```

The stored JSON envelope is `{ version: 1, scenarios: SavedScenario[] }`.
Corrupt or foreign data reads as an empty list; write failures return `false`
and never throw. A future database adapter only needs to implement
`StorageAdapter` or replace `scenarioStorage`.

## 5. Coordinate and rendering conventions

- Internal positions use meters, seconds, radians, and Unix UTC seconds.
- ECI is the inertial frame. ECEF = `Rz(-GMST) · ECI`.
- Scene coordinates are ECI mapped to Three.js Y-up:
  x<sub>scene</sub> = x<sub>ECI</sub> × sceneEarthRadius ÷ 6,371,000,
  y<sub>scene</sub> = z<sub>ECI</sub> × sceneEarthRadius ÷ 6,371,000, and
  z<sub>scene</sub> = −y<sub>ECI</sub> × sceneEarthRadius ÷ 6,371,000.
- The Earth group's local axes equal ECEF at GMST = 0. It rotates by `+GMST`
  about scene +Y so local +X (longitude 0) lands where `geodeticToEci` →
  `eciToScene` puts it. A unit test verifies this consistency.
- Satellites, orbital tracks, ground-station markers, and link endpoints are
  rendered inside the `EarthScene` Canvas using the same transform chain.
  Ground stations are inertial markers recomputed from geodetic coordinates with
  GMST at the simulated time, matching the Earth mesh orientation.

## 6. Phase 5 analytics and optimization modules

Phase 5 adds a pure analytical layer and an isolated optimization engine. None
of `lib/simulation/analysis/**`, `lib/simulation/optimization/**`, or
`lib/simulation/space/visibility.ts` imports React, Next.js, Zustand, or Three.js.

| Module | Responsibility |
| --- | --- |
| `types/analysis.ts` | Resilience, coverage, bottleneck, candidate, optimization, disruption test, comparison, time-series, and experiment contracts |
| `lib/simulation/analysis/defaults.ts` | Default weights (0.25 each), labels, weight validation and proportional normalization |
| `lib/simulation/analysis/resilience.ts` | Availability, connectivity, capacity, geographic coverage sampling/calculation (three definitions), composite score and contributions, baseline-relative performance ratio |
| `lib/simulation/analysis/configuration.ts` | Immutable infrastructure configurations cloned from scenarios, relative cost model, structural/budget/count validation |
| `lib/simulation/analysis/evaluation.ts` | Builds an isolated `SpaceSimulationEngine` per configuration, evaluates at absolute times, multi-time sampling, outage intervals, deterministic time series |
| `lib/simulation/analysis/disruptionTesting.ts` | Default disruption tests and suites using existing typed events; restoration via inverse events; isolated engines |
| `lib/simulation/analysis/bottlenecks.ts` + `CommunicationGraph.getArticulationPoints()` | Tarjan articulation points, single-node removal on isolated copies, transparent criticality formula, capacity bottleneck report |
| `lib/simulation/analysis/comparison.ts` | Shared-epoch and shared-sample comparison, metric rows, configuration differences, repeatable disruption comparison |
| `lib/simulation/optimization/candidates.ts` | Candidate sets, action generation, immutable action application (add satellite/station, orbit adjustment, capacity/demand changes) |
| `lib/simulation/optimization/optimizer.ts` | Deterministic greedy local search, constraint checks, feasible best-found ranking, explanations |
| `lib/simulation/optimization/workerProtocol.ts` + `workers/optimization.worker.ts` | Web Worker request/response protocol and execution off the UI thread |
| `lib/scenarios/resilienceExperiment.ts` | Registered Experiment D — Design a Resilient Constellation |
| `lib/scenarios/guidedExperiments.ts`, `lib/scenarios/experimentProgress.ts` | Guided tracks over existing scenarios and live A–C progress |
| `lib/simulation/network/connectivityHighlight.ts` | Pure helper for network-connectivity layer highlighting of ground-reachable nodes |
| `components/analytics/*` | Resilience workspace: overview, bottlenecks, optimization, My Design, comparison, time series, Recharts charts, 3D highlight/preview helpers |
| `store/analyticsStore.ts` | Workspace UI state (active tab, weights, coverage, optimizer result, custom design, criteria toggle) preserved across navigation to the 3D view |
| `components/experiments/ExperimentCatalog.tsx` | Scenario Lab cards for Experiments A–D and workspace deep links |
| `store/interfaceStore.ts`, `components/space/PreviewInfrastructureLayer.tsx` | Analysis highlight state and ghost proposed satellites/stations rendered with live positions |

The **immutable hypothetical simulation flow** is: take a cloned
`InfrastructureConfiguration` → build an isolated `SpaceSimulationEngine` from
it with its own epoch (no shared runtime, store, or active engine) → advance to
the requested simulation time(s) → evaluate resilience or dispatch typed
disruption events → compute results → discard the isolated engine. Active
simulation state, history, and event sequence never change. Bottleneck analysis
follows the same rule on an isolated copy of the graph/network. The optimizer
never imports the simulation store; the worker only exchanges plain serializable
requests/results, and each candidate evaluation creates a fresh isolated engine.

Remaining planned modules: elliptical propagation (Kepler solver) and event
replay. `scenarioStore` handles saved-scenario persistence; predefined scenario
selection in the workspace uses `scenarioRegistry` directly to rebuild the
simulation runtime.

## 6.1 Phase 6 interface architecture

Phase 6 adds no simulation physics. It adds a presentation and interaction layer
over the existing stores, engine events, and analytics modules.

### Workspace modes and shell

- `interfaceStore.workspaceMode` is one of `simulation`, `infrastructure`,
  `experiments`, `analysis`, or `optimization`. The sidebar links act as modes
  of one application: `/simulation` hosts Simulation and Infrastructure;
  `/experiments` hosts Experiments; `/analytics` hosts Analysis and
  Optimization. Mode and tab state live in the stores, not in duplicate routes.
- `Header` shows the route and mode title, a help button that reopens
  onboarding, and the live simulated UTC clock. On screens below `lg` the
  persistent sidebar becomes a modal navigation drawer.
- `AppShell` hosts the single `requestAnimationFrame` simulation clock driver,
  loads saved layer preferences after mount, renders the toast region and the
  onboarding dialog, and closes the mobile drawer on Escape.

### Design tokens and shared UI

- `app/globals.css` defines semantic color, surface, border, text, accent,
  operational-status, spacing, typography, radius, panel-dimension, and timing
  tokens. Shared component classes (`.cf-panel`, `.cf-panel-inset`,
  `.cf-input`, `.cf-btn`, `.cf-btn-primary`, `.cf-btn-danger`, `.cf-badge*`,
  `.cf-section-label`) keep spacing and states consistent.
- `:focus-visible` provides a 2 px accent outline. A global
  `prefers-reduced-motion: reduce` rule collapses animation and transition
  durations. Buttons and links use `touch-action: manipulation`.
- `components/ui/` contains `StatusBadge` and `LinkStatusBadge` (text plus
  symbol plus color, never color alone), `ConfirmDialog` (destructive
  confirmation, Escape close, initial focus on Cancel), and `ToastRegion`
  (polite live region, bounded queue, dismiss buttons).

### Visualization layers

- `types/interface.ts` declares the nineteen `VisualizationLayerId` values, metadata
  labels/descriptions/groups, and `DEFAULT_LAYER_VISIBILITY` (analysis overlays
  off by default to reduce clutter).
- `interfaceStore` owns `layerVisibility`, `toggleLayer`, `setLayerVisible`,
  `saveLayerPreferences`, `applySavedLayerPreferences`, and
  `resetLayerPreferences`. Preferences are stored under
  `conflux:layer-preferences:v1`; corrupt or partial data falls back to defaults.
- `LayerControls` is the viewport popover with grouped checkboxes, Save, Reset,
  Escape handling, and a clear "presentation only" note. Each 3D layer reads its
  flag from the presentation store; no layer writes simulation state.
- Layers: Earth surface and atmosphere (`Earth`), orbital trajectories
  (`OrbitalPath`/`SatelliteLayer`), satellite markers (`SatelliteLayer`),
  ground-station markers (`GroundStationLayer`), active links
  (`CommunicationLinkLayer`), connectivity rings (`connectivityHighlight.ts`
  plus satellite/station layers), coverage grid (`CoverageLayer` using the
  pure analysis coverage sampler), failed infrastructure (offline nodes and
  failed links with failure accents), and analytical/proposal/preview overlays
  (`PreviewInfrastructureLayer`).

### Selection and inspectors

- `selectedEntity` is a discriminated `{ kind, id }` for `satellite`,
  `ground-station`, or `communication-link`. 3D pointer selection, list rows,
  network connection rows, and disruption targets all use this one store path,
  so selections cannot conflict.
- `InfrastructurePanel` is the contextual inspector with shared active-scenario
  selector and three tabs: Inspect (selected object, scenario notes, disruption
  controls, event history, before/after analysis), Manage (satellite and
  ground-station lists/forms), and Network (selected link inspector, live
  network inspector, reference model).
- Inspectors read directly from the active simulation snapshot and render only
  the selected entity's properties. Selected satellites/stations/links are
  labeled in 3D; the selected station highlights incident links, and selected
  nodes/links get consistent accent treatment.
- On screens below `lg`, the context panel body is collapsible from its header
  (`Show`/`Hide`, `aria-expanded`, `aria-controls`). Selecting an object opens
  it automatically. On desktop it is always visible.

### Infrastructure management and working scenarios

- Satellite add/edit/remove use new typed events `SATELLITE_ADDED`,
  `SATELLITE_MODIFIED`, and `SATELLITE_REMOVED`, validated centrally in
  `failures/eventValidation.ts` and applied in `SpaceSimulationEngine` through
  pure `lib/simulation/space/satellites.ts` helpers. Removal cleans incident
  links, failed-link marks, active disruptions, and demand entries. Every
  accepted edit immediately rebuilds the network.
- `SatelliteManager` uses `SatelliteForm` for both add and edit; `GroundStationManager`
  uses the existing `GroundStationForm`; both use the same store/engine path as
  the inspectors, so management logic is not duplicated.
- Working scenario: `loadWorkingScenario(configuration, name)` derives an
  initial `SimulationState` from an immutable `InfrastructureConfiguration` and
  installs it under `WORKING_SCENARIO_ID`. Baseline summaries and
  `createScenarioById` definitions remain unchanged. Reset restores the working
  configuration; leaving the working scenario asks for confirmation because it
  is in-memory only.

### Experiments, feedback, and optimization

- `lib/scenarios/guidedExperiments.ts` defines thirteen guided tracks that reuse
  the eleven registered scenarios (including five advanced scenarios). Challenge
  tracks share a scenario with a different investigative goal.
  `ExperimentCatalog` computes initial metrics with the real engine and shows
  live progress for the active A–C or advanced objective-derived scenario;
  `ExperimentRibbon` repeats compact progress above the viewport.
- `experimentProgress.ts` evaluates steps only from event history, current
  metrics, and baseline metrics. Reset clears all progress.
- `feedbackStore` and `ToastRegion` provide concise feedback for CRUD,
  disruptions/restoration, reset, optimizer completion, layer preferences, and
  experiment loads. Error/warning toasts are also announced through live
  regions; destructive actions use `ConfirmDialog`.
- `OptimizationPanel` runs in the worker, displays live evaluation progress and
  accepted-step count, labels results best-found (not global proof), and can
  apply a selected best-found configuration to a separate working scenario.
- `ResilienceWorkspace` lazy-loads Optimization, Design, Comparison, and Time
  Series panels with `next/dynamic`.
- The simulation timeline shows live event markers and is a real scrubber.
  Seeking pauses playback, steps forward or rebuilds and replays the scenario
  plus recorded user events to the nearest fixed step, and recalculates
  positions, links, outages, metrics, and event history at that timestamp.

## 6.2 Phase 6 extension — CONFLUX Academy

CONFLUX Academy adds interactive education, onboarding, and contextual help over
the existing simulation, network, disruption, analytics, and optimization
modules. It adds no physics and never fabricates simulation outcomes.

### Boundary and flow

```text
real stores (simulation, interface, analytics)
        │ read-only projection
        ▼
TutorialProvider ── buildTutorialObservation ──► tutorialStore.sync()
        │ captures real annotated clicks                   │
        │ [data-tutorial-action] / [data-tutorial-param]   ▼
        └──────────────────────────────────────► pure tutorialEngine.evaluateStepCompletion
                                                           │
TutorialOverlay / AcademyCatalog / ExplanationDialog ◄──────┘
```

- `lib/tutorial/**` is pure TypeScript with no React, Zustand, storage, or
  simulation imports. It contains `types/tutorial.ts` contracts,
  `tutorialMissions.ts` (5 missions / 33 steps), `tutorialEngine.ts` (condition
  evaluation and progress transitions), `observation.ts` (live-state projection),
  `explanationRegistry.ts` (concepts and interface/entity copy), and
  `tutorialStorage.ts`.
- `store/tutorialStore.ts` is created by `createTutorialStore(storage)` returning
  a Zustand hook with `getState`/`subscribe`; `useTutorialStore` uses a
  `StorageAdapter`-backed `tutorialStorage`. It persists progress and records
  session interactions, but never calls simulation or scenario mutation actions.
- `components/tutorial/TutorialProvider.tsx` mounts once in `AppShell`. It
  subscribes to simulation, interface, analytics, and tutorial stores, coalesces
  observation updates through a microtask, skips work when no step is active or a
  step is already validated, and records capture-phase clicks on annotated real
  controls. `useAcademyLauncher` is the only tutorial code that changes workspace
  view/scenario: it loads registered scenarios by id and starts/replays/resumes
  missions.
- `TutorialOverlay` measures the first visible target selector (and skips
  off-viewport/offscreen elements), positions a compact card beside or above/
  below the target, and uses a pointer-events-none spotlight shadow so the
  application stays interactive. Continue is disabled until `stepComplete` is
  true. Optional steps expose Skip; core steps (`allowSkip: false`) do not.
  Pause shows a resume pill; exit hides the overlay while keeping saved position.
- `AcademyCatalog` (`/academy`) lists all five missions with progress, linked
  registered scenario names, concept chips, resume/replay/start actions, and a
  confirmed progress reset. It labels Academy missions as guided tutorials and
  normal experiments as open-ended.
- `components/onboarding/OnboardingDialog.tsx` is a non-modal dismissible
  floating card with three paths: start Academy, open The Missing Satellite, or
  explore independently. First-time dismissal is stored separately.
- `ExplanationButton` + `openExplanationForUser` open `ExplanationDialog` and
  record the opened concept for tutorial validation. `WhatAmILookingAt` is a
  persistent header-triggered help panel showing selected-entity live data,
  interface-element explanations, search across both registries, and an inspect
  mode that reads `data-explain-id` from controls while still allowing clicks.

### Persistence and validation

- Tutorial key `conflux:tutorial-progress:v1` is a versioned JSON envelope on
  the shared `StorageAdapter`, separate from `conflux.scenarios.v1`, working
  scenarios, layer preferences, and onboarding dismissal. `resetProgress` removes
  only this key and leaves simulation and saved scenarios unchanged.
- Saved fields: active mission/step, `stepComplete`, completed mission ids,
  skipped step ids, overlay visibility, paused, started. Corrupt/wrong-version/
  foreign payloads load as no progress; normalization filters unknown ids and
  rejects invalid mission/step pairings.
- Completion conditions are typed: action, viewport, selection, panel,
  parameter change, real user disruption, metric/threshold/baseline comparison,
  optimizer result, event review, explanation opened, and all/any composition.
  A step may also require a scenario id or minimum infrastructure counts; failed
  requirements show a warning and block validation. Next-step rules can branch
  conditionally. Continue never completes an unvalidated step.

### Tests

- `tests/tutorialEngine.test.ts` — mission/step coverage, registry completeness
  and lookup, every condition type, incorrect actions, requirement mismatch,
  Continue gating, optional/core skipping, pause/resume/exit/replay, branching,
  normalization.
- `tests/tutorialPersistence.test.ts` — save/load current step, skips, pause,
  completion, replay, reset, corrupt/version handling, and isolation from
  simulation state and saved scenario storage.
- `tests/tutorialWorkflow.test.ts` — real-engine five-mission workflow including
  scenario loads, satellite selection, a real satellite disable, event review,
  baseline/analytics metrics, and real optimizer execution.
- `tests/tutorialComponents.test.tsx` — onboarding three paths, overlay gating/
  pause/skip/complete, explanation dialog and help panel, inspector explanation
  access, real disable UI action, and provider click-recording wiring.

## 6.3 Phase 7 — Advanced scenarios and complex disruptions

### Boundary and data flow

- `types/environment.ts` defines environmental effects and congestion config/
  assessment. `types/simulation.ts` adds effect events, `environmentalEffects`,
  `scenarioRun`, and link degradation/availability metric fields.
- Scenario definitions remain data in `lib/scenarios/advancedScenarios.ts` and
  are built fresh through the registry; `loadScenario(id, options)` hands the
  initial battery overrides, initial demand, and `scenarioRun` to
  `createSpaceInitialState`. No React component contains scenario-specific
  simulation logic.
- `SpaceSimulationEngine.step()` applies power modifiers from active effects,
  advances power, then processes due scheduled events, due environmental effect
  expiries, and scenario completion on simulated time in a deterministic order.
  Accepted events flow through the existing `processEventSequence` central
  processor and cascade path. `computeNetwork` applies effective satellite
  capacities, link capacity multipliers, temporary interference unavailability,
  and demand surge modifiers inside the existing allocation and metric code.
- `scenarioRun` tracks fired/skipped schedule ids, scenario disruption vs user
  intervention event ids, observed extremes, and first baseline recovery time.
  Observation uses actual engine metrics; no re-simulation or wall-clock reads.
- `scenarioEvaluation.ts` evaluates objectives and builds results/phase
  comparison from state and the scenario definition. `compareScenarioWithConfiguration`
  delegates to the Phase 5 shared-condition comparison.
- `ScenarioPanel` is rendered inside `InfrastructurePanel` only when
  `activeScenario.advancedScenario` exists; it closes over store actions
  (`enableSatellite`, `enableGroundStation`, `updateGroundStation`, etc.) so
  interventions are genuine application events with `source: "user"`.
- `ExperimentCatalog` exposes advanced tracks through the existing guided-track
  pattern; `CongestionOverview` writes only interface-store threshold overrides
  and restarts the scenario with validated population options. Tracks and
  progress are derived from real objective state.

### Visualization

- Four optional layers (`environmentalEffects`, `disconnectedComponents`,
  `degradedCoverageAreas`, `congestedOrbitalRegions`) are presentation-only and
  read engine state/metrics. `EarthScene` composes the new layers; existing
  layers remain default/optional as before. Active-effect rings, degraded/
  temporary/permanent/recovery/overloaded link styling, degraded coverage
  patches, disconnected-component markers, and congested shells are derived from
  model state, not scripted effects.
- `ScenarioTimeline` shows scenario start, scheduled entries, active
  disruptions, recoveries, user interventions, and completion from
  `scenarioRun` and `eventHistory`; it is a read-only event list. Historical
  seeking is handled by the live `SimulationTimeline` scrubber and `seekTo`.

### Tests

- `tests/environmentEffects.test.ts` — effect helpers, weather/power/recovery,
  interference/degradation/temporary outage, demand surge, congestion
  calculations/validation/thresholds, scenario-run factory.
- `tests/advancedScenarios.test.ts` — registry/init, configurable populations,
  schedule ordering/dependencies/skip, determinism, four scenarios through
  completion, objectives/results/interventions/recovery, comparison,
  isolation, existing scenarios.
- `tests/phase7Components.test.tsx` — ScenarioPanel/Timeline/CongestionOverview
  rendering and interactions, recovery visual helpers, independent new layers.

## 6.4 Phase 8 — Infrastructure Intelligence layer

### Boundary and data flow

- **Contracts:** `types/intelligence.ts` defines dependency kinds/edges/profiles,
  criticality measures and formulas, vulnerability categories/severity,
  hypothetical evaluation, stress specs/results/progress/batches, failure
  propagation stages, topology nodes/links/layout, recommendation actions/
  results, and the combined cached report.
- **Pure analytical modules:** `lib/simulation/intelligence/` contains
  `dependencyAnalysis.ts`, `criticality.ts`, `vulnerabilityAssessment.ts`,
  `failurePropagation.ts`, `stressTesting.ts`, `topologyAnalysis.ts`,
  `recommendations.ts`, `hypothetical.ts`, and `intelligenceEngine.ts`. These
  modules import only simulation/analysis libraries, shared types, and each
  other — never React, Three.js, Zustand, or Next.js.
- **Shared graph algorithms:** `communicationGraph.ts` now also exposes
  `getBridges()` (Tarjan low-link) and `getBetweennessCentrality()` (Brandes,
  unweighted undirected) rather than duplicating graph traversal elsewhere.
- **Reuse, not a second engine:** `hypothetical.ts` clones drafts, propagates
  satellite positions at the current absolute simulated time, calls the
  existing `computeNetwork` and `calculateResilienceAssessmentAt` (default 30°
  coverage for speed), and returns fresh arrays. The active simulation state is
  never mutated. `intelligenceEngine.ts` computes and caches the combined
  report (max 4 entries) keyed by a rounded state fingerprint.
- **React boundary:** `hooks/useIntelligenceReport.ts` subscribes to the
  simulation store, trailing-throttles updates by 750 ms, and injects the active
  scenario id and inter-satellite-link setting. It takes `null` options to
  disable work. `components/intelligence/IntelligenceWorkspace.tsx` hosts tabs
  Overview, Dependencies, Vulnerabilities, Stress Testing, and optional
  Topology; `OverviewPanel`, `DependencyExplorerPanel`,
  `VulnerabilityAssessmentPanel`, `StressTestingPanel`, `TopologyPanel`, and
  `RecommendationList` are presentation/UI-state only. The stress panel runs
  synchronous batches in small chunks with browser yields, progress, and
  cooperative cancel.
- **Routing and navigation:** `app/intelligence/page.tsx` renders the workspace;
  `Navigation` adds the sixth workspace mode/link `/intelligence`
  ("Infrastructure Intelligence") and `Header` adds its route title. No new
  simulation store state is added.
- **Scenario integration:** `lib/scenarios/intelligenceFocus.ts` maps each
  advanced scenario to investigation prompts and a suggested tab/test. The
  workspace renders these as guidance only; it does not script findings. The
  Hidden Bottleneck scenario, guided track, progress step, and Academy entries
  use the existing scenario/experiment/explanation systems.

### 3D integration

- New presentation-only layers in `types/interface.ts` (all default off):
  `criticalInfrastructure`, `vulnerableInfrastructure`,
  `dependencyConnections`, `capacityBottlenecks`, and `coverageWeaknesses`
  (19 total layers). `LayerControls` renders them from `LAYER_METADATA` without
  extra code; toggles only alter presentation-store flags.
- `EarthScene` uses `useIntelligenceReport` with overlay options
  (`includeRecommendations: false`, 30° coverage/dependency steps) only when at
  least one intelligence layer is enabled. `SatelliteLayer` and
  `GroundStationLayer` derive critical/vulnerable rings from the report and
  pass flags to existing markers. `IntelligenceOverlayLayer` draws operation-
  route dependency lines (sole/alternative), bottleneck link halos, and
  coverage-weakness points; every highlighted target is selectable and opens
  the existing inspector/selection. `TopologyPanel` provides a separate
  deterministic SVG graph (satellites/stations, active/degraded/failed links,
  critical/vulnerable rings, components) and selects nodes through the same
  interface store. Toggling layers never changes simulation state.

### Tests (Phase 8)

- `tests/intelligence.test.ts` — dependency graph construction and typed edges
  on known small network S–A–B, no invented dependencies, centrality/
  articulation/bridges, criticality measures/formula/determinism, vulnerability
  evidence/severity, topology metrics/layout/fragmentation, all stress-test
  kinds, mutation isolation, propagation stage distinction (including synthetic
  secondary failure), batch limits/progress/cancel/combination caps, tested vs
  untested recommendations validated against direct isolated evaluation, cache
  invalidation, Hidden Bottleneck default vs intervention, scenario focus/
  guided track, Academy concepts, Solar Storm power reserve finding.
- `tests/intelligenceComponents.test.tsx` — layer default-off and simulation
  isolation, overview/dependency/vulnerability/stress/topology panel rendering,
  stress test UI not mutating state, topology selection/inspector handoff, and
  Hidden Bottleneck workspace banner/tabs.
- `tests/advancedScenarios.test.ts` and `tests/phase6Components.test.tsx`
  updated for five advanced scenarios, six workspace modes, and the new
  `/intelligence` navigation link.

## 6.5 Phase 9 — Engineering Design Laboratory

### Boundary and data flow

- **Contracts:** `types/design.ts` defines the serializable `EngineeringDesign`
  (infrastructure using the existing `SatelliteDefinition`/`GroundStation` types,
  budget, constraints, objectives, disruptions, and evaluation settings), saved
  reports, evaluation report/check/sample/objective types, comparison rows,
  optimization settings/result/actions, challenge definitions/evaluations, 3D
  preview classification, and typed Web Worker request/response protocols.
- **Pure design engine (`lib/simulation/design/`):**
  - `designConfig.ts` — defaults, factories from scenarios/blank/challenge,
    satellite and ground-station CRUD and validation, circular orbit field/preset
    helpers, orbit display values, relative cost/capacity helpers, structure and
    pre-evaluation validation, change classification against a baseline,
    duplicate, and deterministic content fingerprint (timestamps excluded).
  - `designObjectives.ts` — six objective definitions (coverage, connectivity,
    resilience, capacity, cost-efficiency, balanced), explicit formulas,
    normalized importance weights, objective values, scoring, and measured
    tradeoff notes.
  - `designDisruptions.ts` — selected disruption tests wrapping the existing
    disruption/stress-testing models (single/multiple satellite failure, station
    outage, interference, demand surge, simplified space weather, compound).
  - `designEvaluation.ts` — isolated deterministic evaluation. It validates
    first and returns an invalid report without simulating when validation
    fails. Otherwise it converts the design to an immutable configuration, calls
    `evaluateConfigurationAtTimes` and `runDisruptionTest`/selected disruption
    helpers on fresh copies, reuses `computeIntelligenceReport`, checks budget/
    count/structure and measured performance constraints, and assembles a
    structured report (coverage, connectivity, capacity, resilience, disruption
    before/after/restored metrics, vulnerabilities, suggestions, conditions,
    reasons, tradeoffs, limitations). Progress callbacks report coarse stages.
  - `designOptimizer.ts` + `designOptimizerText.ts` — deterministic greedy
    hill-climbing with constraint-aware local search. Each iteration rebuilds a
    finite action set from the current configuration using the Phase 5
    candidate generator/action applicator plus phase-shifted copies, station
    additions, orbit adjustments, capacity upgrades, and removals; evaluates
    every candidate through the real isolated evaluation/disruption path; and
    accepts the best improving feasible action under explicit evaluation and
    iteration limits (defaults 80/4, hard caps 500/20). It returns the
    best-feasible configuration found plus actions, improvements, tradeoffs,
    limit reason, and the best-found-not-global-proof note; the input is never
    mutated.
  - `designComparison.ts` — row builder, equivalent-condition checks, advantages,
    tradeoffs, and disruption comparisons from two stored reports.
  - `designChallenges.ts` — four calibrated challenge definitions (fixed
    thresholds/budgets/counts) whose `createInitialDesign` and `evaluate` derive
    completion strictly from real reports.
- **Workers and hooks:** `workers/designEvaluation.worker.ts` and
  `workers/designOptimizer.worker.ts` run the pure functions off the main thread
  and emit progress/result/error messages. `hooks/useDesignEvaluation.ts` and
  `hooks/useDesignOptimization.ts` manage worker lifecycle, progress, and
  cancellation; when `Worker` is unavailable they fall back to a main-thread
  `setTimeout` task (`cancel` invalidates the run id). They never touch the
  active simulation store.
- **State and persistence:** `store/designStore.ts` owns the saved design/report
  lists, the working draft, saved fingerprint for dirty tracking, latest
  evaluation report, challenge evaluations, and the pending optimizer proposal.
  `lib/storage/designStorage.ts` persists `{ version: 1, designs, reports }` at
  `conflux.designs.v1` through the existing `StorageAdapter`, validates
  envelopes on read, treats corrupt/foreign data as empty, reports write
  failures as booleans, and removes a design's reports with it. Evaluation does
  not save automatically; reports persist only through an explicit Save report
  action. Editing the draft clears any pending optimizer proposal; applying a
  proposal requires an explicit `acceptOptimizationProposal()` call and checks
  the current draft fingerprint against the optimizer baseline.
- **React workspace:** `/design` renders `components/design/DesignLaboratory.tsx`,
  which hosts the five stages, design library/toolbar, warnings, progress/
  cancel states, and scene panel. Stages are `ObjectivesStage` (identity, primary
  objective, formulas, target regions/coverage definition, weights, budget/cost
  model/constraints, live summary, challenge panel), `InfrastructureStage`
  (satellite/station inventory, validation-safe editors, duplicate/remove/select,
  placement), `OrbitalNetworkStage` (selected satellite orbit editor with
  presets and calculated period/speed, plane grouping, inter-satellite links,
  update interval), `SimulateStage` (pre-evaluation checks, evaluation settings,
  disruption checkboxes, run/cancel, optimizer panel), and
  `EvaluateCompareStage` (report, compare, and saved-report tabs). New shared
  primitives live in `components/design/ui.tsx`; geographical placement uses
  `GeographicPicker.tsx` (map click plus validated lat/lon fields).
- **3D design preview:** `DesignScene.tsx` is a separate React Three Fiber
  canvas driven by the draft, optional baseline and optimizer proposal, and a
  preview-time slider; it does not use the active simulation state.
  `Earth.tsx` gained an optional `clockOverride` prop (default behavior
  unchanged). Positions/links/coverage come from the real circular propagator,
  GMST/coordinate transforms, visibility/network model, and coverage sampling.
  Satellites/stations are classified as existing, added, or modified against the
  baseline; optimizer output is drawn as a violet proposed overlay. Globe
  placement raycasts the Earth sphere and converts through the shared
  geodetic/ECI transforms. Layer buttons use the shared presentation-only
  `interfaceStore.layerVisibility` flags.
- **Navigation and Academy:** `WorkspaceMode` includes `"design"`; `Navigation`
  adds `/design` ("Design Lab") and `Header` adds its title. The explanation
  registry adds ten Phase 9 concepts and workspace/panel interface explanations,
  with contextual `ExplanationButton` chips in the lab.

### Tests (Phase 9)

- `tests/design.test.ts` — satellite/station CRUD and immutability, orbit and
  geographic validation, storage envelope/corruption/failure, relative costs/
  budgets/capacity, constraint validation, objective formulas/weights/tradeoffs,
  deterministic isolated evaluation and active-simulation isolation, invalid
  reports, seven disruption scenarios, comparison and equivalent-condition
  checks, optimizer limits/determinism/caps and non-mutation, store save/open/
  duplicate/delete/report flow and proposal staleness guard, challenge metadata,
  and all four challenges solved from initial state through evaluation.
- `tests/designWorkspace.test.tsx` — five-stage rendering, baseline startup,
  infrastructure edit/save/dirty flow, challenge startup, fallback evaluation to
  the structured report, and active-simulation isolation.

## 6.6 Phase 11 — Operations Control, mission planning, and dynamic resource management

### Boundary and data flow

Phase 11 adds an optional operations layer without creating a second simulation.
The contracts live in `types/operations.ts`; optional `operations` state,
`OPERATIONS_*` simulation events and demand-profile fields extend the existing
`SimulationState`, `SimulationEventPayloads`, network types and engine event
validation. Pure logic lives in `lib/operations/**` and depends only on
`types/**`, existing pure simulation/shared modules and scenario helpers — no
React, Three.js, Zustand or Next.js imports.

Flow:

1. `store/operationsStore.ts` ensures an operations run, schedules/cancels
   events, edits policy/demand, manages missions, tests interventions in
   isolation and applies an intervention only on explicit request. Every
   mutation dispatches typed events to the existing engine and then calls
   `simulationStore.syncFromEngine` to publish the resulting snapshot.
2. `SpaceSimulationEngine` owns operations state advancement. On initialization
   or reset it installs the scenario's `operationsSetup` (or a requested setup)
   and scenario events. On each fixed step it executes due events in
   `OperationsEventScheduler` order (scheduled simulated time, then id),
   revalidating live conditions before applying effects. It rebuilds the real
   network (passing an optional operations allocation model to `computeNetwork`),
   records telemetry at the configured simulated interval, and marks run
   completion.
3. `SimulationOrchestrator` observes completed operations state and pauses the
   shared clock at the end of the operational period, just as an explicit pause
   event would.
4. Pure analytics, mission evaluator, warnings, recommendations, intervention
   evaluator and challenge evaluator read `SimulationState` and its recorded
   operations telemetry. They never mutate the engine.
5. `components/operations/*` renders the shared `SimulationViewport`, a
   six-metric overview, contextual panel tabs, event notifications, time
   controls and the Academy tutorial launcher. The sidebar/header route metadata
   adds `/operations` as an eighth workspace mode.

### Scheduler and event semantics

- Scheduled events are stored in `operations.schedule` with typed parameters,
  status (`scheduled`/`completed`/`failed`/`cancelled`), validation and result.
- Events at the current simulated time execute during dispatch; future events
  execute on the step that reaches their scheduled time. Cancellation is allowed
  only before execution and is rejected for scenario-sourced events.
- Start events for maintenance/repositioning generate deterministic completion
  events (`${id}-completion`) of the matching completion type. Completion event
  payloads require scheduler generation; user submissions are rejected.
- Live validation failures record `failed` with a reason and do not mutate the
  target. No event executes twice.
- At run completion, pending events are cancelled, unfinished maintenance is not
  counted as completed, the clock is auto-paused, and results remain available.

### Resource and mission models

- Demand profiles are stored per node key by priority. `DemandModel` and
  `CommunicationAllocator` integrate into `computeNetwork`'s optional
  `operationsAllocation` path, so visibility, graph construction and capacity
  limits stay in one place. Policies are `priority` (global strict class order),
  `proportional` (per-link proportional share) and `throughput` (link-id order,
  priority within each link). Link results expose offered/allocated/unserved
  demand, overload and per-class rows; network metrics expose totals.
- `ResourceManager` builds six transparent categories (power, capacity,
  satellites, station availability, illustrative budget units, maintenance
  slots) with cost rules from `lib/operations/core/OperationsConfig.ts`.
- Maintenance preview reuses dependencies from the live network and runs an
  immediate window through an isolated engine copy for tested consequences;
  future windows are labeled as not tested.
- `MissionTemplates` provides five templates; `MissionEvaluator` computes
  window metrics from recorded telemetry samples plus the live state only when
  evaluation time is inside the window. Success/failure conditions are typed
  metric comparisons; finished windows are evaluated from recorded samples and
  never from a manual completion flag.
- `OperationalWarnings` and `OperationalRecommendations` are deterministic rule
  evaluators. `InterventionEvaluator` runs a typed intervention on a deep copy
  of state through an isolated engine, labels results measured/tested/predicted,
  and never touches active state. Explicit apply dispatches real events.
- `lib/operations/challenges/operationsChallenges.ts` defines four challenges
  backed by registered scenarios (`lib/scenarios/operationsScenarios.ts`) and
  evaluates criteria from real telemetry and final live state.

### UI, tutorial and integration

- `OperationsWorkspace` reuses `SimulationViewport`/`EarthScene` and the shared
  time controls; the right panel has Missions, Schedule & Timeline, Assets,
  Maintenance, Communication Resources, Decision Support, Operational Analytics
  and Operations Challenges tabs. Progressive disclosure is used for help,
  mission briefs, maintenance previews, challenge details and analytics cards.
- The Design Laboratory's "Operate saved design" loads a working-scenario copy
  (`loadWorkingScenario`) and routes to `/operations`; saved designs, reports
  and drafts are untouched. `ExperimentCatalog` lists the four operations
  challenges and opens their scenarios in Operations Control. Scenario loading
  and reset keep existing experiments and scenarios unchanged.
- The operations tutorial is a sixth six-step mission (`operations-control`) in
  `lib/tutorial/operationsTutorialMission.ts`, included via
  `ALL_TUTORIAL_MISSIONS`; `TUTORIAL_MISSIONS` remains the original five
  missions/33 steps. Completion conditions use real selections, route/workspace,
  accepted store actions and mission evaluation. Progress storage is additive
  and backward-compatible. `explanationRegistry.ts` adds operations-control,
  mission-planning and maintenance-scheduling concepts and extends the existing
  resource-allocation explanation for priority allocation.

### Tests (Phase 11)

- `tests/operationsScheduler.test.ts` — timing/order/no-duplicate/live
  rejection/pause/acceleration/reset/completion auto-pause.
- `tests/operationsAssets.test.ts` — satellite and station operations,
  maintenance, capacity changes and repositioning.
- `tests/operationsResources.test.ts` — allocation policies, overloaded links,
  unserved demand, demand/policy edits, budget categories and maintenance
  previews.
- `tests/operationsMissions.test.ts` — templates, validation, real-window
  evaluation, success/failure/scheduled/active behavior and determinism.
- `tests/operationsDecisionSupport.test.ts` — warnings, recommendations,
  isolated tests, explicit apply and unsupported interventions.
- `tests/operationsChallenges.test.ts` — definitions/scenarios, live criteria,
  real Challenge 2 completion and Challenge 1 baseline failure.
- `tests/operationsIntegration.test.ts` — store actions, demand seeding,
  reset, saved-design preservation, existing scenarios and tutorial logic.

See `docs/OPERATIONS.md` for the operator-facing model and simplifications.

## 6.7 Phase 12 — Real-World Space data, tracking, comparison, and Digital Twin

### Boundary and data flow

Phase 12 adds real-world catalog data without creating a second simulation
engine. Pure logic lives in `lib/real-world/**` and `types/realWorld.ts` with no
React, Three.js, Zustand, or Next.js imports:

```text
Public GP/OMM or bundled snapshot
  → source adapter (CelesTrak / Space-Track / bundled / TLE import)
  → GP/TLE parser → DataValidator (range/checksum/duplicate rules)
  → SatelliteRecord (sourced elements + provenance + CALCULATED derivations)
  → PropagationService → SGP4Propagator (satellite.js) → TEME state
  → CoordinateTransform (TEME/ECI → ECEF via GMST → geodetic/scene)
  → RealWorldScene (R3F), inspector, pass predictor, analytics, comparison
```

- `app/api/real-world/catalog/route.ts` is the only server-side data path. It
  accepts whitelisted `source=celestrak|spacetrack|bundled-snapshot`, optional
  `refresh=1`, keeps per-source module-scoped `MemoryCatalogCache` (2 h TTL),
  reads optional Space-Track credentials from server environment variables, and
  returns `Cache-Control: no-store`. Source failures still return a usable
  labeled fallback payload; malformed requests return 400.
- `DataIngestionService.loadRealWorldCatalog` is UI-independent and accepts
  injected `fetchImpl`, cache, clock, credentials and category map for tests.
  Delivery modes are `network`, `cache`, `bundled-fallback`, and (for the
  client-only local import) `imported`.
- `store/realWorldStore.ts` owns client state: catalog load/refresh/import,
  browser cache, search/filter/sort, selected satellite, playback clock,
  observer selection, pass prediction, analytics highlight, comparison, and an
  isolated `DigitalTwinManager` instance. It never writes catalog data into the
  default simulation store or design store.
- `components/real-world/**` renders the shared 3D scene and compact panels.
  `RealWorldScene` reuses the existing `Earth`/`SpaceEnvironment` rendering
  conventions and an Earth rotation override to match the selected real-world
  calculation time; `DigitalTwinScene` uses the shared scene for the isolated
  twin state. Heavy local scenes are dynamically imported client-side.

### Tracking, passes, comparison, Digital Twin

- `tracking/ObserverGeometry.ts` computes ENU look angles from propagated ECEF
  positions (`atan2` elevation/azimuth, slant range, threshold visibility).
  Preset city observers are ASSUMED.
- `tracking/PassPredictor.ts` samples at 30 s by default, detects elevation
  threshold crossings, refines rise/set with bisection (0.25 s) and maximum
  elevation with golden-section search, and returns CALCULATED approximate
  passes plus chart/sky-path/timeline samples. In-progress-at-start and
  not-setting-before-end passes are skipped with an explanatory note.
- `comparison/RealWorldComparison.ts` reuses `calculateGeographicCoverage`
  (30° grid, ≥10° elevation, single snapshot) and produces bare real-world,
  saved-design, and custom circular sides with explicit deltas and limitations.
- `digital-twin/DigitalTwinFactory.ts` builds an equivalent circular orbit per
  selected real record (same semi-major axis, inclination, RAAN; eccentricity 0;
  argument of latitude initialized from ω+M and advanced by circular mean
  motion to the twin epoch) and hypothetical stations. `DigitalTwinManager.ts`
  creates private `SimulationConfig`/`SimulationClock`/`SpaceSimulationEngine`/
  `SimulationOrchestrator` instances, exposes load/run/step/pause/speed/reset and
  disable/restore actions, and labels all materialized capabilities ASSUMED.
  It imports no global store and cannot mutate catalog records, saved designs,
  or the active default simulation.
- `analytics/CatalogAnalytics.ts` computes only from loaded records: altitude
  and inclination bins, orbit/category counts, population cells, and filtered
  ID groups for 3D highlighting.
- Four guided experiments and a six-step first-time introduction use explicit
  completion criteria tracked from real user actions (`lib/real-world/experiments`
  and `intro`) rather than click-through claims.

### Labels and limitations

All new UI and data carry REAL DATA / CALCULATED / SIMULATED / ASSUMED labels.
Public orbital data does not contain operational status, health, capacity,
power, mission priority, or actual link information. TEME is treated as the
existing CONFLUX ECI frame without J2000/GCRF rotation; geodetic conversion is
spherical Earth. Live CelesTrak/Space-Track network access was not verified in
the development environment; adapters are tested with injected fetches and the
application falls back to labeled cache/bundled data. Details are in
`docs/REAL_WORLD_SPACE.md`, `docs/SIMULATION_MODELS.md` §4.9, and
`docs/DEVELOPMENT_ROADMAP.md`.

### Tests (Phase 12)

- `tests/realWorldIngestion.test.ts` — parsing/OMM/TLE checks, validation,
  rejection, duplicate handling, provenance/freshness, cache reuse/isolation,
  CelesTrak/Space-Track injected-fetch behavior, bundled fallback, search/sort.
- `tests/realWorldPropagation.test.ts` — official Vallado SGP4 reference
  vectors, epoch/time handling, transforms, expired/invalid errors, warnings,
  batch safety and trajectory sampling.
- `tests/realWorldTracking.test.ts` — ENU look angles, thresholds, SGP4
  consistency, pass horizon/max refinement, cadence stability, polar no-pass
  geometry, expired-data notes and playback clock.
- `tests/realWorldTwinExperiments.test.ts` — analytics, geometric comparison,
  circular-orbit conversion, Digital Twin engine/isolation/reset/actions,
  experiment progress and intro.

## 6.8 Phase 13 — Space Sustainability, orbital debris, and conjunction analysis

Phase 13 adds a dedicated `/sustainability` workspace and pure analytical modules
under `lib/sustainability/**` with contracts in `types/sustainability.ts`. It
reuses Phase 12 ingestion/API/provenance and the single `SGP4Propagator` for
real catalog objects, and adds an elliptic two-body Kepler propagator
(`lib/simulation/space/twoBodyKepler.ts`) for hypothetical satellites, seeded
fragments, and post-maneuver trajectories; no second SGP4 exists.

- **Catalog extension:** `RealSatelliteCategory`/`RealSatelliteRecord` add
  `cataloged-debris`, `rocket-body`, `inactive-satellite`, and `other-object`
  with classification source and optional physical fields (unknown stays
  `null`). `lib/sustainability/catalog/**` maps real records immutably to
  `OrbitalObject` and keeps hypothetical/fragment objects isolated in a
  registry. `app/api/real-world/catalog/route.ts` accepts CelesTrak-only
  whitelisted groups (active/debris/rocket-bodies and three debris clouds),
  caps responses at 300 sampled records with a warning, and keeps the 2 h
  per-source cache and labeled fallback. TLE-import classification is an
  explicit user assumption. Source status is never inferred from elements.
- **Environment:** `lib/sustainability/environment/**` defines documented
  altitude exploration regions (LEO ≤2,000 km apogee, GEO belt ±200 km around
  35,786 km mean altitude, MEO below GEO, high/HEO for eccentric or above-GEO
  geometry), mean-altitude shell density (objects per million km³ using
  spherical-Earth shell volume), altitude × inclination counts, filters
  (name/id/category/altitude/inclination/eccentricity/period), and population
  summaries. Density is not flux or collision risk; sampled catalogs are
  labeled.
- **Conjunction screening:** `lib/sustainability/conjunction/**` implements a
  deterministic pipeline independent of React: radial-interval broad phase with
  a 100 km guard, canonical pair ordering and caps (default 500, max 2,000),
  sample-step bounds (≤7-day interval, default 60 s, ≤200,000 samples/pair),
  local minima in valid sample runs, golden-section refinement over adjacent
  samples, deduplication, deterministic sorting, progress/cancel batches, and a
  versioned JSON report. Real objects use SGP4, hypotheticals use two-body
  Kepler, both evaluated at identical UTC times in the common ECI frame.
  Records carry `operationalAssessment: false`, `uncertaintyAvailable: false`,
  `collisionProbability: null`, and
  `calculationLabel: "geometric-conjunction-screening"`. A shared separation
  series samples propagated positions for the inspector chart.
- **Avoidance lab:** `lib/sustainability/avoidance/**` validates isolated
  maneuvers (impulsive RTN Δv or element adjustment), propagates the modified
  two-body state after the burn, and compares original screening closest
  approach, same-interval baseline, and modified closest approach on a common
  time span. Propellant uses the rocket equation with user ASSUMED wet mass/Isp;
  coverage reuses the existing 30° / ≥10° single-snapshot grid; original records
  are never changed (`catalogModified: false`); saved proposals are session-only.
- **Debris lab:** `lib/sustainability/debris/**` generates seeded fragments
  (mulberry32 via `createSeededRandom`) at the parent state with impulsive RTN
  velocity spreads, discards non-elliptic/perigee-below-100 km fragments, and
  propagates fragments with two-body Kepler. Reports cover local population,
  density, pair workload, and new geometric close approaches; cascades trigger
  only on actual modeled fragment-base encounters within bounded generations,
  fragment counts, intervals, and ASSUMED collision radius.
- **Long-term model and challenge:** `lib/sustainability/sustainability/**`
  runs deterministic annual mean-field accounting of deployment, retirement,
  disposal compliance/delay, natural decay, scenario debris generation, and
  optional removal with lead time/success/cost. Policies A–D are fixed
  illustrative presets; comparisons are component-by-component with no
  composite score. Clean Up Earth's Orbit evaluates four documented criteria
  (debris reduction ≥10%, active retention ≥45%, resource ≤60,000, screening
  workload reduction ≥10%) against a no-intervention baseline and exposes
  tradeoffs. Screening/collision metrics remain `null` unless actual results
  are supplied.
- **Workspace and integration:** `store/sustainabilityStore.ts` owns loaded
  real catalog snapshots, isolated hypotheticals/fragments, filters/layers,
  async screening job/progress/cancel, inspector series, maneuver proposals,
  scenario/policy runs, challenge result, and experiment activity.
  `components/sustainability/**` renders the 3D scene and five tabs.
  `DesignReportView` adds an optional orbital sustainability check from the
  design inventory; `DesignComparisonPanel` adds population comparison;
  `IntelligenceWorkspace` adds a sustainability signals section;
  `OperationsWorkspace` Resources adds a read-only avoidance maneuver review
  against budget constraints without auto-booking; `ResilienceWorkspace`
  Analysis adds a Sustainability tab reading shared store results. Academy
  explanations were extended with orbital sustainability concepts.
- **Guided experiments:** four action-progress tracks in
  `lib/sustainability/experiments/sustainabilityExperiments.ts` use actual
  screening, separation series, maneuver, scenario, policy comparison, and
  cleanup calculations.

Known Phase 13 limits: no covariance/uncertainty or collision probability;
geometric screening only; TEME treated as ECI without J2000/GCRF rotation;
two-body propagation omits perturbations; SGP4 vs two-body differences affect
maneuver deltas; fragmentation, physical properties, cascade radius, and cost
assumptions are simplified/ASSUMED; long-term counts are mean-field expected
values, not forecasts; group catalogs are capped at 300 sampled records; live
network access was not verified. Details are in
`docs/SPACE_SUSTAINABILITY.md` and `docs/SIMULATION_MODELS.md` §4.10.

### Tests (Phase 13)

- `tests/sustainabilityEnvironment.test.ts` — classification/regions, catalog
  categories and immutability, registry/filtering, population and density from
  selected objects including missing-data handling.
- `tests/sustainabilityConjunctionManeuver.test.ts` — analytical close-approach
  reference, deterministic/async/cancel screening, validation and invalid
  propagation handling, broad-phase filtering, separation series, report,
  maneuver RTN/element evaluation, catalog non-mutation, unsupported rejects.
- `tests/sustainabilityDebrisModel.test.ts` — seeded deterministic fragments,
  unique ids/lineage/isolation, propagation, impact and bounded cascade,
  scenario validation/determinism, policy differences, cleanup criteria and
  tradeoffs, experiment progress.
- `tests/sustainabilityIntegration.test.ts` — injected-fetch group retrieval,
  cap/cache immutability, and full store workflow including screening,
  inspection, maneuver proposals, scenarios, challenge, experiments, debris,
  and real-catalog isolation.

## 6.9 Phase 14 — Autonomous Space Systems and multi-agent coordination

### Boundary and data flow

Pure agent logic lives in `lib/agents/**` with contracts in `types/agents.ts`;
no module in that tree imports React, Next.js, Zustand, or Three.js. The
`store/autonomyStore.ts` owns runtime instances and command ports. The active
port dispatches typed events through the existing simulation store/engine and
operations store; isolated comparison and Design Lab ports use fresh
`SpaceSimulationEngine` instances; Digital Twin uses the existing isolated twin
state/clock. No satellite or ground-station model is duplicated, and every
accepted operational action changes state through the existing simulation.

```text
SimulationStore / OperationsStore / RealWorldStore (Digital Twin) / SustainabilityStore
        │  actual simulation state
        ▼
AgentRuntime.tick
  ObservationService ──► StateEstimator ──► candidate generation + validation
        │                                         │
        │                                   DecisionEngine + policy selection
        │                                         │
        │                             centralized authorization / approval
        │                                         │
        │                       ConflictResolver + MessageRouter reservations
        │                                         │
        └────────────── AgentCommandPort ◄── approved action execution
                                  │
                                  ▼
                    existing engine events / operations controls
```

### Runtime, policies, and execution

`AgentRuntime` runs at the configured simulated-time decision interval, default
5 s, with a 20 s action cooldown and 2 s message hop delay. It generates
candidates from observed state only, validates capabilities, budgets, targets,
operations-layer availability, and constraints, then selects with rule-based,
priority-based, utility-based `U = w₁P + w₂R + w₃C − w₄K`, or cooperative
policies. Every decision records trigger, observations used, candidates and
scores, feasibility, constraints, selection reason, expected result, actual
result, authorization, execution event id, and conflict outcome. Utility
explanations show the actual weight × score arithmetic.

### Communication, tasks, and coordination

Messages are typed records routed by deterministic breadth-first search over
active modeled links. Satellite/station agents anchor to their assigned node;
global agents use a virtual control node connected only to operational ground
stations. Routing reserves required capacity on every path link, adds link
latency and hop delay, ignores duplicate ids, and revalidates routes at delivery
time. Failed/disconnected messages release reservations and are recorded.

`TaskManager` validates task transitions and completion/failure from actual
state; `TaskDependencies` rejects self/cyclic dependencies and reports blockers;
`TaskScheduler` assigns only reachable, unpaused, capable, nonfailed agents,
using workload and type affinity. `ConflictResolver` orders proposed actions by
priority, risk, agent id, target key, and decision id; non-low-risk actions
reserve exclusive target keys per cycle and conflicting later proposals are
deferred with reasons.

### Authorization, human oversight, and adaptation

`ActionAuthorization` centrally maps action metadata and autonomy Levels 1–4 to
blocked, allowed, or approval-required outcomes. Restricted actions always
require approval and unsupported restricted execution never occurs. Approvals,
rejections, overrides, pause/resume, autonomy disable, approval-rule changes,
and adaptation resets are audited in the runtime snapshot. Policy adaptation
moves weights and risk tolerance by bounded deterministic steps from recorded
outcomes, logs each change, preserves capabilities/approval rules, and can be
reset; it is not machine learning.

### Comparison and evaluation

`PolicyComparison` creates fresh isolated engines for each configuration using
the same scenario, initial simulation state, event sequence, demand baseline,
and duration. `DesignAutonomy` builds an isolated scenario from an engineering
draft and compares monitoring-only vs configured autonomy without mutating the
draft. Metrics derive from actual tasks, decisions, messages, audit entries,
and runtime durations. `autonomyExperiments.ts` evaluates four experiments and
the eight-step tutorial from real activity and snapshot state.

### Workspace and integrations

`AutonomyWorkspace` provides five areas: Agent Network, Agent Configuration,
Mission Coordination, Decision Analysis, and Autonomy Laboratory. The existing
3D Earth hosts `AgentOverlayLayer` (actual agent rings, message/coordination
lines, selected/alert labels). `AutonomyRuntimeTicker` drives simulated-time
cycles. Integrations add an Autonomy tab to Operations Control and Analytics, an
Autonomy subtab to Design Lab, and links/notices in Digital Twin, Sustainability,
Intelligence, and Academy. Agent warnings remain distinct from analytical
findings and never claim certified collision avoidance or real spacecraft
autonomy.

### Tests (Phase 14)

- `tests/agentsCore.test.ts` — lifecycle validation, fixed capabilities,
  deterministic catalog, utility formula/explanation, authorization rules,
  identical-condition decisions, constraints, bounded/reversible adaptation,
  task dependency/completion validation, policy/strategy comparison isolation,
  experiment/tutorial evaluation, and Design Lab non-mutation.
- `tests/agentsCoordination.test.ts` — actual-link routing, capacity, duplicates,
  delay, disconnection, delivery revalidation, capability-only task assignment,
  deterministic conflict arbitration, approval execution, rejection, override,
  pause/disable prevention, and modeled disruption recovery.
- `tests/agentsStoreIntegration.test.ts` — active simulation initialization,
  operations activation, saved-design storage preservation, agent creation,
  policy updates, simulation start, and activity tracking.

## 6.10 Phase 15 — Unified platform architecture and workspace consolidation

Phase 15 restructures navigation and workspace composition without rewriting
the simulation engine, models, scenarios, or persistence. See
`docs/WORKSPACE_CONSOLIDATION.md` for the full audit, feature mapping, and
compatibility rules.

### Four-environment shell and navigation

- `lib/navigation/environments.ts` is a pure presentation model: environment
  ids/labels/purpose, contextual tool definitions, query parses, href builders,
  `LEGACY_ROUTE_MAP`, and `environmentForPathname(pathname, workspaceMode)`.
  `lib/navigation/environmentUi.ts` re-exports client-safe helpers plus
  `replaceQueryParamSafe` (history.replaceState, no Next navigation reset).
- `components/layout/Navigation.tsx` renders exactly the four primary
  environments (`PRIMARY_NAV_ENTRIES`): Simulation, Engineering, Intelligence,
  Explore. Internal tools are sub-navigation inside each environment
  (`components/environments/EnvironmentFrame.tsx`).
- Canonical server pages `/engineering`, `/intelligence`, and `/explore` await
  `searchParams` and pass parsed initial tool/section/view into client wrappers
  (`EngineeringEnvironment`, `IntelligenceEnvironment`, `ExploreEnvironment`).
  Wrappers derive the active tool from the initial prop plus an optional local
  selection override, synchronize the existing `interfaceStore.workspaceMode`
  (and analytics tab where relevant), and render existing workspaces without
  copies of their state.
- `/` renders `components/landing/LandingPage.tsx`: concise introduction, Open
  Simulation CTA, Continue your work (active scenario/time, recent environment,
  saved counts, Academy progress), four-environment overview, recommended
  experiments from `guidedExperiments`, and Academy entry.
- Legacy routes remain as compatibility wrappers:
  `/design` → Engineering Designer; `/operations` → Engineering Planner;
  `/analytics` → direct `ResilienceWorkspace` (keeps its internal
  Analysis/Optimization switch for tutorials and deep links); `/autonomy` →
  Intelligence Autonomy; `/real-world`, `/sustainability`, `/academy`,
  `/experiments` → Explore sections.

### Simulation composition and contextual inspectors

- `SimulationWorkspace` now composes `SimulationTopBar` (scenario name/status,
  `SimulationControls` transport/step/speed, elapsed/UTC time, Save/Load saved
  scenario, Tools toggle), `ExperimentRibbon`, `SimulationViewport`, optional
  overlay `SimulationToolPanel` (embedded `LayerControls` checklist, list
  shortcuts, settings, `ScenarioPanel`, `DisruptionPanel`, `EventHistory`,
  `DisruptionAnalysis`), `SimulationTimeline`, and the right-hand
  `InfrastructurePanel`. The tool panel is closed by default; while open, the
  viewport hides its floating Layers button to avoid duplicate controls.
- `components/simulation/SimulationTopBar.tsx` uses the existing
  `conflux.scenarios.v1` schema via `lib/storage/savedScenarioConfiguration.ts`
  (`savedScenarioFromSimulation`, `configurationFromSavedScenario`) and
  `scenarioStore`/`simulationStore.loadWorkingScenario`. Existing saved data is
  not migrated or rewritten.
- `InfrastructurePanel` Inspect tab is the shared contextual inspector:
  `SatelliteInspector`, `GroundStationInspector`, `LinkInspector`, plus Phase 15
  `AgentInspector` and `GroupInspector`. Inspect sections are Overview, Technical
  details, Relationships, and Actions where meaningful; link inspectors omit
  orbital data. Orbital-plane groups are derived live with
  `getCircularOrbitPlaneKey` (`useOrbitalPlaneGroups`) and are not stored.
- `interfaceStore` adds presentation-only `selectedAgentId` and
  `selectedGroupKey` with `selectAgent`/`selectGroup`; `selectEntity` clears
  agent/group selection, and agent/group actions clear entity selection through
  call order. `AgentInspector` reads the existing `useAutonomyStore` snapshot and
  invokes real `setAgentPaused`, selection, tab, and navigation actions.
- `hooks/useInspectInSimulation.ts` provides the cross-environment transition:
  convert vulnerability/node keys (`primaryAffectedSelection`,
  `entitySelectionFromNodeKey`), select the entity in `interfaceStore`, set the
  Inspect tab and infrastructure mode, and push `/simulation` without touching
  the simulation runtime. Used from Intelligence Overview, Dependency Explorer,
  Vulnerability Assessment, and Topology.
- `DigitalTwinPanel` adds **Open in Simulation**: `configurationFromRuntimeState`
  copies the twin's current definitions into a separate working scenario labeled
  SIMULATED from real geometry, selects the first satellite, and routes to
  `/simulation`; real catalog records, saved designs, and saved scenarios stay
  unchanged.
- Recent work is recorded by `AppShell` through `recordRecentEnvironment` in
  `lib/storage/recentWorkStorage.ts` under the separate versioned key
  `conflux.recent-work.v1`, with strict validation and safe fallback for corrupt
  or future-version data. Existing storage keys are untouched.

### Onboarding, tutorials, and responsive usability

- `OnboardingDialog` offers **Start Learning** (introductory Academy mission),
  **Explore a Simulation** (The Missing Satellite), **Start Building**
  (Infrastructure Designer with baseline design), and **Skip for now**, and stays
  reopenable from the header `?` button.
- Academy mission 4 targets the Intelligence sub-navigation/Resilience & Risk
  instead of the removed Analysis sidebar link; mission 5 targets Engineering
  Optimization/legacy Analysis switch. Completion conditions that depended on
  removed sidebar links were relaxed while preserving existing legacy-route
  workflow tests.
- Responsive behavior reuses the existing drawer/sidebar, 54dvh small-screen
  viewport, bottom-sheet context panel, wrapping sub-navigation, and responsive
  landing grid. The desktop layout is not scaled down for mobile.

### Tests (Phase 15)

- `tests/phase15Architecture.test.tsx` — four-environment model and legacy route
  resolution; Engineering/Intelligence/Explore wrapper tool switching and shared
  mode synchronization; legacy page wrappers; landing content, recent-work
  resume, and recommended experiment start; state-preserving Inspect in
  Simulation hook and vulnerability selection helpers; AgentInspector and
  GroupInspector sections/actions; contextual panel agent integration; saved
  scenario conversion round trip; recent-work validation/fallback and isolation
  from existing storage keys.
- Updated `tests/phase6Components.test.tsx` primary navigation assertions for
  exactly four entries, and `tests/tutorialComponents.test.tsx` onboarding
  assertions for the three new entry points plus Start Building.

## 6.11 Phase 16 — high-fidelity Earth rendering and geography

Phase 16 replaces the basic textured sphere with a layered planetary renderer
and geographic inspection system. It does not rewrite orbital mechanics,
simulation time, coordinate transforms, ground-station placement, link
calculations, or coverage models. The full audit and architecture are in
`docs/EARTH_RENDERING_ARCHITECTURE.md`; datasets in
`docs/GEOGRAPHIC_DATA_SOURCES.md`; performance in `docs/RENDERING_PERFORMANCE.md`.

### Boundary and data flow

```text
simulationStore (clock) ──► Earth group rotation by GMST
simulationState ──► Satellite/Station/Link/Coverage layers (unchanged)
clock ──► lib/geography/solarPosition (presentation-only)
               └─► SpaceEnvironment light + EarthLighting shared uSunDirection
               └─► surface shader, clouds shader, atmosphere shader

interfaceStore.layerVisibility ──► EarthLayerManager / geography layers
earthStore (quality, opacity, mode, geo selection, focus requests)
               └─► texture tier, LOD, shader uniforms, camera controller

EarthTextureManager (manifest per tier) ──► hooks/useEarthTextures (load/swap/dispose)
Natural Earth JSON (110m bundled, 50m lazy at High) ──► boundaries/grid/labels/lookup
elevation texture/grid ──► visual terrain shader + inspection only
```

Key boundaries:

- `lib/simulation/**` is unchanged except two pure direction helpers
  (`eciToSceneDirection`, `sceneToEciDirection`) in `coordinateTransforms.ts`;
  it never imports `lib/geography/**`, `lib/rendering/**`, Three.js, React, or
  Zustand.
- `lib/geography/coordinateTransforms.ts` wraps the existing simulation
  transforms (geodetic ↔ ECEF ↔ ECI ↔ scene, Earth-local frame, GMST).
- `lib/geography/solarPosition.ts` is a documented low-precision presentation
  model; physics never reads it.
- Rendering components may read stores/simulation snapshots and write shader
  uniforms; they never mutate simulation state. Terrain, clouds, atmosphere,
  elevation, and textures never feed physics.
- Existing infrastructure layer geometry is unchanged; only contrast backing
  meshes were added to satellites/stations and dark underlays to links.
- `store/earthStore.ts` handles quality (`conflux:earth-settings:v1`), cloud
  opacity (0–1, default 0.56), atmosphere intensity (0–1.5, default 0.62),
  visualization mode, independent geographic selection, and camera focus
  requests with a nonce. `AppShell` applies saved settings after mount to avoid
  hydration mismatches.
- Five Earth view modes (`natural`, `infrastructure`, `coverage`, `terrain`,
  `sustainability`) apply full layer presets via `interfaceStore.applyLayerVisibility`;
  Geographic coverage mode continues to render the existing simulation coverage
  results, and Sustainability mode remains grounded in existing orbital layers.
- `EarthCameraController` provides smooth focus/reset animation (560 ms), pan
  target clamping, and animation cancellation on pointer input. `EarthScene`
  retains the shared `OrbitControls` and `onPointerMissed` selection behavior,
  adding independent geographic selection and quality-dependent DPR.
- Layer preferences remain backward-compatible: older saved payloads missing
  new layer IDs receive `DEFAULT_LAYER_VISIBILITY` defaults.

### Tests (Phase 16)

- `tests/phase16Earth.test.ts` (31 tests) — coordinate chain alignment
  (geodetic → Earth-local × GMST = geodetic → ECI → scene), ground-station
  alignment, click inversion, ECI/scene direction mapping, great-circle
  distance, solar declination/subsolar/terminator/time advancement, country
  lookup, search/coordinate parsing, boundary/grid buffer alignment and
  antimeridian safety, lazy 50m dataset validation, elevation grid values,
  terrain limits, quality detection/caps/memory estimates, manifest asset
  existence, LOD/hysteresis/labels, view-mode presets and simulation isolation,
  settings persistence/validation, and geographic/entity selection independence.
- `tests/phase16Components.test.tsx` (6 tests) — LayerControls modes, quality
  and effect controls, environment layer toggles, simulation-state isolation,
  older saved layer compatibility, GeographicInspector details/focus/close,
  and GeographicSearch coordinate/place/station/satellite flows.
- Existing 541 tests remain unchanged and passing; Phase 16 adds 37 tests for
  a total of 60 files / 578 tests. A headless Chrome (SwiftShader) production
  check rendered the scene on desktop 1440×900 (Auto → High, High textures +
  lazy 50m boundaries) and emulated touch 390×844 DPR 2 (Auto → Medium, Medium
  textures only, canvas 585×683 backing) with no runtime exceptions or failed
  requests. No physical device, FPS, GPU-memory, or leak measurements were
  performed; see `docs/RENDERING_PERFORMANCE.md`.

## 7. Performance strategy

- High-frequency clock reads happen inside the R3F render loop without React
  state updates.
- React text readouts receive snapshots at 10 Hz; actions publish immediately.
- Agent decision cycles run on simulated-time intervals, not render frames;
  active snapshots are published on meaningful changes and comparisons run only
  on explicit user actions in isolated engines.
- Narrow Zustand selectors prevent unrelated components from re-rendering (for
  example, the infrastructure panel does not subscribe to `clockState`).
- The Earth scene uses a dynamic import, quality-dependent local texture tiers
  (1024/2048/4096; 512/1024/2048 for auxiliary maps), distance-based surface
  geometry LOD with 250 ms hysteresis checks, anisotropy caps (2/4/8), DPR
  ranges ([1,1], [1,1.5], [1,2]), progressive texture swap/disposal, and no
  additional post-processing. See `docs/RENDERING_PERFORMANCE.md`. Devices
  with coarse pointer, small viewport, low memory/cores, or data-saver get
  Medium/Low defaults; users can override quality and disable clouds,
  atmosphere, terrain, labels, or other layers. No measured FPS or mobile
  performance data is claimed.
- Data structures are flat arrays for objects; `CommunicationGraph` uses maps
  of nodes, edges, and per-node incident edge-id sets for O(1) lookup.
- Network rebuilds run per simulated interval (default 1 s), not per display
  frame. At 12 satellites × 6 stations the pair count is small.
- Network optimization runs in `workers/optimization.worker.ts` with explicit
  evaluation/iteration limits and a 15 s UI timeout, so analytics calculations
  do not block the interface. Design evaluation and comparison eval lists are
  bounded by the configured window/step and use isolated engines.
- Recharts is dynamically imported client-side (`ssr: false`) for comparison
  and time-series charts so it does not affect server rendering.
- Phase 6 lazy-loads the Optimization, Design, Comparison, and Time Series
  panels in `ResilienceWorkspace`. Disabling a visualization layer skips
  rendering that layer's scene content (including coverage grid points and
  orbit tracks) without touching simulation state. The worker emits progress
  through the existing protocol; no simulation logic moved to the UI thread.
- Large-configuration check: a 16-satellite / 8-station scenario was exercised
  in the production browser check without console errors or layout overflow.
  Satellite markers remain individual meshes (no instancing yet), which is a
  known scaling limit for much larger constellations.

## 8. Testing architecture

- Vitest 5 with jsdom environment, `@vitejs/plugin-react`, and native
  `resolve.tsconfigPaths` (no extra path plugin). Config: `vitest.config.mts`.
- React Testing Library covers navigation, layer controls, contextual panel,
  status badges, dialogs, and toast components in addition to pure-module tests.
- Suites (60 files, 578 tests; earlier phase counts below are historical):
  - `tests/simulationClock.test.ts` — construction, validation, accumulation,
    clamping, backlog, stepping, reset, deterministic slicing, snapshots.
  - `tests/coordinateTransforms.test.ts` — units, geodetic/ECEF/ECI round trips,
    GMST and sidereal rate, ECI↔ECEF rotation, ECI→geodetic, scene mapping and
    Earth-mesh rotation consistency.
  - `tests/orbitalMechanics.test.ts` — circular orbit formulas, geometry,
    invariants, periodicity, elliptical rejection, path sampling, plane keys,
    altitude ↔ radius conversion, and validated orbit configuration.
  - `tests/spaceSimulationEngine.test.ts` — initialization, stepping,
    immutability, satellite events, orbit modification, rejection rules, reset,
    determinism.
  - `tests/simulationOrchestrator.test.ts` — clock→engine stepping, throttling,
    manual step, reset, event dispatch, determinism.
  - `tests/demonstrationConstellation.test.ts` — seed and epoch determinism,
    varied plane geometry (altitudes, inclinations, RAAN, categories, periods),
    engine loading, distinct planes and positions.
  - `tests/groundStations.test.ts` — known geodetic positions, elevation, GMST
    rotation, validation/edits, deterministic ids, Global Ground Network stations.
  - `tests/visibility.test.ts` — satellite-ground visibility cases, horizon/
    elevation boundaries, range constraints, Earth obstruction/tangency, Earth
    rotation, satellite-satellite visibility.
  - `tests/communicationGraph.test.ts` — graph node/edge operations, neighbors,
    components, isolated nodes, reachability, shortest paths and rerouting.
  - `tests/networkIntegration.test.ts` — dynamic links with motion, events,
    station management, capacity constraints, metrics consistency, rebuild
    interval, determinism.
  - `tests/simulationConfig.test.ts` — config validation and empty state factory.
  - `tests/scenarioStorage.test.ts` — CRUD, envelope versioning, corrupt data,
    write-failure handling.
  - `tests/eventSystem.test.ts` — typed event validation, correct application,
    ordering, determinism, duplicate/invalid rejection.
  - `tests/disruptions.test.ts` — satellite/station/link failures and
    restoration, failed-link persistence across visibility rebuilds, power
    consumption/depletion/restoration, demand below/equal/above capacity,
    unserved demand, overload and utilization, baseline/reset comparison.
  - `tests/cascades.test.ts` — direct vs indirect outcomes, causal ids,
    propagation termination, no duplicate consequences, disconnected nodes stay
    operational, hypothetical node removal non-mutation.
  - `tests/resilience.test.ts` — availability, connectivity, capacity/demand,
    coverage definitions and sampling, composite score, weight validation and
    normalization, missing-metric handling, zero denominators, baseline ratio.
  - `tests/bottlenecks.test.ts` — Tarjan articulation points, node-removal
    non-mutation, critical ranking, capacity bottlenecks.
  - `tests/optimization.test.ts` — candidate generation, action application,
    constraints, budget enforcement, objective scoring, invalid rejection,
    deterministic results, no-feasible handling, best-found ranking.
  - `tests/comparison.test.ts` — shared epoch/times evaluation, differences,
    metric rows, missing metrics, repeatable disruption tests.
  - `tests/timeSeries.test.ts` — sample counts/boundaries, average/minimum
    metrics, outage intervals/durations, deterministic results.
  - `tests/experimentD.test.ts` — Experiment D baseline, real-engine
    recommendation, budget and disruption constraints, comparison.
  - `tests/satelliteManagement.test.ts` — satellite helpers, CRUD events,
    cleanup, validation, store actions.
  - `tests/layersAndInterface.test.ts` — layer metadata, preferences, isolation,
    workspace/selection state, onboarding, toast queue.
  - `tests/guidedExperiments.test.ts` — guided tracks, scenario reuse,
    initial metrics, live progress/reset.
  - `tests/environmentEffects.test.ts` — environmental effect helpers,
    weather/power/recovery, interference/temporary outage, demand surge,
    congestion indicators/validation, scenario-run factory.
  - `tests/advancedScenarios.test.ts` — advanced registry/initialization,
    configurable populations, schedule order/dependencies/skip, determinism,
    five scenarios through completion, objectives/results/interventions,
    comparisons, saved-config isolation, existing scenarios.
  - `tests/phase7Components.test.tsx` — scenario panel/timeline/congestion UI,
    interventions, results, independent new layers.
  - `tests/intelligence.test.ts` — Phase 8 pure dependency/criticality/
    vulnerability/topology/stress/propagation/recommendation, isolation, cache,
    Hidden Bottleneck, Solar Storm, and Academy/scenario integration checks.
  - `tests/intelligenceComponents.test.tsx` — intelligence panels, layer
    presentation isolation, topology selection, and workspace banner checks.
  - `tests/workingScenario.test.ts` — working-scenario isolation and reset,
    optimizer progress callback, baseline preservation.
  - `tests/phase6Components.test.tsx` — navigation modes, layer popover,
    contextual panel tabs/selection, badges, dialog, toast live region.
  - `tests/tutorialEngine.test.ts` — missions, explanation registry, all typed
    conditions, validation, skipping, progression, branching, normalization.
  - `tests/tutorialPersistence.test.ts` — persistence, resume/exit/replay/reset,
    corrupt data handling, isolation from simulation and saved scenarios.
  - `tests/tutorialWorkflow.test.ts` — complete five-mission workflow against the
    real simulation, disruption, analytics, and optimizer state.
  - `tests/tutorialComponents.test.tsx` — onboarding, overlay gating/pause/skip,
    explanation dialog/help panel, inspector access, provider click wiring.
  - `tests/uxRedesign.test.tsx` — accessible `Collapsible` disclosure, compact
    satellite inspector summary plus hidden advanced controls, experiment
    discovery/collapsed details/mobile selector, Analysis/Optimization workspace
    tab grouping.
  - `tests/design.test.ts` — Phase 9 design engine, storage, optimizer,
    comparison, challenge, and isolation coverage.
  - `tests/designWorkspace.test.tsx` — Phase 9 workspace rendering, editing/
    saving, challenge startup, and isolated evaluation flow.
  - `tests/operations*.test.ts` — Phase 11 pure operations logic, store
    integration, challenges, saved-design isolation and tutorial compatibility
    (scheduler, assets, resources, missions, decision support, challenges,
    integration).
  - `tests/phase16Earth.test.ts` — Phase 16 coordinate consistency, solar
    presentation model, Natural Earth lookup/search/boundaries, elevation grid,
    terrain limits, quality/LOD/texture manifest, view modes, persistence, and
    selection independence.
  - `tests/phase16Components.test.tsx` — Phase 16 LayerControls Earth modes,
    quality/effect controls, environment layers, older layer preference
    compatibility, GeographicInspector, and GeographicSearch flows.

## 9. Application shell and routes

| Route | Status | Content |
| --- | --- | --- |
| `/` | Active | Unified landing screen (not a redirect): concise intro, Open Simulation CTA, resume work, four environments, recommended experiments, Academy |
| `/simulation` | Active | Central Simulation environment: 3D Earth, satellites, ground stations, active/failed links, compact top bar (name, status, save/load, time, controls, speed, Tools), collapsible tool panel (layers/settings/scenario/disruptions/history/analysis), timeline, and contextual inspector (satellites, stations, links, agents, orbital-plane groups) |
| `/engineering` | Active | Engineering environment: contextual tools Infrastructure Designer, Mission and Operations Planner, Optimization Laboratory (shared models/engine/stores) |
| `/intelligence` | Active | Intelligence environment: contextual sections System Analysis, Resilience and Risk, Autonomous Systems, with Inspect in Simulation transitions |
| `/explore` | Active | Explore environment: contextual sections Real-World Space, Space Sustainability, Academy and Experiments |
| `/analytics` | Compatibility workspace | Analysis/Optimization workspace switch (Overview, Bottlenecks, Optimize, My Design, Compare, Time Series, Sustainability); canonical analysis is Intelligence → Resilience and Risk, canonical optimization is Engineering → Optimization Laboratory |
| `/design` | Compatibility wrapper | Opens Engineering → Infrastructure Designer. Five-stage Design Laboratory: objectives/constraints, satellites and ground stations (with map/globe placement), orbits and network settings, isolated evaluation/disruptions/optimization, reports/comparison/challenges, 3D preview, browser-persisted designs/reports, and "Operate saved design" handoff to Operations |
| `/operations` | Compatibility wrapper | Opens Engineering → Mission and Operations Planner. Operations Control: shared 3D viewport, six-metric overview, simulated-time controls, panels for missions, schedule/timeline, assets, maintenance, communication resources, decision support, operational analytics, guided challenges, and Operations Control tutorial |
| `/real-world` | Compatibility wrapper | Opens Explore → Real-World Space. Shared Earth 3D scene with SGP4-propagated real satellite markers/orbits and camera follow, catalog search/filter/sort, inspector, provenance/freshness/source panel, pass prediction, orbital analytics, comparison, isolated Digital Twin Mode (with Open in Simulation handoff), four guided experiments and six-step intro |
| `/autonomy` | Compatibility wrapper | Opens Intelligence → Autonomous Systems. Shared 3D Earth with actual agent rings/message lines, compact runtime overview, Agent Network, Agent Configuration, Mission Coordination, Decision Analysis, and Autonomy Laboratory; inspector, approvals, audit, policy comparisons, experiments, tutorial |
| `/sustainability` | Compatibility wrapper | Opens Explore → Space Sustainability. Dominant 3D Earth with real/hypothetical objects, layers/time controls/legend/region bands, object inspector/compare, environment/density/debris analysis, geometric conjunction screening and inspector, isolated Collision Avoidance Laboratory, seeded debris impact/cascade, long-term scenarios A–D and Clean Up Earth's Orbit challenge, four guided experiments |
| `/api/real-world/catalog` | Active | Server-only catalog API with source whitelist, per-source 2 h memory cache, optional server-side Space-Track credentials, `no-store`, and labeled cached/bundled fallback; CelesTrak-only whitelisted group queries capped at 300 sampled records with warning |
| `/academy` | Compatibility wrapper | Opens Explore → Academy and Experiments (Academy view): six interactive guided missions/tutorials, saved progress, resume/replay, linked registered scenarios, concept chips, reset progress |
| `/experiments` | Compatibility wrapper | Opens Explore → Academy and Experiments (Experiments view): thirteen guided tracks built on the scenario registry with live progress and expandable instructions/results |

The shell is responsive: desktop shows a fixed 224 px sidebar, dominant
viewport, compact control dock, and 336 px context panel. Below `lg`, the sidebar
is a drawer, the simulation viewport keeps a 54dvh share, controls stay compact,
and the context panel opens as a scrollable bottom sheet (up to 82dvh) when
shown or when an object is selected; analytics tabs wrap and experiments use a
select. Progressive disclosure follows `docs/UX_AUDIT.md`: `components/ui/Collapsible`
provides labelled `aria-expanded`/`aria-controls` disclosures for advanced
inspector fields, disruption controls, analytics settings/details, and
experiment configuration/instructions/results. The visual system uses semantic
tokens in `app/globals.css` and shared `cf-*` component primitives; status
information is never communicated by color alone.
