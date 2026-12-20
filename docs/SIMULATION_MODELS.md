# Simulation Models

This document describes every mathematical model used by CONFLUX, its units,
assumptions, and limitations. It also lists models that are planned but **not
implemented yet**, so no reader mistakes a stated formula for active behavior.

Status labels used below:

| Label | Meaning |
| --- | --- |
| **Modeled** | Implemented in code and covered by tests. |
| **Approximation** | Implemented with a documented simplified physical model. |
| **Illustrative** | Visual only; never used to compute simulation state. |
| **Planned** | Specified for a later phase; not implemented yet. |

## 1. Units and conventions

### 1.1 Units

- Internal simulation quantities use **SI base units**: meters (m), seconds (s),
  radians (rad), and derived units (m/s, m³/s²). Angles are radians.
- Power budget fields use watt-hours (Wh): `powerCapacityWh`,
  `currentPowerWh`. This is a simplified energy budget, not a full power system.
- Data-rate fields use megabits per second (Mbps): `communicationCapacityMbps`,
  `capacityMbps`, `demandMbps`.
- Display-only fields carry explicit suffixes, e.g. `latencyMs`, `...Deg`.
- Every physical field name in `types/` states its unit. Conversions live in
  `lib/simulation/shared/units.ts`; there is no implicit km ↔ m mixing.
- Time is Unix seconds in UTC. Simulated absolute time is
  `epochUnixSeconds + simulationTimeSeconds`. The default epoch (t = 0) is
  **2026-01-01T00:00:00Z = 1,767,225,600 s**.

### 1.2 Coordinate frames

| Frame | Definition | Units |
| --- | --- | --- |
| Geodetic (spherical) | Latitude in [−π/2, π/2] (positive north), longitude (positive east), altitude above a sphere | rad, m |
| ECEF | Earth-centered, Earth-fixed, right-handed. +X at lat 0°, lon 0°; +Y at lat 0°, lon 90°E; +Z through north pole | m |
| ECI | Earth-centered inertial, right-handed, same axes as ECEF at GMST = 0 | m |
| Scene | Three.js right-handed Y-up rendering frame. ECI axes mapped: `(x, y, z)_scene = (x, z, −y)_ECI × sceneEarthRadius / R_E` | scene units |

`sceneEarthRadius` defaults to 1, and `R_E = 6,371,000 m`. So **1 scene unit =
6,371 km**.

## 2. Implemented models (Phases 1–2)

### 2.1 Spherical Earth figure — Approximation

Reference: `lib/simulation/space/coordinateTransforms.ts`,
`geodeticToEcef` / `ecefToGeodetic`.

The Earth is modeled as a sphere of mean radius:

```text
R_E = 6,371,000 m
```

For geodetic latitude φ, longitude λ, and altitude h:

```text
r = R_E + h
x_ECEF = r cos φ cos λ
y_ECEF = r cos φ sin λ
z_ECEF = r sin φ
```

The inverse conversion is:

```text
r = sqrt(x² + y² + z²)
φ = asin(z / r)
λ = atan2(y, x)
h = r − R_E
```

Assumptions and limitations:

- Latitude is **geocentric** (equal to geographic latitude on a sphere). The
  WGS84 ellipsoid (flattening ≈ 1/298.257) is not modeled. Real Earth radius
  varies by about ±21 km between equator and poles (~0.3%).
- Longitude at the poles is undefined and returned as 0.
- The model is adequate for teaching visibility, coverage, and network
  behavior, and it keeps the rendered sphere, markers, and visibility geometry
  consistent with each other. It is **not** suitable for navigation, geodesy,
  or high-accuracy orbit determination.
- Invalid inputs throw `RangeError`: non-finite values, |φ| > π/2, an altitude
  that puts the point at or inside the Earth's center, or converting the Earth's
  center to geodetic coordinates.

Tests in `tests/coordinateTransforms.test.ts` verify cardinal points, altitude
scaling, and round trips across latitudes, longitudes, and altitudes.

### 2.2 Earth rotation and GMST — Approximation

Reference: `gmstRadFromUnixSeconds` in `coordinateTransforms.ts`; constants in
`lib/simulation/shared/constants.ts`.

