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
lib/simulation/network/    communication graph, capacity allocation, network model/metrics
lib/simulation/shared/     constants, random, units, validation, type re-exports
lib/scenarios/             scenario definitions (demonstration constellation, Global Ground Network)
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
| `app/experiments/page.tsx`, `app/analytics/page.tsx` | Scheduled modules (honest notices, no fake data) |
| `components/layout/` | App shell, sidebar, header, navigation |
| `components/simulation/` | Workspace composition, viewport, controls, timeline, status |
| `components/space/` | `EarthScene` (client-only), `Earth`, `SpaceEnvironment`, `SatelliteLayer`, `Satellite`, `OrbitalPath`, `GroundStationLayer`, `GroundStationMarker`, `CommunicationLinkLayer`, `CommunicationLink`, `satelliteVisuals` (category/plane colours), `networkVisuals` (station/link colours), scene constants |
| `components/infrastructure/` | `InfrastructurePanel` (scenario selector, counts, selected inspector, network analytics, station management, constellation list, assumptions), `SatelliteInspector` (orbit + network connectivity + disable/enable), `OrbitEditor`, `NetworkInspector` (metrics, active links, components, isolated nodes, nodes), `GroundStationManager` (list + add), `GroundStationInspector` (details, edit, disable/enable, remove confirmation), `GroundStationForm` |
| `lib/simulation/core/SimulationClock.ts` | Deterministic fixed-step clock |
| `lib/simulation/core/SimulationEngine.ts` | Environment-agnostic engine contract |
| `lib/simulation/core/SimulationOrchestrator.ts` | Binds clock steps to engine steps; throttles snapshots |
| `lib/simulation/core/SimulationEvent.ts` | Typed event builders and guards |
| `lib/simulation/space/coordinateTransforms.ts` | Geodetic ↔ ECEF ↔ ECI ↔ scene, `eciToGeodetic` |
| `lib/simulation/space/orbitalMechanics.ts` | Two-body circular propagation, period/speed, altitude ↔ radius conversion, validated orbit configuration, path sampling, plane keys |
| `lib/simulation/space/groundStations.ts` | Validated ground-station builder and edits, geodetic → ECEF/ECI positions, local upward vector, deterministic ids |
| `lib/simulation/space/visibility.ts` | Satellite-ground elevation/range/LOS rules, segment-sphere Earth obstruction, satellite-satellite visibility |
| `lib/simulation/network/communicationGraph.ts` | Pure graph structure and algorithms: nodes/edges, neighbors, components, reachability, latency-weighted Dijkstra |
| `lib/simulation/network/capacity.ts` | Simplified offered-demand allocation, endpoint capacity constraints, latency estimate |
| `lib/simulation/network/networkModel.ts` | Visibility pair evaluation, link construction, station runtime lists, metrics, graph analysis, satellite connectivity summary |
| `lib/simulation/space/SpaceSimulationEngine.ts` | Space engine: initial state, stepping, network rebuilds, satellite/orbit/ground-station events, disruptions, rejection rules |
| `lib/scenarios/demonstrationConstellation.ts` | Seeded 12-satellite / 3-plane demonstration scenario with varied altitudes, inclinations, and categories |
| `lib/scenarios/globalGroundNetwork.ts` | "The Global Ground Network": 12 satellites + 6 regional stations + inter-satellite links enabled; investigation prompts |
| `lib/scenarios/scenarioRegistry.ts` | Available scenario summaries and fresh scenario builder by id |
| `lib/simulation/shared/` | Physical constants, seeded PRNG, validation, unit helpers |
| `store/` | `simulationStore` (clock + orchestrator + scenario loading/event actions), `interfaceStore`, `scenarioStore` |
| `types/` | Domain models: space, network, simulation, scenarios |
| `tests/` | Vitest suites for clock, coordinates, orbital mechanics, ground stations, visibility, graph, network integration, engine, orchestrator, scenarios, config, storage |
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
  be updated with them. Events carry caller-assigned `id` and
  `occurredAtSimSeconds`; never use random ids inside engine logic. Ground
  station add/modify/remove are events too (`GROUND_STATION_ADDED`,
  `GROUND_STATION_MODIFIED`, `GROUND_STATION_REMOVED`); do not mutate station
  arrays from components or stores.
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
  `ORBIT_MODIFIED` (circular only), `GROUND_STATION_DISABLED`,
  `GROUND_STATION_ENABLED`, `GROUND_STATION_ADDED`, `GROUND_STATION_MODIFIED`,
  `GROUND_STATION_REMOVED`. `COMMUNICATION_FAILURE`, `POWER_DEPLETED`, and
  `DEMAND_CHANGED` are rejected with a clear reason until Phase 4/5.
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
  (when enabled) all satellite-satellite pairs are evaluated, active links are
  rebuilt from scratch, and station `visibleSatelliteIds` / `activeLinkIds`,
  graph metrics, and components are recomputed. Links disappear when conditions
  fail. The interval is configurable per engine/scenario.
