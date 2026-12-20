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

## Current status — Phase 2 (Orbital mechanics)

Phase 1 (architecture, foundation, clock, Earth view) and Phase 2 (orbital
mechanics, space engine, orchestrator, demonstration constellation) are complete
and verified.

### Working now

- **Interactive 3D Earth and constellation** (React Three Fiber): drag to orbit,
  scroll or pinch to zoom. Local day, night-lights, cloud, normal, and specular
  textures; a soft atmosphere shell; seeded star field.
- **Two-body circular orbital mechanics**: analytic ECI position and velocity
  from Keplerian elements (`eccentricity === 0`), with period and circular speed
  formulas. Elliptical orbits are rejected with a clear error until a Kepler
  solver is added.
- **First simulation engine** (`SpaceSimulationEngine`): builds runtime satellite
  state from scenario definitions, advances kinematics on every fixed step, and
  processes `SATELLITE_DISABLED`, `SATELLITE_ENABLED`, and `ORBIT_MODIFIED`
  events with deterministic outcomes. Other event types are rejected with a
  reason and leave state unchanged.
- **Simulation orchestrator**: binds the clock to the engine, runs one engine
  step per fixed clock step, resets both together, and throttles React snapshots
  to 10 Hz. Explicit actions publish immediately.
- **Demonstration constellation**: 12 communication satellites in 3 inclined
  circular planes (4 per plane, 1,200 km altitude, 53° inclination), generated
  deterministically from seed `20260101`. It is clearly labeled as a
  demonstration, not one of the predefined experiments.
- **3D satellites and orbit tracks**: satellite positions are propagated every
  frame from the same pure orbital model and mapped with `eciToScene`; one
  deduplicated track is drawn per distinct orbital plane (same radius,
  inclination, and RAAN). No animation is independent of simulated time.
- **Satellite inspection and events**: click a satellite in the scene or pick one
  in the constellation list. The inspector shows live altitude, speed,
  sub-satellite latitude/longitude, orbital period, inclination, RAAN, and ECI
  position. Disable/Enable buttons dispatch typed engine events; disabled
  satellites stay on orbit, are dimmed, and are counted as active disruptions.
- **Modeled Earth orientation**: the Earth-fixed frame is rotated by GMST
  computed from the simulated UTC clock. At 60× the Earth visibly rotates.
- **Deterministic simulation clock**: fixed 1 s timestep, 60× default rate;
  Start/Pause, single fixed step, Reset, and speed presets (1×, 10×, 60×, 300×,
  1800×). Real frame deltas are clamped and converted to whole fixed steps with
  an accumulator.
- **Application shell** (dark aerospace console): sidebar navigation, header
  with live simulated UTC, mobile drawer, responsive workspace.
- **Scenario persistence layer**: storage adapter abstraction with localStorage
  and in-memory adapters, versioned envelope, corrupt-data and failure handling.
- **104 passing tests** for the clock, coordinate transforms, orbital mechanics,
  space engine, orchestrator, demonstration constellation, configuration, and
  scenario storage.

### Not implemented yet (by design)

- Elliptical orbit propagation (Kepler equation) and orbital perturbations.
- Ground stations, visibility rules, communication links, network graph,
  routing, coverage, failures beyond satellite disable/enable, metrics, and
  resilience.
- Scenario Lab experiments and Analytics charts.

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
| State | Zustand 5 (stores host orchestration; physics lives in lib/simulation) |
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
| `/simulation` | Primary workspace: 3D Earth and constellation, clock controls, timeline, inspector |
| `/experiments` | Scenario Lab — scheduled for Phase 5 (honest notice) |
| `/analytics` | Analytics — scheduled for Phase 5 (honest notice) |

### Try it

1. Open `/simulation`. Drag on the Earth to rotate the camera and scroll to zoom.
   The 12 demonstration satellites sit on three colored orbital rings.
2. Click a satellite marker or a name in the constellation list. The inspector
   shows its live orbital state: altitude, speed, latitude/longitude, period,
   inclination, RAAN, and ECI position.
3. Press **Disable satellite**. The satellite turns grey and stays on orbit, the
   disruption counter becomes 1, and the inspector status changes to Offline.
   Press **Enable satellite** to undo it.
4. Press **Start**. Simulated time advances, the satellites move along their
   computed orbits, and the Earth rotates from its GMST model (easiest to see at
   300× or 1800×). Pause keeps the current state.
5. Press **Reset** to return to T+ 00:00:00 with all satellites operational
   (paused, speed kept). Press the step button to advance exactly one fixed 1 s
   step while paused.

## Project structure