Greenwich Mean Sidereal Time is computed with the IAU 1982 linear formula:

```text
d = (unixSeconds − 946,728,000) / 86,400          (days since J2000.0)
GMST_deg = 280.46061837 + 360.98564736629 × d
GMST_rad = normalize(GMST_deg × π / 180)          (result in [0, 2π))
```

J2000.0 = 2000-01-01T12:00:00 UTC = 946,728,000 Unix seconds. At the default
simulation epoch (2026-01-01T00:00:00Z) the formula gives GMST ≈ 100.66°.
Derived values:

```text
Earth rotation rate  ≈ 7.29211586 × 10⁻⁵ rad/s
Sidereal day         ≈ 86,164.0905 s
```

Frame rotation between ECEF and ECI:

```text
r_ECI  = Rz(+GMST) · r_ECEF
r_ECEF = Rz(−GMST) · r_ECI

Rz(θ) about +Z:  x′ = x cos θ − y sin θ
                 y′ = x sin θ + y cos θ
                 z′ = z
```

Assumptions and limitations:

- **UT1 is approximated by UTC.** The difference |UT1 − UTC| is below 0.9 s;
  one second of Earth rotation is about 7.29 × 10⁻⁵ rad (≈ 465 m at the
  equator). Leap seconds are not modeled; Unix time is treated as a uniform
  scale.
- The linear formula neglects precession, nutation, and polar motion. The
  formula itself is the standard 1982 approximation; its error grows to about
  0.1° over decades relative to a full precession/nutation model.
- The model is used consistently for the rendered Earth orientation and will be
  used for ground-station and coverage geometry. It is not an attitude or
  navigation-grade Earth orientation model.
- Tests check the J2000 value, the rotation rate, the sidereal-day period, range
  normalization, and ECI ↔ ECEF round trips.

### 2.3 Scene mapping and Earth rendering frame — Modeled (rendering convention)

Reference: `eciToScene` in `coordinateTransforms.ts`; `components/space/Earth.tsx`.

```text
scale = sceneEarthRadius / R_E
x_scene =  x_ECI × scale
y_scene =  z_ECI × scale
z_scene = −y_ECI × scale
```

This is a right-handed rotation (determinant +1) that maps ECI +Z (north) to
scene +Y and preserves length.

The Earth render group uses an **Earth-fixed local frame**: local +X is the ECEF
+X axis (longitude 0), local +Y is the north pole, local +Z follows the ECEF
right-hand rule. Each rendered frame the group rotation is set to:

```text
rotation.y = GMST(epochUnixSeconds + clock.timeSeconds)
```

This rotation is computed from the simulation clock, not animated. A test
verifies that rotating a longitude-0 surface point by `+GMST` about scene +Y
equals the transform chain `geodeticToEci` → `eciToScene`, and the same for a
point at 90°E. Satellite positions already use this chain; future ground-station
markers and link endpoints must use the same transform chain so everything stays
aligned.

### 2.4 Simulation clock and time integration — Modeled

Reference: `lib/simulation/core/SimulationClock.ts`,
`lib/simulation/core/SimulationConfig.ts`.

Defaults: fixed step 1 s, speed 60 simulated seconds per real second, epoch
2026-01-01T00:00:00Z, maximum real delta 0.25 s, maximum 1,000 steps per update.
Speed presets: 1×, 10×, 60×, 300×, 1800×. Accepted range: speed > 0 and
≤ 86,400; fixed step between 0.01 s and 3,600 s.

For each real-time delta Δt (seconds) while running:

```text
Δt_clamped   = min(Δt, maxRealDeltaSeconds)               (Δt ≥ 0 required)
pendingSim  += Δt_clamped × speedMultiplier
dueSteps     = floor((pendingSim + 10⁻⁹ s) / fixedStepSeconds)
steps        = min(dueSteps, maxStepsPerAdvance)
pendingSim  -= steps × fixedStepSeconds                    (remainder kept)
timeSeconds += steps × fixedStepSeconds
stepsExecuted += steps
```

Rules:

