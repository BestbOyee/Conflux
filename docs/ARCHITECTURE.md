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
│   /simulation, /experiments, /analytics, / (redirect)                │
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

## 3. Module responsibilities (implemented in Phases 1–3)

### Domain contracts (`types/`)

| File | Contents |
| --- | --- |
| `types/space.ts` | `Vec3`, `SatelliteCategory`, `OperationalStatus`, `OrbitalElements`, `SatelliteDefinition`, `Satellite`, `GroundStation` (with region/country metadata and derived visible/active link lists), `GroundStationChanges` |
| `types/network.ts` | `NodeKind`, `NetworkNodeRef`, `CommunicationLinkType`, `LinkStatus`, `CommunicationLink` (capacity, utilization, distance, elevation, demand, remaining capacity, latency), `NetworkConfiguration` |
| `types/simulation.ts` | `SimulationState`, `SimulationConfig`, `SimulationMetrics`, `ActiveDisruption`, `EntitySelection`, typed `SimulationEvent` union and payload map |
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
| `SimulationState.ts` | `createEmptySimulationState(config)`: real empty arrays and `metrics: null`. |
| `SimulationEngine.ts` | Environment-agnostic `SimulationEngine` contract and `SimulationEventOutcome`. |
| `SimulationEvent.ts` | `createSimulationEvent`, `isSimulationEvent`, `isSimulationEventType`, exhaustive runtime list of event types. |
| `SimulationOrchestrator.ts` | Binds a `SimulationClock` to a `SimulationEngine`: runs one engine step per fixed clock step, throttles snapshots (`snapshotIntervalMs`, default 100 ms), supports `stepOnce`, `reset`, `dispatchEvent`, and overlays clock fields onto `getState()`. |

### Space model (`lib/simulation/space/`)

| Module | Responsibility |
| --- | --- |
| `coordinateTransforms.ts` | Spherical geodetic ↔ ECEF ↔ ECI, `eciToGeodetic` (sub-satellite point), GMST from Unix time, ECI → Three.js scene coordinates. All conventions are in the module header and `docs/SIMULATION_MODELS.md`. |
| `orbitalMechanics.ts` | Two-body circular propagation (`propagateOrbit`, `propagateCircularOrbit`), period/mean-motion/speed formulas, altitude ↔ orbital-radius conversion, validated orbit configuration (`createConfiguredCircularOrbit`), circular-orbit assertion (elliptical throws), circular path sampling, and deduplicated orbit-plane keys. |
| `groundStations.ts` | Validated station builder and parameter edits (`createConfiguredGroundStation`, `applyGroundStationChanges`), geodetic → ECEF/ECI position and local upward vector via the shared transforms, deterministic `gs-custom-NN` ids. |
| `visibility.ts` | Satellite-ground elevation/range/LOS evaluation, segment-to-sphere Earth obstruction test, satellite-satellite visibility, explicit visibility statuses and reasons. |
| `SpaceSimulationEngine.ts` | `SimulationEngine` implementation: `createSpaceInitialState`, per-step analytic propagation, scheduled and event-driven network rebuilds via `computeNetwork`, satellite/orbit/ground-station events, `ActiveDisruption` records, rejection rules, immutable snapshots. |

### Network model (`lib/simulation/network/`)

| Module | Responsibility |
| --- | --- |
| `communicationGraph.ts` | `CommunicationGraph` with node/edge add/remove, lookup, neighbors, degree, connected components (BFS), reachability, reachable ground stations / satellites, connectivity check, and latency-weighted Dijkstra shortest path. Kind-qualified `nodeKey`. No React/Three/Zustand. |
| `capacity.ts` | Simplified offered-demand allocation in deterministic link-id order; link capacity constrained by endpoints and remaining node capacity; utilization and remaining capacity; speed-of-light latency estimate. |
| `networkModel.ts` | `computeNetwork`: evaluates all satellite-ground pairs (and optional inter-satellite pairs), builds active links, refreshes station visible/link lists, allocates capacity, computes Phase 3 metrics. Also `createCommunicationGraph`, `analyzeNetworkGraph` (components, isolated nodes, degrees, reachability), and `getSatelliteConnectivitySummary`. |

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
| `globalGroundNetwork.ts` | "The Global Ground Network": the 12-satellite constellation plus six simulated stations (Boulder, Atacama, Svalbard, Nairobi, Tokyo, Alice Springs), inter-satellite links enabled, 1 s network rebuild interval, and investigation prompts. |
| `scenarioRegistry.ts` | `SCENARIO_SUMMARIES`, `DEFAULT_SCENARIO_ID` (Global Ground Network), and `createScenarioById` returning fresh definitions. Used by `simulationStore.loadScenario`. |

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
| `simulationStore.ts` | Owns the active scenario runtime: one `SimulationClock`, `SimulationOrchestrator`, and `SpaceSimulationEngine`. Defaults to The Global Ground Network; `loadScenario(id)` rebuilds the runtime from `createScenarioById` and resets the event sequence. Exposes `activeScenarioId`, `clock`, `orchestrator`, `clockState` (10 Hz snapshot), `simulationState`, transport actions, and event actions (`disableSatellite`, `enableSatellite`, `modifyOrbit`, `disableGroundStation`, `enableGroundStation`, `addGroundStation`, `updateGroundStation`, `removeGroundStation`) with deterministic `evt-0001` ids. No physics, visibility, or graph logic. |
| `interfaceStore.ts` | Mobile sidebar drawer and `selectedEntity`. No simulation state. |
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
  `SimulationTimeline` (auto-rescaling T+ ruler with playhead),
  `SimulationStatus` (state, simulated UTC, elapsed time, step count).
