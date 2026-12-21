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

## Current status — Phase 4 (Disruptions, failures, and cascading effects)

Phase 1 (architecture, foundation, clock, Earth view), Phase 2 (orbital
mechanics, space engine, orchestrator, demonstration constellation), Phase 3
(ground stations, visibility, dynamic communication graph, network analytics),
and Phase 4 (formal event system, disruptions, power, demand/capacity overload,
cascading consequences, history, restoration, before/after analysis, and three
registered experiments) are complete and verified.

### Working now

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
- **Three registered experiments**: A — The Missing Satellite, B — The Ground
  Network Blackout, and C — The Capacity Crisis (400 Mbps stations, 200 Mbps
  initial demand on initially linked satellites). Each includes initial
  conditions, objective, completion criteria, concepts, and investigation
  prompts shown from the scenario registry. Outcomes emerge from the models.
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
- **Scenario persistence layer**: storage adapter abstraction with localStorage
  and in-memory adapters, versioned envelope, corrupt-data and failure handling.
- **199 passing tests** for the clock, coordinate transforms, orbital mechanics,
  altitude conversion and orbit configuration, ground stations, visibility,
  communication graph, network integration, space engine, orchestrator,
  demonstration and network scenarios, configuration, scenario storage, event
  system, disruptions, and cascading behavior.

### Not implemented yet (by design)

- Elliptical orbit propagation (Kepler equation) and orbital perturbations.
- Event replay engine and automatic recovery/optimization strategies.
- Capacity-aware routing/flow across multiple paths, queuing/congestion dynamics,
  and overload-triggered secondary failures.
- Detailed power subsystem (eclipse, solar panel sizing, thermal) and RF budgets.
- Coverage grids/footprints, resilience score, bottleneck analytics, resilience
  optimization, and Recharts Analytics page (Phase 5).

The `/experiments` route explains the three available disruption experiments and
points to the workspace scenario selector; `/analytics` shows an honest Phase 5
notice instead of placeholder data. See `docs/DEVELOPMENT_ROADMAP.md`.

## Technology stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16.5 (App Router, Turbopack), React 19.3 |
| Language | TypeScript 5.9, strict mode (`noUncheckedIndexedAccess`) |
| Styling | Tailwind CSS v4 (design tokens in `app/globals.css`) |
| Icons | Lucide React |
| 3D | Three.js 0.187, React Three Fiber 9, Drei 10 |
| State | Zustand 5 (stores host orchestration; physics and graph logic live in lib/simulation) |
| Analytics (Phase 5) | Recharts 3 (installed, not yet used) |
| Testing | Vitest 5, jsdom, React Testing Library (installed for later UI tests) |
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
| `/simulation` | Primary workspace: 3D Earth, satellites, ground stations, active/failed links, clock controls, disruption controls, event history, before/after analysis, network analytics, station management, inspectors, scenario selector |
| `/experiments` | Explains the three Phase 4 disruption experiments and points to the workspace scenario selector |
| `/analytics` | Advanced analytics — scheduled for Phase 5 (honest notice) |

### Try it

1. Open `/simulation`. The default scenario is **The Global Ground Network**:
   12 satellites on three colored orbital rings, six pink ground-station diamonds,
   and active cyan satellite-ground / amber inter-satellite links.
2. Click a pink ground-station marker or a station name in the **Ground
   stations** list. The inspector shows coordinates, elevation, region,
   operational status, capacity, currently visible satellites, and active links.
3. Press **Start** at 300× or 1800×. Links appear and disappear as satellites
   pass over stations and cross the horizon, and the Network Inspector counts,
   components, isolated nodes, and reachable stations update. Press **Pause** to
   stop.
4. Press **Disable station** on a selected station. Its active links disappear,
   the disruption counter rises, and network metrics update immediately. Press
   **Enable station** to restore it.
5. Press **Edit** on a station and change its coordinates, minimum elevation,
   range, capacity, or name. Invalid values show an inline error; valid values
   update the station, its links, and the graph immediately. **Remove station**
   asks for confirmation before deleting it and its links.
6. Press **Add ground station**, enter a name and coordinates (for example Tokyo
   at latitude 35.6762, longitude 139.6503), and submit. The new station appears
   on the globe and immediately participates in visibility and link checks.
7. Click a satellite marker or a name in the constellation list. The inspector
   shows its orbital state plus **Network connectivity** (connection status,
   visible stations, connected satellites, active links). Orbit editing and
   Disable/Enable events remain available.
8. Use the **Scenario** selector to switch to the Demonstration Constellation
   (no ground stations, inter-satellite links off), back to The Global Ground
   Network, or to one of the three disruption experiments. Open **Experiment guide**
   for the objective, completion criteria, and concepts.
9. In **Disruption controls**, pick a satellite, station, or link and apply a
   disruption: disable a satellite or station, fail a link, lower a battery to
   trigger power depletion, or change node demand. Use **Event history** to
   inspect direct effects and explained indirect consequences, and **Before / after**
   to compare baseline vs current metrics. Restore infrastructure from the
   controls, the selected-object inspector, or the link inspector.
10. Select a satellite or ground station to see the **Hypothetical node removal**
    calculation (it never changes the simulation). Press **Reset experiment** in
    Disruption controls (or the clock Reset) to return to the scenario initial
    state and baseline.

## Project structure

```text
app/                          Next.js routes (/, /simulation, /experiments, /analytics)
components/
  layout/                     AppShell, Sidebar, Navigation, Header, ModuleNotice
  simulation/                 Workspace, Viewport, Controls, Timeline, Status
  space/                      EarthScene, Earth, SpaceEnvironment, SatelliteLayer,
                              Satellite, OrbitalPath, GroundStationLayer,
                              GroundStationMarker, CommunicationLinkLayer,
                              CommunicationLink, satelliteVisuals, networkVisuals,
                              sceneConstants
  infrastructure/             InfrastructurePanel, SatelliteInspector, OrbitEditor,
                              GroundStationInspector, GroundStationManager,
                              GroundStationForm, NetworkInspector, DisruptionPanel,
                              EventHistory, DisruptionAnalysis, LinkInspector
lib/
  simulation/
    core/                     SimulationClock, SimulationConfig, SimulationState,
                              SimulationEngine contract, SimulationEvent helpers,
                              SimulationOrchestrator
    space/                    coordinateTransforms, orbitalMechanics,
                              groundStations, visibility, SpaceSimulationEngine
    network/                  communicationGraph, capacity, networkModel
    failures/                 power, eventValidation, impact, comparison
    shared/                   constants, random, units, validation, type re-exports
  scenarios/                  demonstrationConstellation, globalGroundNetwork,
                              disruptionExperiments, scenarioRegistry
  format/                     time.ts, geo.ts (display-only formatting)
  storage/                    StorageAdapter implementations and scenarioStorage
  utils/cn.ts                 Conditional class-name helper
store/                        simulationStore (clock + orchestrator + scenario),
                              interfaceStore, scenarioStore
hooks/                        useSimulationClock, useSimulation, useSelectedEntity
types/                        space, network, simulation, scenarios
tests/                        Vitest suites
docs/                         Architecture, models, roadmap, decisions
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

Current result: **15 files, 199 tests, all passing.**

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

Phase 5 adds coverage grids, graph-based bottleneck and resilience analytics,
resilience optimization/recovery strategies, capacity-aware routing/flow, and
Recharts analytics pages. See
[`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md).