- While paused, deltas are ignored and nothing accumulates.
- `stepOnce()` advances exactly one fixed step immediately, running or paused,
  without changing the accumulator.
- `reset()` zeroes time, accumulator, and step count, and pauses. The epoch and
  the selected speed are kept.
- `setSpeed()` affects future real deltas only; elapsed time is not rewritten.
- If more steps are due than `maxStepsPerAdvance`, only the cap is spent now and
  the rest stays in the accumulator (no simulated time is dropped).
- The 10⁻⁹ s tolerance absorbs binary floating-point error at exact step
  boundaries (for example `(1/60) × 60 = 0.9999999999999999`).

Determinism and limitations:

- State advances in whole fixed steps. With the same initial state, parameters,
  event sequence, and total real-time budget (without hitting the cap), the
  resulting time and step count do not depend on how real time was sliced into
  frames. Tests verify this with 0.25 s, 0.004 s, and 0.001 s slices.
- Real-time input itself comes from `requestAnimationFrame`, so wall-clock
  progress varies with display refresh and tab visibility. That is timing, not
  physics: the engine's results at a given simulation time must be a pure
  function of state, time, and events.
- Delta clamping intentionally makes long stalls (background tabs, debugger
  pauses) advance at most 0.25 real seconds. This avoids an unbounded burst on
  return. The cost is that simulated time falls behind wall-clock time across
  long stalls.
- `SimulationOrchestrator.advance` executes `engine.step(fixedStepSeconds)` once
  for every fixed step returned by the clock, so engine time matches clock time
  exactly (see section 2.7).

### 2.5 Validation rules — Modeled

Reference: `lib/simulation/shared/validation.ts`.

- All numeric inputs must be finite. Violations throw `RangeError`.
- Orbital elements: semi-major axis > R_E, eccentricity in [0, 1), finite
  angles and epoch.
- Ground stations: latitude in [−π/2, π/2], altitude ≥ −1,000 m, minimum
  elevation in [0, π/2], positive range and capacity, valid status.
- Satellite definitions: non-empty id/name, known category, valid orbit,
  positive range, capacity, and power capacity.
- Invalid configuration values are rejected, never silently coerced.

### 2.6 Two-body circular orbital propagation — Approximation

Reference: `lib/simulation/space/orbitalMechanics.ts`; constants in
`lib/simulation/shared/constants.ts`.

Earth is a point mass with standard gravitational parameter
μ = 3.986004418 × 10¹⁴ m³/s². Only circular orbits (`eccentricity = 0`) are
supported in Phase 2. For semi-major axis (orbit radius) r:

```text
Mean motion:      n = sqrt(μ / r³)              (rad/s)
Orbital period:   T = 2π sqrt(r³ / μ)           (s)
Circular speed:   v = sqrt(μ / r)               (m/s)
```

For the demonstration orbit r = 6,371,000 + 1,200,000 = 7,571,000 m:

```text
T ≈ 6,556.03 s  (≈ 109.27 min)
v ≈ 7,255.92 m/s
n ≈ 9.5838 × 10⁻⁴ rad/s
```

Orbital elements are converted to ECI using the standard perifocal rotation
`Rz(RAAN) · Rx(inclination) · Rz(argumentOfPeriapsis)`. For a circular orbit
the argument of latitude is

```text
u(t) = argumentOfPeriapsis + meanAnomalyAtEpoch + n × (t − orbit.epochUnixSeconds)
```

with position and velocity in the orbital plane
`[r cos u, r sin u, 0]` and `[−v sin u, v cos u, 0]`, rotated by inclination
(about +X) and RAAN (about +Z). `t` is the absolute simulated Unix time
(`epochUnixSeconds + simulationTimeSeconds`).

Properties and tests (`tests/orbitalMechanics.test.ts`):

- Radius and speed are constant; position and velocity stay orthogonal.
- Propagation is periodic with period `T` and depends only on absolute target
  time, not on how time was stepped.
- Equatorial, inclined, and rotated-RAAN geometries are checked against
  hand-derived positions and velocities; argument of latitude combines
  argument of periapsis and mean anomaly.
