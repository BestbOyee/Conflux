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

## Current status — Phase 3 (Ground stations and dynamic networks)

Phase 1 (architecture, foundation, clock, Earth view), Phase 2 (orbital
mechanics, space engine, orchestrator, demonstration constellation), and Phase 3
(ground stations, visibility, dynamic communication graph, network analytics)
are complete and verified.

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
- **Simplified capacity model**: each link is limited by the smaller endpoint
  capacity; deterministic offered demand and node capacity constraints give
  link utilization, allocated demand, and remaining capacity. These are model
  values in Mbps, not measured bandwidth.
- **3D network layer**: ground-station diamond markers, spherical satellite
  markers, cyan satellite-ground links, amber inter-satellite links. Endpoint
  positions are recalculated every frame from the same pure propagation and
  geodetic transforms. Selected nodes highlight their active links and dim other
  links. Only links present in the engine graph are drawn.
- **Network analytics and inspector**: live totals, operational counts, link
  counts by type, connected components, isolated nodes, satellites without a
  ground path, reachable operational stations, average visibility, density,
  average node degree, largest component size, and average link utilization;
  active connections, components, isolated infrastructure, and node degrees are
  listed.
- **Ground-station management**: select a station, add a station, edit
  coordinates/elevation/minimum elevation/range/capacity/metadata, enable or
  disable it, and remove it with inline confirmation. Every change is a typed
  event; invalid values show an inline error and leave state unchanged.
- **The Global Ground Network scenario**: the 12-satellite AURORA constellation
  (3 planes) plus 6 regional stations with satellite-to-ground and
  inter-satellite links enabled, and investigation prompts. The original
  Demonstration Constellation remains selectable.
- **Satellite inspection, orbit editing, and events**: click a satellite or
  pick one from the list. The inspector shows live orbital state plus network
  connectivity: visible stations, active links, connected satellites, and a
  connectivity status. Orbit fields remain editable with validation; disable and
  enable dispatch typed events.
- **Simulation engine and orchestrator**: builds runtime satellite and station
  state, propagates analytically on every fixed step, rebuilds the network on
  schedule or after events, and processes satellite, orbit, and ground-station
  events. `SATELLITE_DISABLED`, `SATELLITE_ENABLED`, `ORBIT_MODIFIED`,
  `GROUND_STATION_DISABLED`, `GROUND_STATION_ENABLED`, `GROUND_STATION_ADDED`,
  `GROUND_STATION_MODIFIED`, and `GROUND_STATION_REMOVED` are supported. Link,
  power, and demand events are still rejected with a reason.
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
- **164 passing tests** for the clock, coordinate transforms, orbital mechanics,
  altitude conversion and orbit configuration, ground stations, visibility,
  communication graph, network integration, space engine, orchestrator,
  demonstration and network scenarios, configuration, and scenario storage.

### Not implemented yet (by design)

- Elliptical orbit propagation (Kepler equation) and orbital perturbations.
- Link failures, power depletion, demand changes, and dependency-based cascading
  failures (Phase 4).
- Coverage grids/footprints, capacity-aware routing/flow, resilience score,
  bottleneck analytics, Scenario Lab experiments, and Analytics charts
  (Phase 5).
- Detailed antenna patterns and radio-frequency link budgets.

The Scenario Lab and Analytics routes show explicit "scheduled for Phase 5"
notices instead of placeholder data. See `docs/DEVELOPMENT_ROADMAP.md`.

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
| `/simulation` | Primary workspace: 3D Earth, satellites, ground stations, active links, clock controls, network analytics, station management, inspectors |
| `/experiments` | Scenario Lab — scheduled for Phase 5 (honest notice) |
| `/analytics` | Analytics — scheduled for Phase 5 (honest notice) |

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
   (no ground stations, inter-satellite links off) or back to The Global Ground
   Network. Press **Reset** to return to T+ 00:00:00 with the original scenario
   assets.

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
                              GroundStationForm, NetworkInspector
lib/
  simulation/
    core/                     SimulationClock, SimulationConfig, SimulationState,
                              SimulationEngine contract, SimulationEvent helpers,
                              SimulationOrchestrator
    space/                    coordinateTransforms, orbitalMechanics,
                              groundStations, visibility, SpaceSimulationEngine
    network/                  communicationGraph, capacity, networkModel
    shared/                   constants, random, units, validation, type re-exports
  scenarios/                  demonstrationConstellation, globalGroundNetwork,
                              scenarioRegistry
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
- `SimulationEngine.step` propagates satellites on every fixed step and rebuilds
  the network graph on the configured interval (default 1 s) and immediately
  after accepted events. Rejected events leave state unchanged.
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
- Events are explicit typed changes with caller-assigned ids and simulation
  times for deterministic replay. The store generates sequential `evt-0001` ids
  and resets the sequence on Reset or scenario load.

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
  propagation simulations. Capacity and utilization use a documented simplified
  offered-demand model in Mbps, constrained by endpoint capacities; they are not
  measured bandwidth.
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
  colours, legends, selection halos, and link tube thickness are presentation
  only.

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

Current result: **12 files, 164 tests, all passing.**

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

Phase 4 adds the failure engine: communication-link failures, power depletion,
ground-station/satellite outage handling on the same disruption model, and
dependency-based cascading failures. See
[`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md).