- **space/** — `EarthScene` (R3F `Canvas`, camera, OrbitControls, lighting,
  stars, click-empty-space selection clearing with drag guard; composes Earth,
  ground stations, links, and satellites), `Earth` (rotating Earth-fixed group,
  day/night/cloud/atmosphere rendering), `SpaceEnvironment` (illustrative sun
  light and seeded star field), `SatelliteLayer` (satellites coloured by
  category plus deduplicated orbital tracks coloured by plane), `Satellite`
  (per-frame propagation, pointer selection, selection halo, dimmed offline
  state), `OrbitalPath` (line loop sampled from the propagation model),
  `GroundStationLayer` / `GroundStationMarker` (per-frame geodetic → ECI → scene
  diamond markers), `CommunicationLinkLayer` / `CommunicationLink` (active engine
  links drawn as endpoint-tracking tubes, with selection highlight/dimming),
  `satelliteVisuals.ts` and `networkVisuals.ts` (presentation-only colours and
  labels), `sceneConstants.ts` (textures, camera, sun direction, radii).
- **infrastructure/** — `InfrastructurePanel` (scenario selector, live counts,
  selected inspector, network inspector, station manager, constellation list,
  assumptions), `SatelliteInspector` (orbital state, network connectivity,
  visible stations, active links, connected satellites, Disable/Enable),
  `OrbitEditor`, `NetworkInspector` (metrics, connectivity status, active
  connections, components, isolated nodes, node degrees), `GroundStationManager`
  (station list + add), `GroundStationInspector` (coordinates, status, visible
  satellites, active links, capacity, edit/enable-disable/remove confirmation),
  `GroundStationForm` (validated add/edit fields).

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

### 4.3 Event flow

```text
User action (UI)
  └─ store action creates typed SimulationEvent with deterministic id + sim time
       └─ engine.dispatchEvent(event) → { accepted } | { accepted: false, reason }
            ├─ mutate operational state / links / orbit in engine state
            ├─ recalculate visibility, graph, coverage, metrics (pure modules)
            └─ record ActiveDisruption / event log
  └─ next snapshot reaches UI (10 Hz) and 3D layers
```

Implemented events: `SATELLITE_DISABLED`, `SATELLITE_ENABLED`,
`ORBIT_MODIFIED` (circular only), `GROUND_STATION_DISABLED`,
`GROUND_STATION_ENABLED`, `GROUND_STATION_ADDED`, `GROUND_STATION_MODIFIED`,
and `GROUND_STATION_REMOVED`. Satellite/orbit/station events rebuild the
network immediately; disable events record or clear `ActiveDisruption` entries.
`OrbitEditor` and the ground-station form/manager use pure builders
(`createConfiguredCircularOrbit`, `createConfiguredGroundStation`,
`applyGroundStationChanges`) and dispatch the corresponding typed event. The
engine rejects unknown objects, invalid payloads, redundant transitions, and
unsupported event types with `{ accepted: false, reason }` and leaves state
unchanged. `COMMUNICATION_FAILURE`, `POWER_DEPLETED`, and `DEMAND_CHANGED` are
defined in `SimulationEventPayloads` but rejected until Phase 4/5. Events never
cause direct visual-only changes.

### 4.4 Network update process

```text
simulation time t = epochUnixSeconds + simulationTimeSeconds
  ├─ engine.step(dt):
  │    ├─ propagate every satellite analytically at t
  │    ├─ if t − lastNetworkUpdate ≥ networkUpdateIntervalSeconds:
  │    │    └─ computeNetwork({satellites, groundStations, unixSeconds: t, interSatelliteLinksEnabled})
  │    └─ else keep last links/metrics (positions are newer than graph)
  └─ accepted event:
       ├─ apply operational/orbit/station change
       └─ computeNetwork(...) now, reset lastNetworkUpdate = t

computeNetwork:
  1. for each satellite–ground pair: evaluateSatelliteGroundVisibility at t
  2. if enabled, for each satellite pair: evaluateSatelliteSatelliteVisibility
  3. create active links only for status "visible"
  4. allocate capacity demand in link-id order (link and node limits)
  5. build CommunicationGraph with all nodes + active edges
  6. derive station visible/active lists, components, degrees, metrics
```

Propagation, visibility, graph construction, and rendering are separate stages:
propagation runs every fixed step, network evaluation only on its schedule or
after events, and rendering runs every display frame. Snapshots (links, metrics,
station lists) are published to React at 10 Hz; link endpoint geometry tracks
live positions between snapshots. With the default 1 s interval and 1 s fixed
step, the graph is current every step. A larger interval trades freshness for
fewer visibility checks; the maximum graph lag is one interval.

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
  `(x, y, z)_scene = (x, z, -y)_ECI × sceneEarthRadius / 6,371,000`.
- The Earth group's local axes equal ECEF at GMST = 0. It rotates by `+GMST`
  about scene +Y so local +X (longitude 0) lands where `geodeticToEci` →
  `eciToScene` puts it. A unit test verifies this consistency.
- Satellites, orbital tracks, ground-station markers, and link endpoints are
  rendered inside the `EarthScene` Canvas using the same transform chain.
  Ground stations are inertial markers recomputed from geodetic coordinates with
  GMST at the simulated time, matching the Earth mesh orientation.

## 6. Planned modules (not created yet)

These modules are intentionally absent so no placeholder code exists:

| Planned module | Phase | Responsibility |
| --- | --- | --- |
| Elliptical propagation in `orbitalMechanics.ts` | Later | Kepler-equation solver behind `propagateOrbit` |
| `lib/simulation/space/coverage.ts` | 5 | Ground-target coverage sampling and coverage fraction |
| `lib/simulation/failures/*` | 4 | Link/power/demand events, dependency-based cascades, disruption history |
| `lib/simulation/analytics/*` | 5 | Resilience, routing/flow optimization, bottlenecks, performance analytics |
| Predefined experiments | 5 | Experiment 01–03 definitions (the demonstration and Global Ground Network scenarios are separate) |
| `components/experiments/*`, `components/analytics/*` | 5 | Scenario lab and Recharts analytics |

`Recharts` is installed for Phase 5 analytics; it is not imported yet, so it adds
nothing to the client bundle. `scenarioStore` handles saved-scenario persistence;
predefined scenario selection in the workspace uses `scenarioRegistry` directly
to rebuild the simulation runtime.

## 7. Performance strategy

- High-frequency clock reads happen inside the R3F render loop without React
  state updates.
- React text readouts receive snapshots at 10 Hz; actions publish immediately.
- Narrow Zustand selectors prevent unrelated components from re-rendering (for
  example, the infrastructure panel does not subscribe to `clockState`).
- The Earth scene uses a dynamic import, a single 128×128 sphere for the surface,
  local textures, and a device-pixel-ratio cap of 2.
- Data structures are flat arrays for objects; `CommunicationGraph` uses maps
  of nodes, edges, and per-node incident edge-id sets for O(1) lookup.
- Network rebuilds run per simulated interval (default 1 s), not per display
  frame. At 12 satellites × 6 stations the pair count is small; a Web Worker is
  deferred until profiling shows a need for larger constellations.
- A Web Worker is deferred until profiling shows a real need (likely with large
  constellations or fine coverage grids).

## 8. Testing architecture

- Vitest 5 with jsdom environment, `@vitejs/plugin-react`, and native
  `resolve.tsconfigPaths` (no extra path plugin). Config: `vitest.config.mts`.
- React Testing Library is installed for future component tests; current tests
  cover pure modules.
- Suites (12 files, 164 tests):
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

## 9. Application shell and routes

| Route | Status | Content |
| --- | --- | --- |
| `/` | Redirect | Forwards to `/simulation` |
| `/simulation` | Active | Primary 3D workspace with Earth, satellites, ground stations, active links, controls, timeline, inspectors, network analytics, station management, scenario selector |
| `/experiments` | Scheduled (Phase 5) | `ModuleNotice` explaining planned Scenario Lab; no fake experiments |
| `/analytics` | Scheduled (Phase 5) | `ModuleNotice` explaining planned analytics; no placeholder charts |

The shell is responsive: desktop shows a fixed 240 px sidebar, viewport, bottom
control dock, and 360 px inspector; small screens hide the sidebar behind a
drawer and stack the viewport, dock, and inspector vertically.