- Elliptical orbits (`eccentricity ≠ 0`) throw `RangeError` with a message that
  elliptical propagation is not implemented yet. Invalid elements and
  non-finite times also throw.
- `sampleCircularOrbitEci` samples one closed ring from the same model (used for
  rendering); `getCircularOrbitPlaneKey` groups circular orbits by radius,
  inclination, and RAAN, ignoring phase.

Assumptions and limitations:

- Point-mass Earth only: no drag, J2 oblateness, third-body gravity, solar
  radiation pressure, relativity, or maneuvers. Accuracy is educational, not
  operational. Real LEO orbits precess and decay; the demonstration orbit
  period is therefore an idealized two-body value.
- Absolute Unix time near 2026 is ≈ 1.77 × 10⁹ s. IEEE-754 doubles have about
  0.24 µs resolution at that magnitude; multiplied by n ≈ 9.6 × 10⁻⁴ rad/s this
  gives sub-millimeter position differences for the same geometry reached by
  different arithmetic paths. Tests therefore use sub-centimeter tolerances for
  periodicity comparisons. No integration error accumulates because the solution
  is analytic.
- No eccentricity, argument-of-periapsis distinction, or Kepler solver yet.

### 2.7 Space simulation engine and orchestrator — Modeled

Reference: `lib/simulation/space/SpaceSimulationEngine.ts`,
`lib/simulation/core/SimulationOrchestrator.ts`.

`SpaceSimulationEngine` implements the environment-agnostic `SimulationEngine`
contract:

- `createSpaceInitialState` validates scenario definitions (unique ids, valid
  orbital elements), computes ECI kinematics at the config epoch, sets every
  satellite `operational` with full battery, and leaves links, disruptions,
  and metrics empty/`null`.
- `initialize` / `reset` validate and copy state and **recompute** kinematics
  from orbital elements and simulation time, so stored or stale positions can
  never override the model.
- `step(dt)` advances simulated time by `dt` and propagates every satellite
  analytically at `epochUnixSeconds + simulationTimeSeconds`.
- Each method returns a new state object; previously returned snapshots are not
  mutated.
- Supported events:
  - `SATELLITE_DISABLED`: requires an existing, non-offline satellite. Marks it
    `offline`, records an `ActiveDisruption` (`kind: "satellite-disabled"`,
    `targetId`, `startedAtSimSeconds`, optional `reason` description). The
    satellite stays in the state and keeps moving on its orbit.
  - `SATELLITE_ENABLED`: requires an offline satellite. Restores `operational`
    and removes its satellite-disabled disruption.
  - `ORBIT_MODIFIED`: requires valid circular orbital elements. Replaces the
    orbit and recomputes the satellite's position and velocity at current
    simulated time.
- Rejected events (malformed envelope, unknown target, invalid payload,
  redundant transition, elliptical orbit) return `{ accepted: false, reason }`
  and leave state unchanged, including object identity of the state snapshot.
- `GROUND_STATION_DISABLED`, `GROUND_STATION_ENABLED`, `COMMUNICATION_FAILURE`,
  `POWER_DEPLETED`, and `DEMAND_CHANGED` are rejected as not supported yet.

`SimulationOrchestrator` binds a `SimulationClock` to an engine:

- `advance(realDeltaSeconds)`: the clock returns N fixed steps; the orchestrator
  calls `engine.step(clock.fixedStepSeconds)` N times. It returns
  `{ stepsExecuted, snapshot }`, where `snapshot` is present only when at least
  `snapshotIntervalMs` (default 100 ms) of real time has passed since the last
  snapshot.
- `stepOnce()`: advances both clock and engine by one fixed step, paused or
  running, and returns the new state.
- `reset()`: resets the clock (keeping epoch and speed) and re-initializes the
  engine from the initial state; returns to t = 0, paused, no disruptions.
- `dispatchEvent(event)`: forwards to the engine; accepted events change state
  immediately.
- `getState()`: returns engine state with clock-owned fields overlaid
  (`simulationTimeSeconds`, `running`, `timeAcceleration`), so consumers see a
  consistent snapshot.

