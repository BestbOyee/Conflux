# Technical Decisions

Significant technical decisions and their reasoning. New decisions append to this
file. Format: context → decision → consequences.

---

## ADR-001 — Framework and tooling baseline

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** The project needs a deployable Next.js App Router application with
strict TypeScript, Tailwind, Three.js, Zustand, and Vitest. The current
`create-next-app` conventions for Next.js 16.5 differ from older versions
(Turbopack CSS loader, Cache Components, partial prefetching, flat ESLint
config).

**Decision:** Start from the Next.js 16.5.3 scaffold: React 19.3, TypeScript
5.9 (strict plus `noUncheckedIndexedAccess`), Tailwind CSS 4.3 with the
`@tailwindcss/turbopack` loader, ESLint 10 flat config, and Turbopack build.
Keep `cacheComponents` and `partialPrefetching` enabled. Set
`devIndicators: false` for a clean workspace.

**Consequences:** The app builds statically with no backend and deploys to
Vercel as-is. Three.js is pinned to three 0.187; R3F 9.8 and Drei 10.7 match it.
Recharts 3.11 is installed for Phase 5 analytics but unused in Phase 1.

---

## ADR-002 — Simulation engine independent of React, Zustand, and Three.js

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** The product must remain a real simulation platform. Putting
formulas in components or stores makes correctness and testing hard.

**Decision:** All simulation logic lives in `lib/simulation/**` as pure
TypeScript. It imports only types and sibling simulation modules. Stores may
import simulation modules; simulation modules never import stores, React, Next,
or Three.js. Scene conversion returns plain `{x, y, z}` vectors.

**Consequences:** Physics and network code is testable in Node without a
browser. Three.js can be swapped or an engine moved to a worker later without
touching the model layer. Components must obtain computed values through engine
outputs and stores.

---

## ADR-003 — SI units with explicit field unit suffixes

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Mixing kilometers and meters is a common source of orbital and
geodesy bugs.

**Decision:** Use SI internally (meters, seconds, radians, m/s) and put an
explicit unit suffix on every physical field (`semiMajorAxisMeters`,
`inclinationRad`, `latitudeRad`, `epochUnixSeconds`, `communicationRangeMeters`,
`communicationCapacityMbps`, `powerCapacityWh`). Degrees are used only in
display or test helpers via `degToRad`. Conversions are centralized in
`lib/simulation/shared/units.ts`.

**Consequences:** Field names are longer but self-documenting. Constants and
test expectations make the unit of every number explicit.

---

## ADR-004 — Spherical Earth model in Phase 1

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Geodetic transforms can use WGS84 flattening or a sphere. The
rendered Earth is a sphere, and the later visibility and coverage models will
use spherical Earth-obstruction geometry.

**Decision:** Use a sphere with mean radius 6,371,000 m for geodetic ↔ ECEF
conversion and scene scale. Document the ≈ 0.3% figure deviation from WGS84 as
an acceptable teaching approximation.

**Consequences:** Surface markers, the Earth mesh radius, and future visibility
geometry agree exactly. WGS84 support can later be added behind the same
function signatures without changing callers.

---

## ADR-005 — Inertial ECI scene; Earth rotates by GMST

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Either the scene can be Earth-fixed (satellites move relative to a
static Earth) or inertial (Earth rotates under inertial satellite positions).
Inclined circular orbits are fixed curves in the inertial frame, and ground
stations naturally move with Earth when it rotates.

**Decision:** The scene frame is ECI mapped to Three.js Y-up with Earth radius
= 1 scene unit. The Earth render group represents the Earth-fixed frame at
GMST = 0 and is rotated about scene +Y by GMST(simulated UTC) every rendered
frame. A test confirms this rotation matches `geodeticToEci` → `eciToScene`.

**Consequences:** Future ground markers and satellites share one transform
chain. Earth's orientation is real model output. The initial camera is inertial
and does not follow Earth's rotation.

---

## ADR-006 — Deterministic fixed-step clock with accumulator and clamped deltas

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Browser animation frames are irregular. Orbital and network updates
must not depend on frame timing, and a backgrounded tab must not cause a huge
burst of steps on return.

**Decision:** `SimulationClock` converts real deltas to simulated time using
`speed × clampedDelta`, spends whole fixed steps (default 1 s), and carries the
remainder. Oversized deltas are clamped to 0.25 s. Per-call step execution is
capped (default 1,000) with the remainder kept pending, so no simulated time is
dropped. Pausing ignores real deltas. `reset()` zeroes time and pauses but
keeps the selected speed and epoch. A 10⁻⁹ s tolerance absorbs floating-point
error at exact step boundaries.

**Consequences:** State changes happen in whole fixed steps; equivalent total
real time split differently yields the same time and step count (tested).
Wall-clock progress slows during long stalls rather than jumping ahead. UI
speed choices are 1×, 10×, 60×, 300×, 1800×.

---

## ADR-007 — Separate definitions from derived runtime state

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Satellites have configured parameters and derived kinematics
(position, velocity, current power). Persisting derived values would make saved
scenarios stale and non-deterministic.

**Decision:** `SatelliteDefinition` holds initial conditions (orbit, range,
capacity, power capacity). `Satellite` extends it with engine-owned status,
current power, and ECI position/velocity. `SavedScenario` stores definitions and
ground stations only.

**Consequences:** The engine is the only producer of kinematic state. Scenario
loading always recomputes from time zero.

---

## ADR-008 — Throttled store snapshots; direct clock reads in the render loop

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Updating React state every animation frame rerenders readout
components unnecessarily and couples UI cost to physics.

**Decision:** `simulationStore.advance` publishes snapshots at most every
100 ms while running; explicit actions publish immediately. R3F's `Earth`
component reads `clock.timeSeconds` directly inside `useFrame` and sets mesh
rotation without React state. Components subscribe to narrow store slices.

**Consequences:** The 3D scene updates smoothly at display frame rate while text
readouts update at 10 Hz. Future engine snapshots can use the same throttling.
The timeline playhead animates its CSS `left` transition between 10 Hz updates.

---

## ADR-009 — No engine, orchestrator, or fake entities in Phase 1

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** The assignment requires a correct architecture first and explicitly
forbids fake satellite movement or fake links. A placeholder engine or
`SimulationOrchestrator` with nothing to orchestrate would add empty files and
could encourage mock behavior.

**Decision:** Implement the `SimulationEngine` contract, config/state/event
modules, and the clock. Defer the space engine implementation and orchestrator
to Phase 2. Do not create `Satellite.tsx`, `OrbitalPath.tsx`, etc. until their
models exist. The 3D scene renders only the Earth and environment.