- **Capacity and latency:** link capacity = min(endpoint capacities). A fixed
  offered demand (120 Mbps satellite-ground, 30 Mbps inter-satellite) is
  allocated in deterministic link-id order, capped by link and remaining node
  capacity; `utilization = allocated / capacity`. Latency is one-way
  speed-of-light propagation. These are simplified model values, not measured
  bandwidth.
- **Network metrics:** totals/operational counts, active links by type,
  connected components over all nodes, isolated nodes, satellites without an
  active path to an operational station, reachable operational stations,
  average geometric satellite-ground visibility fraction, graph density, average
  degree, largest component size, average link utilization.
- **Demonstration constellation:** 12 satellites in 3 circular planes of 4.
  Plane 1: 1,200 km, 53°, RAAN 15°, communication; Plane 2: 700 km, 98°, RAAN
  75°, earth observation; Plane 3: 1,800 km, 28.5°, RAAN 135°, weather. Seeded
  by default with `DEMONSTRATION_SEED = 20260101`. Labeled as a demonstration,
  not one of the predefined experiments.
- **Scenarios:** default is **The Global Ground Network** (`global-ground-network`):
  the 12-satellite constellation + 6 stations, inter-satellite links enabled,
  1 s rebuild interval. `Demonstration Constellation` remains selectable with no
  stations and inter-satellite links off.
- **Orbit configuration:** the selected satellite's altitude (160–100,000 km),
  inclination (0–180°), RAAN, and mean anomaly at epoch can be edited in the
  inspector. The pure builder validates and converts to SI; accepted edits
  dispatch one `ORBIT_MODIFIED` event. Reset restores the scenario orbits.
- **Display conventions:** off-nominal displays are presentation only (marker
  colours by satellite category and station/link colours, orbit-ring colours by
  plane, diamond station markers, selection halos, dimmed offline objects,
  legends, link tube radius). Satellite/station positions, orbit rings, and link
  endpoints are calculated by pure models.
- **Simulated epoch:** 2026-01-01T00:00:00Z is t = 0. The clock uses a fixed 1 s
  default step, a 60× default rate, delta clamping (0.25 s), and a per-update
  step cap with backlog retention.
- **Illustrative, not simulated:** sun direction for scene lighting, star field,
  Earth textures and atmosphere shader.
- **Not implemented yet:** elliptical orbits; failure engine (link failure,
  power depletion, demand changes, cascading failures); coverage grids; routing/
  flow optimization; resilience score and bottleneck analytics; Scenario Lab
  experiments and Analytics charts. Do not render or claim these until the
  corresponding engine exists.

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
suite: **12 files, 164 tests**.
The app requires no backend, authentication, or external API keys. Node.js 24.15
or later is recommended (Vitest 5 / jsdom 31 requirement).

## Rules for future AI coding agents

1. Inspect existing code and docs first. Do not overwrite working work.
2. Follow the phase order in `docs/DEVELOPMENT_ROADMAP.md`. Do not jump ahead to
   visual features while the underlying engine is missing. Phase 3 is complete;
   the next implementation phase is Phase 4 (failures and disruption history).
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