Tests (`tests/spaceSimulationEngine.test.ts`,
`tests/simulationOrchestrator.test.ts`, `tests/demonstrationConstellation.test.ts`)
cover analytic stepping, snapshot immutability, every supported/rejected event,
throttling, reset, and deterministic replay across different real-time slicing.

### 2.8 Demonstration constellation scenario — Definition

Reference: `lib/scenarios/demonstrationConstellation.ts`.

A clearly labeled demonstration scenario (not one of the Phase 5 experiments):

- 12 communication satellites named `AURORA-01` … `AURORA-12` (`demo-sat-01` …
  `demo-sat-12`).
- 3 inclined circular planes, 4 satellites per plane; RAAN = 15°, 75°, 135°.
- Altitude 1,200 km (semi-major axis 7,571,000 m), inclination 53°,
  eccentricity 0, epoch = default simulation epoch.
- Communication range 5,000 km, capacity 1,000 Mbps, power capacity 5,000 Wh;
  no ground stations.
- Default seed `20260101`. The seed controls each plane's phase offset and a
  ±3° phase jitter per satellite; RAAN spacing and orbit geometry are fixed.
  The same seed and epoch always produce identical definitions.
- Satellites within a plane share the same orbital radius, inclination, and
  RAAN, so they share one rendered orbital ring while having distinct phases.

## 3. Illustrative visual elements (not simulation)

These affect appearance only. They must never feed simulation calculations.

| Element | Location | Note |
| --- | --- | --- |
| Sun direction for scene lighting | `components/space/sceneConstants.ts` (`SCENE_SUN_DIRECTION`) | Fixed direction in scene space. It is **not** a solar ephemeris model and is not tied to the simulated UTC time. The night-lights mask uses this same fixed direction. |
| Star field | `components/space/SpaceEnvironment.tsx` | Procedural points on a spherical shell generated with a fixed-seed PRNG (mulberry32). Not catalog stars. |
| Earth textures, clouds, city lights, atmosphere shell | `components/space/Earth.tsx` | Local NASA-derived textures from the three.js examples (see `public/assets/earth/ATTRIBUTION.md`) and shader effects for visual context only. |
| Initial camera view | `sceneConstants.ts` (`SCENE_CAMERA_POSITION`) | Pulled back so the 1.188-unit demonstration orbital rings fit in view. Inertial; does not follow Earth rotation. |
| Gradient vignette on viewport | `SimulationViewport.tsx` | CSS overlay. |
| Satellite marker styling | `components/space/Satellite.tsx` | Sphere core, additive glow, selection halo, hover cursor, dimmed grey offline state. Sizes and colours are visual choices, not physical sizes. |
| Orbit-ring styling | `components/space/OrbitalPath.tsx`, `sceneConstants.ts` (`ORBIT_PLANE_COLORS`) | Line colour and opacity per plane; highlighted for the selected satellite's plane. The ring geometry itself is computed from `sampleCircularOrbitEci`. |

The Earth's **orientation** is modeled (GMST); its **lighting** and the marker /
ring styling are illustrative. Satellite positions, motion, and orbital ring
geometry are computed by the orbital model.

## 4. Planned models (not implemented yet)

Nothing in this section runs yet. Planned modules are listed so later phases can
be reviewed against explicit intent. Formulas and definitions will be finalized
and tested when each phase is implemented; this document must then be updated.

### 4.1 Elliptical orbit propagation — Planned (later)

Elliptical orbits (`0 < eccentricity < 1`) are currently rejected by
`propagateOrbit` with a `RangeError`. Future support will solve Kepler's
equation `M = E − e sin E` for eccentric anomaly E, derive true anomaly and
radius, and place position and velocity through the same perifocal-to-ECI
rotation now used for circular orbits. The same two-body assumptions apply
(point-mass Earth, no perturbations).

### 4.2 Visibility and line-of-sight — Planned (Phase 3)

- Ground station to satellite: elevation above the local horizon from the
  station's geodetic up vector, `sin(el) = (r_sat − r_gs) · up / |r_sat − r_gs|`;
  link allowed only if `el ≥ minimumElevationRad`, range ≤ station and satellite
  ranges, and the line of sight does not intersect the Earth sphere.