**Consequences:** The workspace shows honest context (Earth, clock, controls,
empty infrastructure counts, "no scenario loaded") rather than invented data.
Phase 2 adds the missing layer without restructuring the scene or stores.

---

## ADR-010 — Local Earth textures from three.js examples with attribution

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** High-quality Earth rendering needs day, night, cloud, normal, and
specular maps. Fetching from a CDN at runtime adds an external dependency, and
procedural textures would not look recognizably like Earth.

**Decision:** Store five textures locally under `public/assets/earth/`, copied
from `mrdoob/three.js` `examples/textures/planets/` (day, night, clouds,
normal, specular). Credit three.js (MIT) and NASA public-domain imagery in
`public/assets/earth/ATTRIBUTION.md` and the README. Document scene lighting as
illustrative.

**Consequences:** The app runs offline and on Vercel with no image host or
remote image configuration. Total texture payload is about 1.6 MB and loads
lazily with the 3D scene.

---

## ADR-011 — Persistence behind a StorageAdapter with versioned envelopes

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** LocalStorage is required initially, but a database may replace it
later. Browser storage can be unavailable, blocked, full, or contain corrupt
data.

**Decision:** Define `StorageAdapter` (`getItem`, `setItem`, `removeItem`).
`LocalStorageAdapter` never throws and reports failure by `false`/`null`;
`MemoryStorageAdapter` is the SSR/test fallback. `scenarioStorage` persists
`{ version: 1, scenarios: [...] }` under `conflux.scenarios.v1`, filters
malformed records, and treats corrupt data as empty.

**Consequences:** `scenarioStore` and future UI are isolated from storage
details. A future backend adapter can replace the storage layer without
touching scenarios. Storage is covered by unit tests; no scenario UI uses it
yet because scenario definitions arrive in Phase 5.

---

## ADR-012 — Scheduled sections show honest notices, not placeholders

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** The shell needs Scenario Lab and Analytics navigation entries, but
those features depend on engines planned for Phases 3–5.

**Decision:** Keep `/experiments` and `/analytics` routes in the shell and mark
them "Soon". Each renders `ModuleNotice` listing planned capabilities and the
phase that delivers them. No charts, metrics, or experiment controls are shown.
The workspace's right panel explains the same boundary.

**Consequences:** Students are not misled by fake data, and the navigation
structure and design language are already in place for later phases.

---

## ADR-013 — Analytic circular two-body propagation for Phase 2

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Satellites need real orbital motion before rendering, and the
project requires deterministic, testable behavior. A numerical integrator adds
timestep sensitivity and drift; the element model already carries eccentricity
and argument of periapsis.

**Decision:** Implement circular two-body propagation analytically in
`lib/simulation/space/orbitalMechanics.ts`: `n = √μ ÷ √r³`, `T = 2π ÷ n`,
`v = √μ ÷ √r`, argument of latitude `u = argumentOfPeriapsis + M₀ + nΔt`,
rotated by inclination about +X then by RAAN about +Z. Position and velocity are pure functions of
absolute simulated Unix time. Only `eccentricity === 0` is accepted; elliptical
orbits throw `RangeError` with a clear message. `propagateOrbit` is the single
entry point so a Kepler solver can be added later without changing callers.

**Consequences:** Motion is exactly repeatable for identical simulated time and
does not depend on frame rate or step slicing. Periodicity checks are limited
only by floating-point resolution of Unix time (~0.24 µs at the 2026 epoch,
sub-millimeter position effect). Physical fidelity is educational: no drag, J2,
third-body, radiation pressure, or maneuvers.

---

## ADR-014 — Engine owns state; orchestrator binds clock steps; store stays thin

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** Phase 1 defined the clock and engine contract but no engine. The UI
must never compute orbital state, and React snapshots must stay decoupled from
fixed-step updates.

**Decision:** `SpaceSimulationEngine` implements `SimulationEngine`, initializes
from `createSpaceInitialState(input, config)`, recomputes kinematics from
orbital elements in `initialize`/`reset`/`step`, and returns new immutable state
objects. Events change only engine state and reject invalid transitions with
`{ accepted: false, reason }` without changing state. `SimulationOrchestrator`
in `lib/simulation/core` runs one `engine.step(fixedStepSeconds)` per fixed step
from `SimulationClock.advance`, throttles snapshots to `snapshotIntervalMs`
(default 100 ms), and overlays clock-owned fields (`simulationTimeSeconds`,
`running`, `timeAcceleration`) onto `getState()`. `simulationStore` creates the
demo scenario and config, owns clock/engine/orchestrator, publishes snapshots,
and generates deterministic event ids (`evt-0001`, reset with the run).

**Consequences:** Engine logic is testable without React or a browser.
Orchestration and throttling are tested independently. The UI gets consistent
snapshots at 10 Hz and immediately after explicit actions.

---

## ADR-015 — Seeded demonstration constellation, separate from experiments

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** The workspace needs satellites and orbital tracks to exercise the
engine and 3D scene, but Phase 5 defines the three graded experiments. Hardcoded
entity arrays in components would violate the architecture and determinism
rules.

**Decision:** Add `lib/scenarios/demonstrationConstellation.ts` with
`createDemonstrationScenario({ epochUnixSeconds?, seed? })`. It builds 12
communication satellites in 3 planes (4 per plane, 1,200 km altitude, 53°
inclination, RAAN 15°/75°/135°) from an explicit seed (default `20260101`,
mulberry32). The seed controls per-plane phase offsets and small per-satellite
phase jitter; geometry stays fixed. The scenario is named and described as a
demonstration, not an experiment, and uses `ScenarioDefinition` in
`types/scenarios.ts`.

**Consequences:** The workspace has realistic multi-plane motion with
reproducible initial conditions. Phase 5 can add a separate scenario registry
and experiment definitions without reusing this id. Ground stations are
intentionally empty until Phase 3.

---

## ADR-016 — Per-frame analytic satellite rendering and deduplicated orbit tracks

**Date:** 2026-12-18 · **Status:** Accepted

**Context:** React state updates at 10 Hz would make satellite markers visibly
step at 60 fps, while updating React at frame rate would be wasteful. Orbital
tracks must show the actual model path, not hand-drawn circles.

**Decision:** `Satellite` reads `simulationStore.clock` directly inside
`useFrame`, calls the same `propagateOrbit` function as the engine at
`epoch + clock.timeSeconds`, and maps the ECI result with `eciToScene`. Orbit
tracks are built with `sampleCircularOrbitEci` and deduplicated by
`getCircularOrbitPlaneKey` (radius, inclination, RAAN; phase excluded), so four
phase-offset satellites in one plane share one ring. React subscribes to
10 Hz snapshots for status/selection and list data. Disabled satellites remain
on orbit but render dimmed; selection adds a halo; colours are presentation
only.