```text
app/                          Next.js routes (/, /simulation, /experiments, /analytics)
components/
  layout/                     AppShell, Sidebar, Navigation, Header, ModuleNotice
  simulation/                 Workspace, Viewport, Controls, Timeline, Status
  space/                      EarthScene, Earth, SpaceEnvironment, SatelliteLayer,
                              Satellite, OrbitalPath, sceneConstants
  infrastructure/             InfrastructurePanel, SatelliteInspector
lib/
  simulation/
    core/                     SimulationClock, SimulationConfig, SimulationState,
                              SimulationEngine contract, SimulationEvent helpers,
                              SimulationOrchestrator
    space/                    coordinateTransforms, orbitalMechanics,
                              SpaceSimulationEngine
    shared/                   constants, random, units, validation, type re-exports
  scenarios/                  demonstrationConstellation (seeded scenario generator)
  format/time.ts              Display-only UTC/elapsed formatting
  storage/                    StorageAdapter implementations and scenarioStorage
  utils/cn.ts                 Conditional class-name helper
store/                        simulationStore (clock + orchestrator), interfaceStore,
                              scenarioStore
hooks/                        useSimulationClock, useSimulation, useSelectedEntity
types/                        space, network, simulation, scenarios
tests/                        Vitest suites
docs/                         Architecture, models, roadmap, decisions
public/assets/earth/          Local Earth textures + ATTRIBUTION.md
```

## Architecture summary

- `lib/simulation/**` and `lib/scenarios/**` are pure TypeScript with no React,
  Next.js, Zustand, or Three.js imports.
- `simulationStore` owns the `SimulationClock` and a `SimulationOrchestrator`
  (clock + `SpaceSimulationEngine`) and publishes UI snapshots at 10 Hz.
- `SimulationOrchestrator.advance(realDelta)` converts real time to fixed clock
  steps, executes one engine step per fixed step, and returns a throttled
  snapshot. `stepOnce`, reset, and accepted events publish immediately.
- The R3F scene reads the clock directly each frame for Earth rotation and
  satellite positions, so 60 fps rendering does not trigger React re-renders.
- The scene frame is inertial ECI mapped to Three.js Y-up (1 scene unit =
  6,371 km). Satellite positions and orbital tracks use `eciToScene`; the
  inspector derives sub-satellite coordinates with `eciToGeodetic`.
- Events are explicit typed changes (`SATELLITE_DISABLED`, `SATELLITE_ENABLED`,
  `ORBIT_MODIFIED`, and later ground/link/power events) with caller-assigned
  ids and simulation times for deterministic replay. The store generates
  sequential `evt-0001` ids and resets the sequence on Reset.

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Simulation assumptions

**Modeled / approximation**

- Spherical Earth with mean radius 6,371,000 m (no WGS84 flattening yet).
- GMST from the IAU 1982 linear formula, UT1 ≈ UTC; precession, nutation, polar
  motion, and leap seconds are omitted.
- Two-body circular orbits only (`eccentricity = 0`): point-mass Earth, no
  drag, J2 oblateness, third-body gravity, radiation pressure, or maneuvers.
  Position and velocity are analytic in absolute simulated time.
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
- Marker colors, selection halos, and orbit-ring colors are presentation only.

Full mathematics and limitations: [`docs/SIMULATION_MODELS.md`](docs/SIMULATION_MODELS.md).

## Tests

```bash
npm test
```

| Suite | Coverage |
| --- | --- |
| `tests/simulationClock.test.ts` | Defaults, option validation, pausing, accumulation, float boundaries, speed changes, clamping, backlog cap, manual stepping, reset, deterministic slicing, immutable snapshots |
| `tests/coordinateTransforms.test.ts` | Unit helpers, geodetic ↔ ECEF round trips, cardinal points, GMST value and rate, sidereal day, ECI ↔ ECEF rotation, ECI → geodetic (sub-satellite point, poles), scene mapping, Earth mesh rotation consistency |
| `tests/orbitalMechanics.test.ts` | Period, mean motion, circular speed, equatorial/inclined/RAAN geometry, argument of latitude, radius/speed/orthogonality invariants, periodicity, analytic time independence, elliptical rejection, path sampling, plane keys |
| `tests/spaceSimulationEngine.test.ts` | Initial state and validation, analytic stepping, snapshot immutability, satellite disable/enable, orbit modification, rejected events leave state unchanged, unsupported event rejection, reset, determinism |
| `tests/simulationOrchestrator.test.ts` | Engine initialization, clock field overlay, stepped advance, snapshot throttling, manual step, reset, event dispatch, determinism across real-time slicing |
| `tests/demonstrationConstellation.test.ts` | Seed determinism, seed effect on phases, 12 satellites / 3 planes / geometry, epoch and seed options, engine loading, distinct planes and positions |
| `tests/simulationConfig.test.ts` | Config validation, defaults/overrides, empty state factory |
| `tests/scenarioStorage.test.ts` | Scenario CRUD, envelope versioning, corrupt data handling, storage failure handling |

Current result: **8 files, 104 tests, all passing.**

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

Phase 3 adds ground stations, visibility and line-of-sight rules, the dynamic
communication network graph, link rendering, network inspectors, and network
metrics. See [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md).