- Satellite to satellite: line-of-sight allowed only if the Earth does not
  obstruct the segment between them and the distance is within both satellites'
  ranges.
- Earth obstruction test: closest approach of the segment to Earth's center
  compared with R_E, with care for cases where the closest point lies outside the
  segment.

### 4.3 Network graph — Planned (Phase 3)

`G(t) = (V, E(t))` with V = operational satellites and ground stations, and
E(t) = links that satisfy the connection rules above. No edge is created from
visual proximity. Planned analyses: connected components, reachability,
shortest path (Dijkstra), capacity-aware routing/flow, and edge/node bottleneck
detection.

### 4.4 Failure engine — Planned (Phase 4)

State changes are explicit events processed by the engine. Disabling a satellite
will mark it offline, remove or deactivate its links, recompute visibility,
graph, coverage, and metrics, and record an `ActiveDisruption`. Ground-station
outages and link failures use the same event path. Cascading failures will be
dependency-based (for example, a dependent node loses service when its only
upstream path fails); they will not be arbitrary chained events.

### 4.5 Metrics and resilience — Planned (Phase 5)

Field meanings are already fixed in `SimulationMetrics` (`types/simulation.ts`):

| Field | Meaning |
| --- | --- |
| `activeSatellites` | Satellites with status operational or degraded |
| `operationalGroundStations` | Ground stations with status operational or degraded |
| `activeLinks` | Links with status active |
| `connectedComponents` | Number of connected components in the active graph |
| `networkReachability` | Fraction of nodes in the largest connected component, [0, 1] |
| `coverageFraction` | Fraction of target area covered by an active satellite, [0, 1] |
| `capacityUtilization` | Mean utilization over active links, [0, 1] |
| `disconnectedNodes` | Nodes with no active path to any other node |
| `resilienceScore` | Transparent resilience score, [0, 1] |

`SimulationState.metrics` is `null` until analytics are computed. The store
does not substitute zeros or estimates.

## 5. Constants reference

| Constant | Value | Use |
| --- | --- | --- |
| `EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2` (μ) | 3.986004418 × 10¹⁴ m³/s² | Two-body circular propagation and derived period/speed |
| `EARTH_MEAN_RADIUS_METERS` (R_E) | 6,371,000 m | Spherical Earth in geodetic transforms and scene scale |
| `GMST_DEGREES_AT_J2000` | 280.46061837° | GMST formula |
| `GMST_DEGREES_PER_DAY` | 360.98564736629° per 86,400 s day | GMST rate |
| `EARTH_ROTATION_RATE_RAD_PER_SECOND` | ≈ 7.29211586 × 10⁻⁵ rad/s | Frame rotation rate derived from the GMST rate |
| `EARTH_SIDEREAL_DAY_SECONDS` | ≈ 86,164.0905 s | Earth rotation period |
| `J2000_UNIX_SECONDS` | 946,728,000 s | J2000.0 epoch |
| `DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS` | 1,767,225,600 s | Default t = 0 (2026-01-01T00:00:00Z) |
| `DEFAULT_SIMULATION_FIXED_STEP_SECONDS` | 1 s | Clock fixed step |
| `DEFAULT_SIMULATION_SPEED_MULTIPLIER` | 60 | Initial time acceleration |
| `MAX_SIMULATION_SPEED_MULTIPLIER` | 86,400 | Clock validation bound |
| `DEFAULT_MAX_REAL_DELTA_SECONDS` | 0.25 s | Delta clamp |

The authoritative values are in `lib/simulation/shared/constants.ts`; this table
is a summary.

## 6. References

- Earth gravitational parameter: WGS-84 / IERS conventional value
  μ = 3.986004418 × 10¹⁴ m³/s².
- GMST polynomial: IAU 1982 (Meeus, *Astronomical Algorithms*) linear form.
- Earth mean radius: IUGG mean radius 6,371,008 m rounded to 6,371 km for the
  spherical teaching model.
- Earth textures: NASA public-domain imagery redistributed in the three.js
  examples; see `public/assets/earth/ATTRIBUTION.md`.