**Consequences:** Rendering is smooth at display frame rate without React
re-renders, and remains a pure function of simulated time (no synthetic
animation). Engine and renderer share one propagation implementation.
Selected-plane highlighting is available for free. Marker size and styling are
illustrative, not physical.

---

## ADR-017 — Demonstration planes differ in altitude, inclination, and category

**Date:** 2026-12-20 · **Status:** Accepted (supersedes the single-geometry
configuration in ADR-015)

**Context:** Phase 2 requires the demonstration to show meaningful differences
in orbital behavior and distinguishable satellite categories. An initial
single-shell constellation (all 1,200 km, 53°) showed only one period and one
orbital shell, and all satellites shared one category.

**Decision:** `DEMONSTRATION_PLANES` defines three planes, four satellites
each: 1,200 km / 53° / RAAN 15° / communication, 700 km / 98° / RAAN 75° / earth
observation, and 1,800 km / 28.5° / RAAN 135° / weather. The seed still controls
only per-plane phase offsets and per-satellite phase jitter. Marker colours
follow satellite category; orbit-ring colours follow the plane
(`components/space/satelliteVisuals.ts`). Both colour maps are presentation
only.

**Consequences:** The scene shows distinct periods (109.27 / 98.62 / 122.51
min), ground tracks, and shell radii. The camera is pulled back so the largest
ring (1,283 km altitude equivalent) fits. Existing scenario id, seed, epoch,
IDs, and names are unchanged; tests assert the varied geometry and periods.

---

## ADR-018 — Orbit edits are validated domain events with explicit bounds

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Users need to reconfigure satellite orbits from the interface
without letting invalid values enter simulation state or bypassing the engine's
event model. The engine already supported `ORBIT_MODIFIED`, but there was no
pure validation path or UI.

**Decision:** Add `altitudeToOrbitalRadiusMeters`,
`orbitalRadiusToAltitudeMeters`, and `createConfiguredCircularOrbit` to
`orbitalMechanics.ts`. Edits allow altitude 160–100,000 km and inclination
0–180° inclusive; RAAN and mean anomaly are normalized angles. Out-of-range or
non-finite values throw `RangeError` and are never clamped. The UI converts
km/degrees to SI at the boundary, keeps the orbit epoch and argument of
periapsis, and dispatches one `ORBIT_MODIFIED` event through
`simulationStore.modifyOrbit`. The engine recomputes position and velocity at
the current simulated time; Reset restores the scenario orbits.

**Consequences:** Physics stays in pure modules; the store holds no validation
or math beyond event construction. Orbit edits are deterministic and appear in
the same event sequence as disable/enable events. The selected satellite's
category, status, power, and communication parameters are unchanged by an
orbit edit. The engine still rejects malformed or unsupported orbits with a
reason.

---

## ADR-019 — Visibility uses one ECI geometry model and a segment-sphere obstruction test

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Phase 3 requires communication links only when geometry and
operational rules allow them. Distance-only checks can create false links below
the horizon or through the Earth, and separate station/inter-satellite frames
would risk inconsistent results.

**Decision:** Ground stations store geodetic latitude, longitude, and elevation
and convert to ECI at the simulated time with the shared `geodeticToEci` (GMST
rotation). Local up is the radial station ECI direction on the spherical Earth.
Satellite-ground visibility checks operational status, elevation, Earth
obstruction, minimum elevation, and range in a documented precedence
(`invalid-position`, offline statuses, `below-horizon`, `earth-obstructed`,
`below-minimum-elevation`, `out-of-range`, `visible`). Earth obstruction finds
the closest point of the station-satellite or satellite-satellite segment to
Earth's center and blocks when it is below R − 1 mm; tangency is clear.
Range is limited by the smaller endpoint range. Inter-satellite links use the
same ECI positions and obstruction function.

**Consequences:** One geometry implementation serves ground links, inter-satellite
links, station lists, and tests. Below-horizon ground cases still report the
computed `earthObstructed` flag, while status precedence stays predictable.
Spherical Earth and straight-line geometry remain approximations (no terrain,
refraction, antenna patterns, or RF budgets).

---

## ADR-020 — Scheduled graph rebuilds with deterministic capacity allocation

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Satellite motion is continuous, but recalculating every visibility
pair on every display frame would couple graph work to rendering. The network
must still disappear/appear with geometry and react immediately to user events.
Capacity also needs a simple, honest model that later phases can replace.

**Decision:** `SpaceSimulationEngine` rebuilds links, station runtime lists,
graph metrics, and components on initialization/reset, every configured
`networkUpdateIntervalSeconds` of simulated time (default 1 s, matching the fixed
step), and immediately after every accepted satellite/orbit/ground-station event.
`computeNetwork` evaluates all satellite-ground pairs (and optionally all
satellite-satellite pairs), creates links only for status `visible`, and builds
a `CommunicationGraph` over every satellite and station node (offline nodes stay
isolated). Capacity is the smaller endpoint capacity; fixed offered demand (120 Mbps
sat-ground, 30 Mbps inter-sat) is allocated in link-id order subject to link and
remaining node capacity; utilization is allocated/capacity. Latency is one-way
speed-of-light propagation. Metrics include totals/operational counts, links by
type, components, isolated nodes, satellites without a ground path, reachable
operational stations, average geometric visibility, density, average degree,
largest component size, and average utilization.

**Consequences:** Graph work is independent of frame rate and cheap for the
current constellation. A larger interval can leave link existence stale by at
most that interval while rendered endpoints still move; the default 1 s interval
matches engine steps. All results are deterministic for a given state, time, and
event sequence. Demand/utilization values are model assumptions, not measured
bandwidth; routing, congestion, resilience, and coverage remain later work.

---

## ADR-021 — Ground-station management is event-driven and scenario-neutral

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Users must add, edit, disable, and remove stations without
mutating simulation state from components, and all scenarios must use the same
visible network system. The existing event model already handled satellite
changes.

**Decision:** Add `GROUND_STATION_ADDED`, `GROUND_STATION_MODIFIED`, and
`GROUND_STATION_REMOVED` to the typed event union and engine, alongside
`GROUND_STATION_DISABLED` / `GROUND_STATION_ENABLED`. Pure builders
(`createConfiguredGroundStation`, `applyGroundStationChanges`) validate station
parameters with `RangeError` and never clamp. `simulationStore` exposes event
actions with sequential deterministic ids; components dispatch actions only.
"The Global Ground Network" is a predefined scenario built from the existing
constellation plus six documented sample stations (Boulder, Atacama, Svalbard,
Nairobi, Tokyo, Alice Springs), with inter-satellite links enabled; a scenario
registry allows switching to the Demonstration Constellation. 3D station markers
and links are rendered from engine state and pure transforms only.

**Consequences:** Station changes rebuild links and metrics immediately and are
deterministic. Removing a station removes its links and disruption entry;
disabling removes links but keeps the station listed. The UI has no scenario-
specific visualization logic, and future scenarios can reuse the same station,
visibility, and graph modules. Coordinates and capacity bounds remain documented
approximations, and scenario persistence UI is still deferred.

---

## ADR-022 — Central typed event and cascade pipeline in the space engine

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Phase 4 needs link failures, power depletion, demand changes, and
really grounded cascading consequences without scattering state edits across UI
components or coupling simulation logic to React/Three.js.

**Decision:** Keep one discriminated `SimulationEvent` union with source,
description, target payload, simulation timestamp, and caller-assigned unique
id. `failures/eventValidation.ts` validates payloads centrally; the engine's
`processEventSequence` validates/applies each event, rebuilds the network
immediately, evaluates indirect consequences from before/after graph snapshots
(`failures/impact.ts`), appends a chronological `SimulationEventRecord`, and
enqueues only legitimate automatic follow-ups (`POWER_DEPLETED` /`POWER_RESTORED`).
It repeats to an empty queue or `MAX_CASCADE_ITERATIONS = 16`. Duplicate ids and
invalid transitions are rejected without committing state. Consequence records
carry `causeEventId`, automatic events carry `causedByEventId`, and automatic
ids are deterministic.

**Consequences:** Every disruption goes through the same pure, testable path;
history ordering uses simulation time; repeated processing cannot duplicate an
event. Only power depletion is an automatic secondary failure. Disconnected
nodes remain operational and are described as indirect consequences. Event
replay from history is not yet implemented; history is recorded in a form that
can support it later.

---

## ADR-023 — Failed links persist separately from geometric visibility

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Visibility rebuilds happen every step, so a manually failed link
would otherwise reappear as soon as the next visibility pass found it visible.
Users also need to distinguish geometric unavailability from operational
failure and endpoint failure.

**Decision:** Store manually failed link ids in `SimulationState.failedLinkIds`.
`computeNetwork` still evaluates visibility, but a visible link whose id is in
`failedLinkIds` is emitted with status `failed` (only while geometry and both
endpoints permit it), is excluded from graph edges, allocations, active counts,
components, and reachability, and shows a failure reason. `COMMUNICATION_RESTORED`
removes the id and rebuilds from current visibility; it does not force a link
active. Failed links are clickable in the scene/network list and can be restored
from `LinkInspector`. `COMMUNICATION_FAILURE` requires an active link.

**Consequences:** Manual failure survives scheduled visibility rebuilds and
restoration respects current orbital geometry and endpoint status. A link whose
endpoints go offline may disappear from the link list while its failure mark
persists; restoring the endpoints does not clear the mark. Removing a station
clears incident marks and disruptions. Distinguishing visibility from
operational availability is explicit in state and UI.

---

## ADR-024 — Simplified deterministic power model and local demand allocation

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Phase 4 needs resource constraints and power-driven failure without
claiming detailed spacecraft engineering or real telecommunications routing.

**Decision:** Each satellite carries capacity, current Wh, consumption and
generation Watts, and a threshold. Available satellites change energy by
`ΔE = net power rate × dt ÷ 3,600`, clamped between 0 and capacity; offline
satellites do not drain or generate. Strictly falling below the threshold queues
automatic `POWER_DEPLETED` (status offline, battery 0). Manual power changes
below/above threshold queue depletion/restoration. Demand is expressed in Mbps:
explicit node overrides (or scenario initial demand map) take precedence over
default link demand via the largest explicit endpoint demand, with explicit 0
respected. Links allocate locally in deterministic link-id order subject to link
and endpoint remaining capacity. Unserved demand, overloaded links/nodes, and
remaining capacity are reported; overload never auto-fails infrastructure.

**Consequences:** Power depletion and demand outcomes are deterministic for the
same state, time, and event sequence. Power assumptions (240 W consumption,
150 W generation, 500 Wh threshold defaults; 5,000 Wh demo capacity) are
modeled defaults, not measured spacecraft values. Local allocation means demand
is not routed across alternate paths, and overload has no secondary failure
rule. These are documented Phase 4 limitations for Phase 5 resilience work.

---

## ADR-025 — Baseline comparison, hypothetical removal, and registered experiments

**Date:** 2026-12-20 · **Status:** Accepted

**Context:** Users must compare before/after network state without fabricated
baselines, understand structural impact without mutating the simulation, and
run predefined experiments that use the general event system rather than UI
scripts.

**Decision:** Capture `baselineMetrics` only at engine initialize/reset and never
mutate it during a run. `buildDisruptionComparison` computes absolute and
percentage change for operational satellites/stations, active links, components,
isolated nodes, ground-reachable satellites, available capacity, unserved
demand, and overload counts; percentage change is `null`/“—” when baseline is
zero. Reset restores the scenario initial state and baseline. Hypothetical node
removal (`analyzeNodeRemovalImpact`) runs on a copied graph, records no event,
and never changes simulation state. Three experiments (A Missing Satellite, B
Ground Network Blackout, C Capacity Crisis) are registered in
`lib/scenarios/disruptionExperiments.ts` using the Global Ground Network and the
same event engine; their objective, completion criteria, concepts, and prompts
are displayed from the scenario registry. Experiment C uses 400 Mbps stations
and 200 Mbps initial demand on the initially linked satellites.

**Consequences:** Comparisons are always tied to the actual scenario baseline;
zero denominators are handled honestly. Hypothetical analysis cannot be confused
with failure events. Experiment outcomes emerge from simulation rules, and the
same experiment definitions are reusable by future Scenario Lab UI. Completion
criteria are guidance, not automatically graded conditions.

---

## ADR-026 — Separate resilience dimensions, transparent score, and sampled coverage

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** Phase 5 must measure resilience without conflating availability,
connectivity, capacity, and geographic coverage, and without inventing values
for missing measurements.

**Decision:** Model availability, network connectivity, capacity/demand, and
geographic coverage as separate normalized dimensions in pure modules. Missing
or zero-denominator metrics are `null`; if any score component is missing, or
weights are invalid, the composite score is `null`/“Not measurable” rather than
zero. Score `R = 100 × Σ wᵢxᵢ`, where xᵢ are availability, connectivity,
coverage, and demand served, uses 0.25 neutral default weights; weights are
validated (finite, non-negative, sum 1 ± 1e-6) and scaled proportionally in the
UI. Baseline-relative performance `P = served demand after ÷ baseline served
demand`, where served demand is allocated demand in Mbps, is reported separately and returns
`null` for zero baseline. Geographic coverage uses a deterministic lat/lon sample
grid (default 15°, explicit minimum elevation, spherical line-of-sight via the
existing visibility geometry) and reports geometric, operational, and
ground-network-access fractions separately; Global/regional/custom areas are
supported. Capacity totals count each node once to avoid shared-endpoint double
counting; local Phase 3/4 link allocation limitations remain.

**Consequences:** Users see each dimension and its contribution, and weight
changes express priorities rather than a universal standard. Coverage and
capacity results are explicitly sampled/model-limited, not continuous service
guarantees or routing solutions.

---

## ADR-027 — Deterministic greedy optimizer in a Web Worker over isolated engines

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** Optimization must reuse the real simulation/event systems, respect
budgets and constraints, avoid mutating the active simulation, and avoid
claiming global optimality or blocking the UI.

**Decision:** Use immutable cloned configurations and a deterministic greedy
local search (no random seed) evaluating each candidate with a fresh isolated
`SpaceSimulationEngine` at shared sample times; disruption constraints use the
existing typed event system. Simulated relative costs: satellite 100, ground
station 60, capacity upgrade 10 per 100 Mbps above reference capacities
(1,000/800 Mbps). Supported actions add satellites/stations, adjust orbits,
increase capacity, and change demand; six objectives and explicit budget/count/
coverage/connectivity/demand/post-disruption constraints are supported. The
search enforces structural and performance constraints, rejects invalid
configurations, reports `no-feasible-solution` with reasons when none exists,
and labels successful output best-found (not global proof). Search runs in a
Web Worker with evaluation/iteration limits and a 15 s UI timeout.

**Consequences:** The UI stays responsive and recommendations are computed by
the real engine. Greedy search may miss combinations needing a non-improving
first step; candidate sets and limits bound the search space. If the baseline
already satisfies constraints, the optimizer may return it unchanged.

---

## ADR-028 — Shared-condition comparison, sampled time series, and Experiment D

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** Comparing orbital configurations at arbitrary favorable phases or
relying on single snapshots can mislead; Experiment D needs an honest,
non-scripted design challenge.

**Decision:** Compare two configurations at a shared absolute epoch and identical
sample times with the same weights, coverage options, and disruption tests;
normalize differing source epochs and label that fact. Rows with missing metrics
stay `null` with `null` deltas. Time-series evaluation samples a configurable
window/step, holds values piecewise-constant between samples, reports averages/
minimums, full-connectivity fraction, outage intervals, total outage duration,
and maximum uninterrupted outage duration, and documents sampling dependence.
Experiment D (`experiment-resilient-constellation`) provides an 8-satellite /
4-station baseline, 1,400 budget, targets, candidate additions/orbit changes,
and a disable-satellite test; users build a design interactively (evaluated by
the real engine), run the optimizer for a best-found recommendation, and compare
both under identical conditions. Workspace UI state lives in `analyticsStore` so
results survive navigation to the 3D highlight/preview view; results are gated
by scenario/settings provenance.

**Consequences:** Comparisons and time-series results are repeatable and
explicitly sampled; Experiment D grades no scripted answer. Workspace state is
in-memory only and not persisted across full reloads in Phase 5.

---

## ADR-029 — Workspace modes and one tabbed contextual panel

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** Phase 6 required five primary modes and a cohesive workspace rather
than duplicate pages, while preserving the existing routes and working pieces.

**Decision:** Keep `/simulation`, `/experiments`, and `/analytics` as the only
primary routes. The sidebar links switch `interfaceStore.workspaceMode` plus the
relevant store tab: Simulation and Infrastructure share `/simulation` (with the
context panel's Inspect/Manage/Network tabs), Experiments is `/experiments`, and
Analysis and Optimization share `/analytics` (with the analytics tabs). No
route is duplicated for a mode. The context panel is a single component with a
shared scenario selector; below the `lg` breakpoint its body is collapsible from
its header and opens automatically when an entity is selected.

**Consequences:** Deep links still work on three routes and selected state is
shared across modes. A future mode can be added by extending the mode/tab store
without copying a page. On desktop all controls remain visible; on mobile and
tablet the viewport stays readable without hiding the inspector entirely.

---

## ADR-030 — Presentation-only visualization layers with browser preferences

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** Users need control over scene clutter without layer toggles
affecting the authoritative simulation, and preferences should survive reloads.

**Decision:** Declare ten layers in `types/interface.ts` with metadata and safe
defaults (analysis overlays off by default). Store `layerVisibility` in
`interfaceStore` with save/load/reset actions persisted under
`conflux:layer-preferences:v1`. Each 3D layer reads its flag for rendering only;
no layer action touches the simulation stores or engine. Coverage rendering uses
the existing pure coverage sampler; connectivity highlighting lives in a pure
helper. Failed infrastructure rendering reuses engine offline/failed statuses.

**Consequences:** Turning any layer off never changes simulation state, metrics,
network links, or history. Corrupt or partial stored preferences fall back to
defaults. New visualization layers must follow the same store-only pattern and
add metadata/defaults/tests.

---

## ADR-031 — Guided experiment tracks reuse registered scenarios

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** Six named experiments were required to become guided learning
experiences (eight tracks including challenges) without duplicating scenario
implementations or inventing outcomes.

**Decision:** Define eight tracks in `lib/scenarios/guidedExperiments.ts` that
reference existing `scenarioRegistry` ids. Challenge tracks share an existing
scenario with a different investigative goal and criteria. The catalog derives
initial metrics by evaluating the real configuration at t = 0; live progress
for A–C is a pure function of event history, current metrics, and baseline
metrics (`lib/scenarios/experimentProgress.ts`). Progress is a learning aid,
not an automatic grade. Reset clears history and returns to initial state.

**Consequences:** Adding a track requires no engine or scenario copy. Initial
metrics and progress are deterministic and consistent with the engine. A–C
progress uses event history plus state derivation; complex Experiment D and
coverage tracks are guided in the Analysis workspace rather than fake graded
progress.

---

## ADR-032 — Satellite CRUD through typed engine events and isolated working scenario

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** Satellite add/edit/remove must update the live simulation and
network, be validated in one place, and not mutate baseline scenarios when an
optimizer result is applied for exploration.

**Decision:** Add `SATELLITE_ADDED`, `SATELLITE_MODIFIED`, and `SATELLITE_REMOVED`
to the typed event union with central validation. Pure helpers in
`lib/simulation/space/satellites.ts` build validated definitions and apply
partial changes; the engine applies events, rebuilds the network, and cleans
incident links/failed marks/disruptions/demand on removal. UI forms and store
actions use only this path. `loadWorkingScenario(config, name)` installs an
in-memory initial state under `working-scenario` derived from an immutable
configuration; registry scenarios stay unchanged, reset restores the working
configuration, and switching away asks for confirmation before discarding it.

**Consequences:** All infrastructure edits are event-driven, deterministic, and
immediately reflected in 3D/inspectors. Baseline registry data cannot be
corrupted by optimizer application. Working scenarios do not persist across
full reloads yet, and this is stated in the UI.

---

## ADR-033 — Honest feedback, onboarding, no fake scrubbing, worker progress

**Date:** 2026-12-21 · **Status:** Accepted (timeline policy amended by ADR-042)

**Context:** Phase 6 requires visible feedback, first-time guidance, understandable
optimization progress, and a timeline policy that does not mislead users.

**Decision:** Use a bounded `feedbackStore` toast queue for concise success,
info, warning, and error feedback; use `ConfirmDialog` only for destructive or
consequential actions. Onboarding is a dismissible dialog persisted under
`conflux:onboarding-dismissed:v1`, always reopenable from the header help
button, and recommends The Missing Satellite. Do not add a timeline scrubber:
the engine records event history but does not reconstruct past states. The
timeline displays live event markers and states the no-scrubbing boundary.
Optimizer worker results emit progress snapshots (evaluated, max, accepted
steps) and remain labelled heuristic best-found, not global optimal.

**Consequences:** Users get immediate, non-blocking feedback without alert
spam. Guidance never blocks returning users permanently. The interface does not
pretend unsupported historical reconstruction exists; adding real scrubbing
later requires a replay/history architecture first.

---

## ADR-034 — Pure typed Academy engine over live observations, separate persistence

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** CONFLUX Academy needed five interactive missions, contextual
explanations, persistent progress, and first-time onboarding integrated with the
real simulation, without fake demonstrations, a static tutorial site, or an AI
chatbot.

**Decision:** Put mission definitions, condition evaluation, observation
projection, explanation copy, and storage normalization in pure
`lib/tutorial/**` modules. A `TutorialProvider` feeds live observations from the
simulation, interface, and analytics stores and records clicks on annotated real
controls; completion is validated only against that observation plus recorded
real interactions. Continue cannot complete a step. Core interaction steps
cannot be skipped. Progress lives in its own Zustand store persisted through the
shared `StorageAdapter` under `conflux:tutorial-progress:v1`, separate from
simulation state and saved scenarios. Missions reference registered scenario ids
and reuse their loading policies; `useAcademyLauncher` is the only tutorial code
that loads a scenario. The overlay is a compact non-blocking spotlight card;
concept and interface copy live in one registry used by inspectors, analytics,
the tutorial card, and the persistent "What am I looking at?" help control.

**Consequences:** Missions can be added without new engine/scenario logic and
are tested at engine, persistence, full-workflow, and component levels. Tutorial
validation cannot invent simulator values or mutate saved scenarios. The
tutorial observes the current snapshot plus per-step session interactions; it
does not reconstruct historical states. First-time onboarding is non-modal and
reopenable from the header help button.

---

## ADR-035 — Progressive disclosure and five-workspace information architecture

**Date:** 2026-12-21 · **Status:** Accepted

**Context:** CONFLUX had complete simulation, analysis, optimization, experiment,
and Academy functionality, but default views showed many technical paragraphs,
controls, metrics, and explanations at once. The simulation viewport competed
with a wide context panel, analytics tabs mixed Analysis and Optimization tasks,
and experiment configuration appeared before the experiment's purpose.

**Decision:** Keep the simulation engine, stores, scenario registry, persistence
keys, and tutorial validation unchanged; change only information architecture and
presentation. Use five primary workspaces (Simulation, Infrastructure,
Experiments, Analysis, Optimization) plus Academy. Simulation is viewport-first
with compact controls/status and a narrower context panel. Below `lg` the context
panel is a fixed bottom sheet. Analysis and Optimization share `/analytics` but
show only the active workspace's tabs through a tutorial-compatible workspace
switch. Use shared `Collapsible` (`aria-expanded`/`aria-controls`) for Level 3
advanced information; selection opens Level 2 context. Inspectors use a compact
summary first, then consistent disclosures. Experiments lead with title,
description, objective, difficulty, and start action; configuration, steps, and
results are expandable. The audit is in `docs/UX_AUDIT.md`.

**Consequences:** Default views are simpler and mobile layouts avoid horizontal
overflow. All advanced controls and technical explanations remain available on
demand. Tutorial selectors were updated for the Analysis/Optimization workspace
switch and collapse state while keeping 33 steps. New UX tests cover disclosure
accessibility, compact inspectors, experiment discovery, and workspace tab
grouping.

---

## ADR-036 — Time-scheduled scenario effects inside the single engine

**Date:** 2026-12-22 · **Status:** Accepted

**Context:** Phase 7 requires multi-stage scenarios whose disruptions interact
with real infrastructure, power, and network calculations. A separate scripted
scenario runner or UI-driven timeline would duplicate engine behavior and risk
displaying states the model did not compute.

**Decision:** Extend the existing simulation state with `environmentalEffects`
and `scenarioRun`, and apply all new disruptions through typed events and the
existing `processEventSequence`/network/power paths. `SpaceSimulationEngine.step`
processes scheduled events, due effect expiries, and scenario completion on
simulated time. Scheduled entries have unique ids, absolute or relative triggers
(relative to parent event time), optional dependency ids, and deterministic event
ids. Dependencies that fail cause deterministic skips; when a dependency finishes
later than a nominal time, the event is recorded at the later time. Effects are
pure multiplier/availability records interpreted by `environment/effects.ts`;
space weather uses configurable power/capacity multipliers and temporary
`degraded` status, interference uses capacity reduction or temporary link
outage, and demand surges modify offered demand. Scenario definitions stay
data-driven in `lib/scenarios/advancedScenarios.ts`; the registry builds fresh
definitions and validates options before replacing a runtime. Initial battery
overrides are validated at state creation. User interventions reuse existing
store/engine actions and remain distinct via event `source` and
`scenarioRun.userInterventionEventIds`.

**Consequences:** Scenario behavior is deterministic, testable without React,
and produces consequences only from the actual modeled system. New scenarios
add data plus registry/track entries and optional pure helpers rather than a
parallel engine. Effects are simplified engineering approximations (no physical
space-weather/RF propagation). Power already spent is not refunded on recovery,
and restoration is immediate at current geometry/status after effect expiry or
user action. Existing scenarios remain unchanged (`scenarioRun: null`).

---

## ADR-037 — Transparent objective evaluation, results, and congestion indicators

**Date:** 2026-12-22 · **Status:** Accepted

**Context:** Advanced scenarios need clear success criteria and a results summary
without arbitrary scores, and orbital congestion must not be mistaken for
collision prediction. Scenario comparisons must not silently compare different
simulated conditions.

**Decision:** Evaluate objectives directly against existing engine metrics and
congestion indicators with explicit operators, thresholds, units, and
plain-language criteria. `buildScenarioResults` summarizes initial/final
conditions, major disruptions, observed extremes, unserved demand, disconnected
infrastructure, recovery, bottlenecks, objective status, and user interventions;
no aggregate success score is invented. Congestion is computed as satellite
count per simplified spherical altitude shell and shared-plane occupancy with
validated user thresholds; every assessment carries `collisionRiskModeled: false`
and an explicit limitation. Scenario objectives use scenario-defined thresholds,
while interface-store overrides affect indicators/3D presentation only. Observed
phase comparisons explicitly return `comparingEquivalentConditions: false` with
an explanation; equivalent-condition configuration comparisons reuse the Phase 5
shared-condition comparison under shared epoch/evaluation times.

**Consequences:** Users can see why an objective passed or failed and which
consequences came from the scenario versus their own interventions. Results are
repeatable and tied to simulation history. Density indicators are educational
planning aids, not conjunction assessment. New metrics or objectives should
prefer existing model outputs and must state any new assumption in
`docs/SIMULATION_MODELS.md` and `docs/SCENARIOS.md`.

---

## ADR-038 — Pure intelligence engine over isolated hypothetical snapshots, shared graph algorithms, cached reports

**Date:** 2026-12-22 · **Status:** Accepted

**Context:** Phase 8 needs dependency analysis, critical infrastructure
identification, vulnerability assessment, stress testing, failure propagation,
topology analysis, and recommendations. The analysis must be grounded in the
single existing simulation model, deterministic, explainable, and responsive
while the 3D simulation runs.

**Decision:** Put all Phase 8 calculations in pure modules under
`lib/simulation/intelligence/` with contracts in `types/intelligence.ts`; no
React, Three.js, or store imports. Reuse existing graph/network/resilience/
coverage/budget functions rather than duplicating simulation: clone a draft of
the current state, propagate satellite positions at the current absolute
simulated time, call `computeNetwork` and
`calculateResilienceAssessmentAt` (30° coverage default for speed), and compare
with an isolated baseline. Extend the shared `CommunicationGraph` with Tarjan
bridges and Brandes undirected betweenness instead of separate implementations.
Cache combined reports (max 4 entries) by a rounded state fingerprint and
throttle the React hook by 750 ms; compute the lighter 3D overlay report only
when an intelligence layer is enabled. Stress batches enforce visible case
limits, report tested/not-applicable/skipped counts, and use cooperative
progress/cancel with small UI chunks between yields.

**Consequences:** All findings are repeatable for a given state/options and
never mutate the active simulation or saved configurations. Stress and
recommendation tests are snapshot-specific: they do not model future orbital
motion, time-dependent cascades, repair, queues, load-aware routing, or
stochastic risk. Caching affects performance only. New analytical modules must
keep this pure boundary and reuse existing simulation functions.

---

## ADR-039 — Documented composite criticality, rule-based vulnerability severity, and tested-versus-untested recommendations

**Date:** 2026-12-22 · **Status:** Accepted

**Context:** The interface must explain why components are important and which
weaknesses matter without arbitrary warnings or a generative chatbot. Users must
also distinguish measured recommendations from suggestions.

**Decision:** Expose individual criticality measures (degree, Brandes
betweenness, articulation, dependents, alternative routes, service importance,
capacity/utilization, removal consequences) and explicitly documented composite
node/link formulas with weights, normalization, and limitations in the report
and UI. Emit vulnerability findings only when documented rules are crossed, each
with severity rationale, affected keys, measured metrics, simulation evidence,
cause, consequences, and mitigations; severity thresholds are model rules, not
failure probabilities. Generate deterministic recommendation candidates from
current findings. Where a concrete action exists (add station/satellite,
increase capacity, reduce demand), evaluate it in an isolated copy with the
existing network/resilience/budget models and label the result
`tested-improvement` or `tested-no-improvement`; otherwise label it `untested`,
set `action`/`testResult` to null, and claim no improvement. No generative AI is
used; costs use Phase 5 relative budget units.

**Consequences:** Users can inspect evidence and reproduce every recommendation
test. Findings remain snapshot-specific and model-dependent; composite weights,
severity thresholds, and cost units are transparent but not empirically
calibrated, and the tested action set is intentionally small. UI copy must keep
simulated findings clearly distinct from real-world engineering predictions.

---

## ADR-040 — Dedicated Infrastructure Intelligence workspace and presentation-only analytical layers

**Date:** 2026-12-22 · **Status:** Accepted

**Context:** Users need a place to investigate dependencies, vulnerabilities,
stress tests, topology, and recommendations, plus optional visual highlighting on
the existing 3D Earth without turning the default view into a dense dashboard.

**Decision:** Add `/intelligence` as the sixth workspace mode with tabbed
Overview, Dependency Explorer, Vulnerability Assessment, Stress Testing, and
optional Network Topology; concise defaults with expandable evidence. Add five
default-off presentation-only layers (`criticalInfrastructure`,
`vulnerableInfrastructure`, `dependencyConnections`, `capacityBottlenecks`,
`coverageWeaknesses`) to the existing layer system and generic LayerControls.
`SatelliteLayer`/`GroundStationLayer` pass critical/vulnerable flags to existing
markers; `IntelligenceOverlayLayer` renders selectable dependency lines,
bottleneck halos, and coverage-weakness points; topology SVG nodes select
through the existing interface store and can open the existing inspector.
Add **The Hidden Bottleneck** as a fifth advanced scenario with a guided track,
pre-disruption progress step, investigation prompts, and Academy concepts.

**Consequences:** Layer toggles and analytical views never alter simulation
state. Users can move between evidence panels and 3D inspection while the
simulation continues. Topology coordinates are diagrammatic rather than
geographic; the hidden gateway emerges from active visibility links, not a
scripted reveal, and objective evaluation remains based on actual engine
metrics.

---

## ADR-041 — Engineering Design Laboratory on the existing simulation engine

**Date:** 2026-12-22 · **Status:** Accepted

**Context:** Phase 9 must let users design custom space infrastructure,
evaluate tradeoffs, test disruptions, optimize, compare alternatives, and
complete engineering challenges without duplicating physics or mutating the
active simulation.

**Decision:** Model a design as a serializable engineering draft using the
existing `SatelliteDefinition`/`GroundStation` types and converters to the
existing `InfrastructureConfiguration`. Put pure design logic in
`lib/simulation/design/` and reuse orbital mechanics, visibility, network,
resilience/coverage, disruption testing, Infrastructure Intelligence, and the
Phase 5 candidate generator/action applicator. Evaluate in isolated fresh
copies with a deterministic fingerprint; run evaluation and greedy local-search
optimization in Web Workers with progress/cancel and a main-thread fallback.
Use the shared budget model in illustrative relative units, explicit objective
formulas and normalized balanced weights, and fixed challenge criteria checked
from real reports. Persist designs and saved reports separately in a versioned
`conflux.designs.v1` browser envelope. The optimizer returns a best-found
proposal only; Accept is explicit and guarded by the baseline fingerprint. The
3D design preview owns a separate preview time via an optional `Earth` clock
override and uses the draft only.

**Consequences:** The lab produces technically grounded, reproducible results
without changing active simulation or existing scenarios. Circular two-body
orbits, coarse coverage sampling, unweighted grids, simplified relative costs
and capacity allocation, deterministic disruption targets, and heuristic
(non-global) optimization remain explicit limitations; saved data is
browser-local and proposals are not persisted.

---

## ADR-042 — Deterministic timeline scrubbing via fixed-step replay

**Date:** 2026-12-24 · **Status:** Accepted

**Context:** Users need to inspect when links, outages, and scenario events
change, not only watch them in real time. ADR-033 rejected a fake scrubber;
the engine still does not store arbitrary historical snapshots.

**Decision:** Make `SimulationTimeline` a real scrubber backed by
`simulationStore.seekTo(timeSeconds)`. Seeking pauses playback, aligns to the
nearest fixed step, and clamps to the scenario duration when present. Forward
seeks step the existing orchestrator; backward seeks rebuild the scenario from
its definition and replay recorded store events at their simulated timestamps.
Scheduled scenario events, environmental effects, network links, metrics,
outages, and event history are therefore recalculated at the target timestamp.
Only accepted events dispatched through the store are recorded for replay;
`ScenarioTimeline` remains a read-only event list.

**Consequences:** Scrubbing provides honest live-session replay without
fabricated history or new persistence. Branching history, persisted replay
logs, and checkpoint snapshots are not supported; direct operations-engine
interventions outside store dispatch are not replayed.

---

## ADR-043 — Geometric conjunction screening separated from operational collision assessment

**Date:** 2026-12-24 · **Status:** Accepted

**Context:** Phase 13 must identify close approaches from public orbital
catalogs without inventing covariance, collision probability, or operational
certification, and without creating a second SGP4 engine or mutating real
records.

**Decision:** Reuse Phase 12 `SGP4Propagator` for real objects and add an
elliptic two-body Kepler propagator for hypothetical satellites, seeded
fragments, and post-maneuver trajectories. Conjunction screening uses
deterministic radial-interval broad phase with a 100 km guard, canonical capped
pairs, identical-time sampling, local-minimum detection, and golden-section
refinement. Records always declare geometric screening only
(`operationalAssessment: false`, `uncertaintyAvailable: false`,
`collisionProbability: null`). Hypotheticals, fragments, and maneuver proposals
are isolated from catalog records and saved designs. Debris generation is
seeded and bounded; cascades fire only on actual modeled encounters. Long-term
sustainability is annual mean-field accounting with no composite score and
explicitly reports screening/collision metrics as null unless actual results
are supplied. Interval, pair, sample, fragment, generation, and coverage
bounds prevent unbounded computations; screening yields in batches with
progress/cancel.

**Consequences:** Users get reproducible, transparent geometric analysis and
educational maneuver/debris/scenario tradeoffs. Covariance-aware probability of
collision, TEME→J2000/GCRF rotation, perturbation models, calibrated breakup
models, finite-thrust transfers, and operational validation remain out of
scope and are labeled as limitations. Live provider availability still depends
on network/credentials and was not verified in this environment.


---

## ADR-044 — Deterministic multi-agent runtime with centralized authorization and isolated comparisons

**Date:** 2026-12-24 · **Status:** Accepted

**Context:** Phase 14 needs autonomous agents that monitor real simulation
state, coordinate over modeled links, respect shared resources and constraints,
and teach decision transparency without creating a second simulation, bypassing
authorization, or claiming real spacecraft autonomy or machine learning.

**Decision:** Put pure deterministic agent logic in `lib/agents/**` with contracts
in `types/agents.ts`; the runtime executes only through an `AgentCommandPort`
that dispatches existing typed events/operations controls. Use six specialized
agent types with fixed capabilities, validated lifecycle transitions, candidate
generation from actual observations, four policies including utility scoring
`U = w₁P + w₂R + w₃C − w₄K`, and full decision records. Centralize action risk,
autonomy Levels 1–4, approvals, restricted-action non-execution, pause/disable/
override auditing, and human controls. Use deterministic BFS routing over active
modeled links with capacity reservation, hop delay, duplicate rejection, and
delivery-time revalidation. Resolve concurrent proposals centrally by priority,
risk, agent id, target key, and decision id with exclusive target reservation
per cycle for non-low-risk actions. Keep policy adaptation bounded,
deterministic, logged, reversible, and incapable of changing capabilities or
approval rules. Run policy/strategy/design comparisons in fresh isolated engines
with identical initial state and event sequence, leaving active simulation,
catalog records, and saved designs untouched. Use readable Unicode formula
notation without underscores, parentheses, or brackets.

**Consequences:** Users can inspect honest deterministic decisions,
coordination, authorization, and comparisons while existing engine/operations
behavior remains authoritative. Comparisons are short educational scenarios, not
exhaustive optimizations; routing is message-level capacity reservation, not a
full network flow or RF model; simulated agents are explicitly not real
spacecraft autonomy. Browser visual review and live external network retrieval
were not verified in this environment.
