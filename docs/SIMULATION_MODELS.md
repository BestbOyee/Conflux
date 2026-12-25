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
- Power fields use watt-hours (Wh) and watts (W): `powerCapacityWh`,
  `currentPowerWh`, `operationalPowerThresholdWh`, `powerConsumptionRateWatts`,
  `powerGenerationRateWatts`. This is a simplified energy budget, not a full
  power system. Assumptions are in section 2.15.
- Data-rate fields use megabits per second (Mbps): `communicationCapacityMbps`,
  `capacityMbps`, `demandMbps`, `demandByNodeKey` values.
- Display-only fields carry explicit suffixes, e.g. `latencyMs`, `...Deg`.
- Every physical field name in `types/` states its unit. Conversions live in
  `lib/simulation/shared/units.ts`; there is no implicit km ↔ m mixing.
- Time is Unix seconds in UTC. Simulated absolute time is
  `epochUnixSeconds + simulationTimeSeconds`. The default epoch (t = 0) is
  **2026-01-01T00:00:00Z = 1,767,225,600 s**.

### 1.2 Coordinate frames

| Frame | Definition | Units |
| --- | --- | --- |
| Geodetic (spherical) | Latitude satisfying −π/2 ≤ latitude ≤ π/2 (positive north), longitude (positive east), altitude above a sphere | rad, m |
| ECEF | Earth-centered, Earth-fixed, right-handed. +X at lat 0°, lon 0°; +Y at lat 0°, lon 90°E; +Z through north pole | m |
| ECI | Earth-centered inertial, right-handed, same axes as ECEF at GMST = 0 | m |
| Scene | Three.js right-handed Y-up rendering frame. ECI x, z, −y map to scene x, y, z, scaled by sceneEarthRadius ÷ R | scene units |

`sceneEarthRadius` defaults to 1, and `R = 6,371,000 m`. So **1 scene unit =
6,371 km**.

## 2. Implemented models (Phases 1–4)

### 2.1 Spherical Earth figure — Approximation

Reference: `lib/simulation/space/coordinateTransforms.ts`,
`geodeticToEcef` / `ecefToGeodetic`.

The Earth is modeled as a sphere of mean radius:

```text
R = 6,371,000 m
```

For geodetic latitude φ, longitude λ, and altitude h, the ECEF coordinates are:

```text
r = R + h
x = r cos φ cos λ
y = r cos φ sin λ
z = r sin φ
```

The inverse conversion is:

```text
s = x² + y² + z²
r = √s
φ = asin of z ÷ r
λ = atan2 of y and x
h = r − R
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
days since J2000.0 = Δunix ÷ 86,400, where Δunix = unixSeconds − 946,728,000
GMST degrees = 280.46061837 + 360.98564736629 × days since J2000.0
GMST radians = GMST degrees × π ÷ 180, wrapped to the range 0 to 2π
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
ECI vector = ECEF vector rotated about +Z by +GMST
ECEF vector = ECI vector rotated about +Z by −GMST

Rotation about +Z by angle θ:
x′ = x cos θ − y sin θ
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
scale = sceneEarthRadius ÷ R
scene x =  ECI x × scale
scene y =  ECI z × scale
scene z = −ECI y × scale
```

This is a right-handed rotation (determinant +1) that maps ECI +Z (north) to
scene +Y and preserves length.

The Earth render group uses an **Earth-fixed local frame**: local +X is the ECEF
+X axis (longitude 0), local +Y is the north pole, local +Z follows the ECEF
right-hand rule. Each rendered frame the group rotation is set to:

```text
rotation.y = GMST at epochUnixSeconds + clock.timeSeconds
```

This rotation is computed from the simulation clock, not animated. A test
verifies that rotating a longitude-0 surface point by `+GMST` about scene +Y
equals the transform chain `geodeticToEci` → `eciToScene`, and the same for a
point at 90°E. Satellite positions, ground-station markers, and link endpoints
all use this same transform chain so everything stays aligned.

### 2.4 Simulation clock and time integration — Modeled

Reference: `lib/simulation/core/SimulationClock.ts`,
`lib/simulation/core/SimulationConfig.ts`.

Defaults: fixed step 1 s, speed 60 simulated seconds per real second, epoch
2026-01-01T00:00:00Z, maximum real delta 0.25 s, maximum 1,000 steps per update.
Speed presets: 1×, 10×, 60×, 300×, 1800×. Accepted range: speed > 0 and
≤ 86,400; fixed step between 0.01 s and 3,600 s.

For each real-time delta Δt (seconds) while running:

```text
clamped Δt = smaller of Δt and maxRealDeltaSeconds; Δt must be ≥ 0
pending simulated time += clamped Δt × speedMultiplier
due steps = floor of pending simulated time + 10⁻⁹ s, divided by fixedStepSeconds
steps = smaller of due steps and maxStepsPerAdvance
pending simulated time −= steps × fixedStepSeconds; remainder kept
time seconds += steps × fixedStepSeconds
steps executed += steps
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
  boundaries, for example `1/60 × 60 = 0.9999999999999999`.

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
- Orbital elements: semi-major axis > R, 0 ≤ eccentricity < 1, finite
  angles and epoch.
- Ground stations: latitude from −π/2 to π/2, elevation from −1,000 m to
  10,000 m, minimum elevation from 0 to π/2, range from 1 km to 200,000 km,
  capacity greater than 0 and at most 1,000,000 Mbps, valid status, and
  string-array runtime lists.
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
Mean motion:      n = √μ ÷ √r³             rad/s
Orbital period:   T = 2π × √r³ ÷ √μ        s
Circular speed:   v = √μ ÷ √r              m/s
```

For the 1,200 km demonstration orbit r = 6,371,000 + 1,200,000 = 7,571,000 m:

```text
T ≈ 6,556.03 s, about 109.27 min
v ≈ 7,255.92 m/s
n ≈ 9.5838 × 10⁻⁴ rad/s
```

Altitude above the surface and radius from Earth's center are different
quantities:

```text
r = R + h          altitudeToOrbitalRadiusMeters
h = r − R          orbitalRadiusToAltitudeMeters
R = 6,371,000 m
```

Both helpers reject non-finite values; altitude must be positive and radius
must be greater than `R` (`RangeError`). Orbital elements always store the
radius from Earth's center (`semiMajorAxisMeters`). Altitude appears only at
input and display boundaries (scenario definitions and the orbit editor).

Orbital elements are converted to ECI using the standard perifocal rotation
`Rz(RAAN) · Rx(inclination) · Rz(argumentOfPeriapsis)`. For a circular orbit
the argument of latitude is

```text
u = argumentOfPeriapsis + meanAnomalyAtEpoch + n × Δt
Δt = t − orbit.epochUnixSeconds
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
  orbital elements, valid ground stations), computes ECI kinematics at the
  config epoch, sets every satellite `operational` with full battery, clears
  station runtime lists, and leaves links/disruptions empty and metrics `null`.
- `initialize` / `reset` validate and copy state and **recompute** kinematics,
  then rebuild the network at the state's simulation time, so stored or stale
  positions, links, station lists, or metrics can never override the models.
- `step(dt)` advances simulated time by `dt`, propagates every satellite
  analytically at `epochUnixSeconds + simulationTimeSeconds`, and rebuilds the
  network when `dt` has advanced simulated time by the configured interval
  since the last rebuild (default 1 s).
- Each method returns a new state object; previously returned snapshots are not
  mutated.
- Supported events use one typed event envelope (`id`, `type`,
  `occurredAtSimSeconds`, `source: user | scenario | automatic`, optional
  `description`, discriminated `payload`):
  - `SATELLITE_DISABLED` / `SATELLITE_ENABLED`: mark an existing satellite
    `offline` or restore it to `operational`. Restoration is rejected while a
    power-depletion disruption is active or the battery is below threshold.
    Links are rebuilt from current visibility and orbital position.
  - `ORBIT_MODIFIED`: replaces the orbit with valid circular elements and
    recomputes position and velocity at current simulated time.
  - `SATELLITE_ADDED` / `SATELLITE_MODIFIED` / `SATELLITE_REMOVED`: validated
    satellite management events using the pure helpers in
    `lib/simulation/space/satellites.ts`. Added satellites join the network
    immediately; modification preserves runtime status, battery, and kinematics
    while recomputing the network; removal clears incident links, failed-link
    marks, active disruptions, and explicit demand entries for the removed node.
    Duplicate ids and invalid definitions are rejected without state changes.
  - `GROUND_STATION_DISABLED` / `GROUND_STATION_ENABLED`: mark a station
    `offline` or restore it; links and visibility are rebuilt from current
    state.
  - `GROUND_STATION_ADDED` / `GROUND_STATION_MODIFIED` /
    `GROUND_STATION_REMOVED`: validated station management events. Removal also
    clears failed-link marks and active disruptions for links incident to the
    removed station.
  - `COMMUNICATION_FAILURE` / `COMMUNICATION_RESTORED`: require an active link
    to fail or a failed link mark to restore. A failed link id is stored in
    `failedLinkIds` and is not a graph edge. Visibility rebuilds never recreate
    it; restoration removes the mark and rebuilds from current visibility.
  - `SATELLITE_POWER_CHANGED`: sets battery energy within [0, capacity].
    Crossing below the operational threshold queues automatic `POWER_DEPLETED`;
    crossing back above with an active power-depletion disruption queues
    automatic `POWER_RESTORED`.
  - `POWER_DEPLETED` / `POWER_RESTORED`: set a satellite offline and battery to
    0 Wh, or restore battery (default full capacity) and `operational` unless
    another failure (for example a manual satellite disable) is still active.
    A `POWER_DEPLETED` event is the only automatic secondary failure event.
  - `DEMAND_CHANGED`: sets explicit node demand in Mbps in
    `demandByNodeKey`; recalculation follows the allocation model in section
    2.14. It does not fail endpoints.
- Every accepted event is validated centrally, applied, and followed by an
  immediate network rebuild, consequence evaluation, history record, and any
  queued automatic secondary events. Rejected events (malformed envelope,
  duplicate event id, unknown target, invalid payload, redundant transition,
  elliptical orbit, duplicate station id) return `{ accepted: false, reason }`
  and leave state unchanged, including snapshot object identity.
- `initialize` / `reset` capture `baselineMetrics` from the fresh network and
  reset event history, disruptions, failed-link marks, demand overrides, and
  time to the scenario's initial state.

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
`tests/simulationOrchestrator.test.ts`, `tests/networkIntegration.test.ts`,
`tests/demonstrationConstellation.test.ts`, `tests/groundStations.test.ts`,
`tests/visibility.test.ts`, `tests/communicationGraph.test.ts`,
`tests/satelliteManagement.test.ts`) cover analytic
stepping, snapshot immutability, every supported/rejected event, network
rebuild behavior, station and satellite management, capacity constraints,
throttling, reset, and deterministic replay across different real-time slicing
and event sequences.

### 2.8 Demonstration constellation scenario — Definition

Reference: `lib/scenarios/demonstrationConstellation.ts`.

A clearly labeled demonstration scenario (not one of the Phase 5 experiments):

- 12 satellites named `AURORA-01` … `AURORA-12` (`demo-sat-01` …
  `demo-sat-12`).
- 3 circular orbital planes, 4 satellites per plane. Each plane has its own
  altitude, inclination, RAAN, and satellite category:

  | Plane | Altitude | Inclination | RAAN | Category | Two-body period |
  | --- | --- | --- | --- | --- | --- |
  | 1 (`AURORA-01`–`04`) | 1,200 km | 53° | 15° | communication | 109.27 min |
  | 2 (`AURORA-05`–`08`) | 700 km | 98° | 75° | earth observation | 98.62 min |
  | 3 (`AURORA-09`–`12`) | 1,800 km | 28.5° | 135° | weather | 122.51 min |

- Eccentricity 0, epoch = default simulation epoch, `argumentOfPeriapsisRad = 0`.
  Semi-major axis is `R + altitude` from `altitudeToOrbitalRadiusMeters`.
- Communication range 5,000 km, capacity 1,000 Mbps, power capacity 5,000 Wh;
  no ground stations.
- Default seed `20260101`. The seed controls each plane's phase offset and a
  ±3° phase jitter per satellite; RAAN spacing, altitudes, inclinations, and
  categories are fixed. The same seed and epoch always produce identical
  definitions.
- Satellites within a plane share the same orbital radius, inclination, and
  RAAN, so they share one rendered orbital ring while having distinct phases.
  The three planes differ in altitude, inclination, RAAN, and category, so
  their orbital periods, ground tracks, and rendered shells are visibly
  different.

### 2.9 Orbit configuration (edit controls) — Modeled

Reference: `createConfiguredCircularOrbit` in `orbitalMechanics.ts`;
`components/infrastructure/OrbitEditor.tsx`.

When a satellite is selected, the inspector shows four editable fields: altitude
(km), inclination (deg), RAAN (deg), and mean anomaly at epoch (deg). Values are
converted at the UI boundary with `kmToMeters` and `degToRad`; the pure builder
then validates them and returns new circular orbital elements:

- **Altitude:** 160 km to 100,000 km (`MIN_SATELLITE_ALTITUDE_METERS`,
  `MAX_SATELLITE_ALTITUDE_METERS`). Below about 160 km atmospheric drag makes a
  circular orbit short-lived; 100,000 km keeps the Earth-only two-body model in
  a plausible educational range. Invalid values throw `RangeError` and are
  shown in the inspector; they are never clamped.
- **Inclination:** 0° to 180° inclusive. Outside this range throws `RangeError`.
- **RAAN and mean anomaly:** any finite angle; normalized to [0, 360°). This is
  an angle convention (same angle, different turn count), not silent clamping of
  an invalid value.
- **Kept from the reference orbit:** `epochUnixSeconds` and
  `argumentOfPeriapsisRad`. Eccentricity is fixed at 0.

An accepted edit becomes one typed `ORBIT_MODIFIED` event dispatched at the
current simulation time. The engine replaces the orbit and immediately
recomputes position and velocity at that time; the snapshot is published at
once, so the marker, its orbital ring, period, altitude, and ground position all
update. Reset restores the scenario's initial orbits. Editing does not change
the satellite's category, status, power, or communication parameters.

### 2.10 Ground stations and geodetic conversion — Approximation

Reference: `lib/simulation/space/groundStations.ts`,
`coordinateTransforms.ts`, `lib/scenarios/globalGroundNetwork.ts`.

A ground station is defined by geodetic latitude φ (positive north, −π/2 to
π/2), longitude λ (positive east, wrapped to [−π, π)), and elevation h above the
spherical Earth surface. Latitude and elevation are the authoritative location;
longitude is normalized with `wrapLongitudeRad` (same angle, different turn
count). The station model also carries a name, optional region/country metadata,
minimum elevation angle, maximum communication range, communication capacity,
operational status, and engine-derived lists of visible satellites and active
links.

ECEF position uses the same spherical model as satellites:

```text
r = R + h
x = r cos φ cos λ
y = r cos φ sin λ
z = r sin φ
```

The ECI position of a station at simulated time t is its ECEF position rotated
about +Z by GMST at t. Earth
rotation is therefore applied to every station before visibility is evaluated;
a fixed satellite moves relative to a station as the station rotates with GMST.
The local outward unit vector on the spherical Earth is radial, so it equals the
normalized station ECI position (`groundStationLocalUpEci`). No separate
coordinate convention is used for stations, links, or rendering.

Validation (`createConfiguredGroundStation`, `applyGroundStationChanges`, and
`isValidGroundStation`) enforces:

- latitude from −90° to 90°, finite longitude normalized, name non-empty;
- elevation from −1,000 m to 10,000 m — the lower bound permits below-sea-level
  sites on the spherical datum; the upper bound keeps stations near the surface;
- minimum elevation from 0° to 90°;
- communication range from 1 km to 200,000 km;
- capacity greater than 0 and at most 1,000,000 Mbps.

Invalid values throw `RangeError` and are never clamped. Id, operational status,
and runtime network fields are preserved by parameter edits.

The initial network has six simulated stations in six regions: Boulder (North
America), Atacama (South America), Svalbard (Europe), Nairobi (Africa), Tokyo
(Asia), and Alice Springs (Oceania). Each uses a 10° minimum elevation, 2,600 km
range, and 800 Mbps capacity. These are documented sample sites for simulation,
not claims about real facilities. The `Global Ground Network` scenario uses these
six stations with inter-satellite links enabled; the Demonstration Constellation
has no stations.

Limitations: the Earth is spherical (no WGS84 ellipsoid), so geodetic latitude is
geocentric and station altitude is measured above the mean sphere. Terrain,
horizon masking, atmospheric refraction, and antenna patterns are not modeled.

### 2.11 Satellite-ground visibility — Modeled

Reference: `lib/simulation/space/visibility.ts`.

For each satellite–station pair at the current simulated time:

1. Validate the station and satellite positions.
2. Require both endpoints to be operational or degraded (`offline` fails).
3. Convert the station to ECI at the simulated time; compute its radial upward
   unit vector `u` and the vector from station to satellite
   d = r<sub>satellite</sub> − r<sub>station</sub>.
4. Distance is |d|. Elevation above the local horizon is
   sin elevation = d · u ÷ |d|, clamped between −1 and 1 before `asin`.
5. Check elevation, Earth obstruction, minimum elevation, and range in the order
   below.

Status precedence and meaning:

| Status | Condition |
| --- | --- |
| `invalid-position` | Non-finite or invalid coordinates/positions |
| `ground-station-offline` | Station status is offline |
| `satellite-offline` | Satellite status is offline |
| `below-horizon` | Elevation < 0; `earthObstructed` is still reported |
| `earth-obstructed` | Segment intersects solid Earth (normally unreachable for an above-horizon station outside the sphere; defensive) |
| `below-minimum-elevation` | Elevation is below the station's minimum |
| `out-of-range` | Distance > smaller of station range and satellite range |
| `visible` | All constraints pass; a link is allowed |

A result contains `status`, `visible`, `elevationRad`, `distanceMeters`,
`earthObstructed`, and a readable `reason` when unavailable. `isGeometricallyVisible`
treats `visible` and `out-of-range` as above the minimum elevation with a clear
line of sight, which is used for station "visible satellites" lists while links
still require status `visible`.

Earth obstruction is a straight-segment versus sphere test, not a distance-only
check and not a global coordinate-plane test. For segment endpoints A and B in
ECI the closest point is `A + t(B − A)` with `t` the projection parameter clamped
to between 0 and 1. The segment is obstructed when the closest distance is
less than `R − 1 mm`; a tangent segment is treated as clear. Station elevation
is included because A is `R + h` from Earth's center. Boundaries near the horizon, minimum
elevation, and range are covered by tests.

### 2.12 Satellite-to-satellite visibility — Modeled

Reference: `evaluateSatelliteSatelliteVisibility` in `visibility.ts`.

Inter-satellite links are optional and off by default; engine/scenario options
enable them. Both satellites must be operational/degraded. The pair is visible
when the straight ECI segment between their positions does not intersect Earth
(same segment-sphere test) and their separation is at most the smaller of the two
satellites' communication ranges. A blocked path reports `earth-obstructed`; an
over-range path reports `out-of-range`; an offline satellite reports
`satellite-offline`. Elevation is `null` because no ground horizon applies. No
separate coordinate frame is introduced.

### 2.13 Dynamic communication network — Modeled

Reference: `lib/simulation/network/communicationGraph.ts`,
`networkModel.ts`, `SpaceSimulationEngine.ts`.

The network is an undirected time-varying graph G at time t with vertex set V
and time-varying edge set E:

- Every satellite and ground station in the state is a node, including offline
  nodes (offline nodes have no active edges and therefore appear as isolated
  vertices). Node keys are kind-qualified (`satellite:<id>`,
  `ground-station:<id>`).
- Active links are edges. A satellite-ground link is created only when
  `evaluateSatelliteGroundVisibility` returns `visible`; an inter-satellite link
  only when `evaluateSatelliteSatelliteVisibility` returns `visible` (and the
  feature is enabled). Visual proximity or shared scenario membership never
  creates an edge.
- Link IDs are deterministic: `link-sg-<satelliteId>-<stationId>` for
  satellite-ground, `link-is-<satelliteIdA>-<satelliteIdB>` with sorted IDs for
  inter-satellite.
- A link record has source/destination node refs, type (`satellite-ground` or
  `inter-satellite`), status (`active` or `failed`), capacity, utilization,
  offered demand, allocated demand, unserved demand, remaining capacity,
  straight-line distance, elevation (satellite-ground only), optional failure
  reason, and estimated one-way latency.
- A link exists only while its geometry and both endpoints permit it. Active
  links and failed links with valid geometry are both present in the list, but
  only `active` links are graph edges; `failed` links are excluded from active
  counts, allocations, components, and reachability.
- Links are rebuilt from scratch on every rebuild: a geometrically valid link
  reappears only if its endpoints are available and its id is not in
  `failedLinkIds`. A manually failed link mark persists until
  `COMMUNICATION_RESTORED`; visibility rebuilds never clear it. This separates
  **physical visibility** (geometry and endpoints allow a link) from
  **operational availability** (the link is active and not manually failed).

Graph utilities (`CommunicationGraph`) implement add/remove node, add/remove
edge, node/edge lookup, neighbor and degree queries, connected components
(BFS/DFS), connectivity checks, all nodes reachable from a node, reachable
stations from a satellite, satellites that can reach a station, and
latency-weighted shortest path (Dijkstra). Components include isolated nodes;
reachability includes the source node. All orderings are deterministic.

Network rebuild timing (`SpaceSimulationEngine`):

- at initialize/reset;
- during stepping whenever simulated time has advanced at least
  `networkUpdateIntervalSeconds` since the last rebuild (default 1 s — the
  default fixed step), so at the default settings the graph matches every
  engine step;
- immediately after any accepted event (satellite/orbit/station changes, link
  failures/restorations, power changes, demand changes), and after automatic
  power-depletion failures.

The interval is configurable. With a larger interval, link existence can lag
the propagated satellite positions by at most that interval; render positions
still track live positions, but the authoritative graph is the one from the last
rebuild. Propagation runs every step, visibility only on rebuilds, graph
construction only on rebuilds, and rendering runs per display frame — these
stages are separated. Determinism is preserved because rebuilds depend only on
simulation time, state, and the configured interval.

### 2.14 Capacity, demand, utilization, latency, and metrics — Approximation

Reference: `lib/simulation/network/capacity.ts`, `networkModel.ts`.

Capacity and demand model (simplified Mbps units, not measured bandwidth or
real telecommunications routing):

- Each satellite/station has `communicationCapacityMbps`.
- An active link's capacity is the smaller endpoint capacity.
- Default link offered demand is 120 Mbps for satellite-ground and 30 Mbps
  for inter-satellite. A node can instead have explicit demand in
  `demandByNodeKey` (keyed `satellite:<id>` or `ground-station:<id>`), set by
  `DEMAND_CHANGED` or scenario `initialDemandByNodeKey`.
- For an active link, offered = largest explicit demand of either endpoint that
  has one, or the default link demand when neither endpoint has explicit
  demand. Explicit 0 is respected. Explicit demand on a node with no active
  links counts as unserved demand.
- Links are allocated locally in deterministic link-id order. For each link,
  allocated = smallest of offered demand, link capacity, and remaining capacity
  of both endpoints; endpoint remaining capacities are reduced by the
  allocation. Demand is not routed across multiple links or paths; this local
  allocation is a documented limitation of Phase 4.
- unserved = larger of 0 and offered − allocated. utilization = allocated ÷
  capacity, and is 0 when capacity is zero. remaining capacity = capacity −
  allocated.
  Average link utilization is the mean over active links (0 when none).
- A link is **overloaded** when `unserved > 0` or `offered > capacity`. A node
  is **overloaded** when its explicit demand exceeds its capacity, or the total
  offered demand on its incident active links exceeds its capacity. Overload is
  reported as metrics and consequences; it does not automatically fail links or
  endpoints.

Latency is a one-way propagation estimate at the speed of light in vacuum:
`latency ms = distance ÷ c × 1,000`, with c = 299,792,458 m/s. Processing,
queuing, routing, and radio delays are not included.

Metrics computed by `computeNetwork` on every rebuild:

| Metric | Definition |
| --- | --- |
| `totalSatellites` / `totalGroundStations` | All nodes of each kind, offline included |
| `operationalSatellites` / `operationalGroundStations` | Nodes with status operational or degraded |
| `activeLinks` | Active links in the graph |
| `failedLinks` | Links with status `failed` (manually failed, geometry still valid) |
| `satelliteGroundLinks` / `interSatelliteLinks` | Active links by type |
| `connectedComponents` | Components over all satellite and station nodes (including isolated ones) |
| `isolatedNodes` | Nodes with degree 0 |
| `satellitesWithoutGroundConnection` | Satellites with no active graph path to any operational ground station |
| `groundReachableSatellites` | Operational satellites with an active path to at least one operational ground station |
| `reachableOperationalGroundStations` | Operational stations reachable from at least one operational satellite |
| `averageSatelliteGroundVisibilityFraction` | Geometrically visible operational satellite-station pairs divided by `operationalSatellites × operationalGroundStations` (0 if denominator is 0) |
| `networkDensity` | `2E / (N(N−1))` over all nodes, 0 when N < 2 |
| `averageNodeDegree` | `2E / N`, 0 when N = 0 |
| `largestComponentSize` | Node count of the largest component, 0 for an empty graph |
| `averageLinkUtilization` | Mean active-link utilization, 0 when no links |
| `availableLinkCapacityMbps` | Sum of capacity over active links |
| `totalAllocatedDemandMbps` | Sum of allocated demand over active links |
| `unservedDemandMbps` | Sum of unserved demand over active links plus unconnected explicit-demand nodes |
| `overloadedLinkCount` | Active links with unserved demand or offered demand above capacity |
| `overloadedNodeCount` | Nodes whose explicit or total incident offered demand exceeds capacity |

Station runtime lists are refreshed with each rebuild: `visibleSatelliteIds`
contains operational satellites that are geometrically visible (above minimum
elevation, clear line of sight; including beyond-range cases), and
`activeLinkIds` contains the station's active link IDs only. Satellite
connectivity summaries in the inspector are derived by the pure
`getSatelliteConnectivitySummary` helper from the same graph.

Limitations: demand is a local per-link allocation assumption, not measured
bandwidth or traffic prediction. There is no routing/flow optimization,
queuing/congestion dynamics, RF link budget, resilience score, or coverage model
yet. Inter-satellite links have no capacity-aware path selection — the graph
only reports capacity and shortest latency paths.

### 2.15 Failure states, power, disruption events, and cascading — Modeled / Approximation

Reference: `lib/simulation/failures/power.ts`, `eventValidation.ts`,
`impact.ts`, `comparison.ts`, `SpaceSimulationEngine.ts`.

#### Failure-state definitions

| Term | Meaning in CONFLUX |
| --- | --- |
| **Healthy / available** | Node status `operational` (or `degraded`), or link status `active`. Participates in graph edges. |
| **Degraded** | Existing `OperationalStatus` value that still counts as available in visibility and graph rules. The Phase 4 controls do not automatically assign degraded status; it is reserved for future use. |
| **Failed / offline (direct)** | Satellite or ground station explicitly disabled, or satellite shut down by power depletion. Status `offline`; excluded from links. Link manually interrupted (`failedLinkIds`) with status `failed`; excluded from graph edges until restored. |
| **Disconnected / unserved (indirect)** | An operational node with no active links, no ground path, or a station with no satellite access, or demand that cannot be allocated. The node is **not** marked physically failed; the condition is recorded as an event consequence. |
| **Recovering** | No separate recovery process is implemented. Restoration is immediate at current conditions; links return only where current visibility and endpoint status permit. |

#### Simplified satellite power model

- Fields: `powerCapacityWh` (maximum battery), `currentPowerWh` (stored
  energy), `powerConsumptionRateWatts`, `powerGenerationRateWatts`, and
  `operationalPowerThresholdWh`.
- Default assumptions (constants, not measured spacecraft values): capacity
  defined per scenario/satellite, consumption 240 W, generation 150 W,
  threshold 500 Wh. Demo constellation definitions use 5,000 Wh capacity.
- Each engine step of `dtSeconds` simulated time, for an available satellite:

```text
net power rate = powerGenerationRateWatts − powerConsumptionRateWatts
current power += net power rate × dtSeconds ÷ 3,600
current power = clamped between 0 and powerCapacityWh
```

- Offline satellites neither consume nor generate power in this simplified
  model and keep their stored energy. No eclipse, solar-panel sizing, battery
  chemistry, or thermal model is represented.
- Depletion is deterministic and uses simulation time only. When an available
  satellite's battery becomes strictly below `operationalPowerThresholdWh`
  (either during stepping or through `SATELLITE_POWER_CHANGED`), the engine
  queues automatic `POWER_DEPLETED`: status becomes `offline`, battery is set
  to 0 Wh, a `power-depleted` disruption is recorded, and the network is rebuilt
  with the normal consequence evaluation.
- `POWER_RESTORED` (or a manual battery change above threshold) removes the
  power-depletion disruption, sets stored energy (default full capacity), and
  returns the satellite to `operational` only if no separate manual
  satellite-disable disruption remains. `SATELLITE_ENABLED` is rejected while
  power is depleted or below threshold.

#### Disruption events and validation

- Events are strongly typed discriminated unions (`SimulationEvent`) with
  unique caller-assigned id, type, simulation timestamp, target in payload,
  source (`user` | `scenario` | `automatic`), optional description, and
  validated payload. Event definitions live in `types/simulation.ts`,
  envelope construction/guards in `core/SimulationEvent.ts`, payload validation
  in `failures/eventValidation.ts`, and state changes/processing in
  `SpaceSimulationEngine.ts`. No React, Next.js, Zustand, or Three.js imports
  are used by these modules.
- Duplicate event ids are rejected. Accepted events are recorded in
  chronological `eventHistory` with direct effects, indirect consequences,
  affected node/link keys, source, and optional `causedByEventId`.
- Automatic event ids are deterministic (`auto-<type>-<target>-<simTime>`, with
  a numeric suffix on collision).

#### Cascading rules and dependency modeling

The cascade engine is a loop around the same central processor. For each event
it: validates, applies the direct state change, rebuilds links and metrics,
compares graph snapshots before/after, records the event and explained
consequences, enqueues any legitimate automatic follow-up events, and repeats
until the queue is empty or `MAX_CASCADE_ITERATIONS` (16) is reached. The same
initial state and ordered event sequence produce the same results and no
event is applied twice.

Explicit dependency rules in Phase 4:

1. **Endpoint dependency:** disabling a satellite or station removes every active
   link incident to it (geometry is rebuilt); manually failing a link removes
   only that link from the graph.
2. **Power dependency:** an available satellite below its operational power
   threshold automatically triggers `POWER_DEPLETED`, which disables the
   satellite and removes its links. Manual battery changes below/above the
   threshold queue `POWER_DEPLETED` / `POWER_RESTORED` in the same loop.
3. **Connectivity consequences:** following a rebuild, an operational satellite
   that had a ground path and now has none is recorded as
   `satellite-lost-ground-access`; one that had links and now has none is
   `satellite-disconnected`; an operational station that loses all satellite
   access is `ground-station-unreachable` / `node-isolated`; a component-count
   increase is `component-split`; an increase in unserved demand is
   `unserved-demand`. These are derived by comparing before/after graph
   snapshots, not scripted.
4. **No overload failure rule:** demand above capacity creates unserved demand
   and overloaded-link/node metrics and consequences, but does not automatically
   fail endpoints or links.
5. **No physical failure from disconnection:** disconnected nodes stay
   operational. Only explicit or power-depletion events mark infrastructure
   `offline`.

Causal explanation: every consequence has `causeEventId`; automatic events have
`causedByEventId`. Event descriptions name the target and condition, and
consequence text states what remained operational and what was lost.

#### Restoration behavior

Restoring a satellite, station, or link removes only the matching direct
failure mark (`SATELLITE_ENABLED`, `GROUND_STATION_ENABLED`,
`COMMUNICATION_RESTORED`). The engine then rebuilds links from the **current**
simulated time and orbital positions, so a restored satellite does not regain
links that are no longer visible. A failed link's mark persists until explicit
restoration; normal visibility rebuilds cannot recreate it. Restoring link
visibility also requires both endpoints to be available.

#### Before/after analysis and hypothetical removal

- `baselineMetrics` is captured at engine initialize/reset and never changes
  during a run. `buildDisruptionComparison` compares baseline with current for
  operational satellites/stations, active links, components, isolated nodes,
  ground-reachable satellites, available link capacity, unserved demand, and
  overloaded link/node counts. Percentage change is `null` (displayed as “—”) when
  the baseline is zero; no fake baseline is created.
- Reset restores the scenario's initial state, baseline, history, disruptions,
  and t = 0. The `analyzeNodeRemovalImpact` helper is a pure hypothetical
  single-node removal calculation on a copy of the graph; it never mutates
  simulation state or records events.

Limitations: no automatic in-run recovery policy during normal simulation
(Phase 5 disruption tests restore explicitly via inverse events), no replay engine
(the history is ordered and deterministic, but replay is not yet a separate
feature), no elliptical orbits, no detailed RF or routing model, no eclipse/power
subsystem, and no overload-triggered secondary failures. Only power depletion is
an automatic secondary failure event. Phase 5 analytical/optimization models are
documented in sections 4.3–4.4.

## 3. Illustrative visual elements (not simulation)

These affect appearance only. They must never feed simulation calculations.

| Element | Location | Note |
| --- | --- | --- |
| Sun direction for scene lighting | `components/space/sceneConstants.ts` (`SCENE_SUN_DIRECTION`) | Fixed direction in scene space. It is **not** a solar ephemeris model and is not tied to the simulated UTC time. The night-lights mask uses this same fixed direction. |
| Star field | `components/space/SpaceEnvironment.tsx` | Procedural points on a spherical shell generated with a fixed-seed PRNG (mulberry32). Not catalog stars. |
| Earth textures, clouds, city lights, atmosphere shell | `components/space/Earth.tsx` | Local NASA-derived textures from the three.js examples (see `public/assets/earth/ATTRIBUTION.md`) and shader effects for visual context only. |
| Initial camera view | `sceneConstants.ts` (`SCENE_CAMERA_POSITION`) | Pulled back so the largest demonstration ring (1,800 km altitude, 1.283 scene units) fits in view. Inertial; does not follow Earth rotation. |
| Gradient vignette on viewport | `SimulationViewport.tsx` | CSS overlay. |
| Satellite marker styling | `components/space/Satellite.tsx`, `satelliteVisuals.ts` | Sphere core, additive glow, selection halo, hover cursor, dimmed grey offline state. Marker colour follows the satellite category (`SATELLITE_CATEGORY_COLORS`); the inspector panel shows a category legend. Sizes and colours are visual choices, not physical sizes. |
| Orbit-ring styling | `components/space/OrbitalPath.tsx`, `satelliteVisuals.ts` (`ORBIT_PLANE_COLORS`) | Line colour and opacity per plane; highlighted for the selected satellite's plane. The ring geometry itself is computed from `sampleCircularOrbitEci`. |
| Ground-station marker styling | `components/space/GroundStationMarker.tsx`, `networkVisuals.ts` | Pink octahedron/diamond marker, additive glow, selection halo, dimmed grey offline state, larger invisible hit target. Shape and colour distinguish stations from spherical satellites; they are not physical models. Position is computed by geodetic → ECI → scene. |
| Link styling | `components/space/CommunicationLink.tsx`, `CommunicationLinkLayer.tsx`, `networkVisuals.ts` | Thin straight tube from real endpoints: cyan for satellite-ground, amber for inter-satellite, red for failed links (not graph edges), orange highlight for the latest event's affected links when enabled. Selected-node incident links are thicker/brighter and other links dim. Tube radius/opacity are visual choices; existence, endpoints, type, capacity, and failure state come from the engine snapshot. |
| Failure/affected marker styling | `Satellite.tsx`, `GroundStationMarker.tsx`, `SimulationViewport.tsx` | Offline nodes are dimmed grey; degraded nodes use amber; latest-event affected nodes/links can show a restrained orange halo when the interface toggle is on. These are presentation only. |
| Network legend and selection highlighting | `SimulationViewport.tsx`, `InfrastructurePanel.tsx` | Colours, labels, and selection halos are presentation only. |

The Earth's **orientation** is modeled (GMST); its **lighting**, marker shapes/
colours, link styling, and legends are illustrative. Satellite/station positions,
motion, orbital ring geometry, visibility, link existence, capacity, and metrics
are computed by the simulation models.

## 4. Planned models and implemented Phase 5 models

Sections 4.1–4.2 are planned and not implemented yet. Sections 4.3–4.4
document the Phase 5 analytical and optimization models that are implemented
and tested. Planned modules are listed so later phases can be reviewed against
explicit intent.

### 4.1 Elliptical orbit propagation — Planned (later)

Elliptical orbits (`0 < eccentricity < 1`) are currently rejected by
`propagateOrbit` with a `RangeError`. Future support will solve Kepler's
equation `M = E − e sin E` for eccentric anomaly E, derive true anomaly and
radius, and place position and velocity through the same perifocal-to-ECI
rotation now used for circular orbits. The same two-body assumptions apply
(point-mass Earth, no perturbations).

### 4.2 Deferred failure-model work — Planned (later)

Phase 4 implements link failures/restoration, the simplified power model,
demand changes, cascading consequences, event history, before/after analysis,
and three disruption experiments. Deferred items:

- Event replay as a separate feature (deterministic history is recorded, but
  reconstructing state from an ordered event log is not yet implemented).
- Overload-triggered secondary failures and congestion dynamics (overload is
  reported, not auto-failed; Phase 5 disruption tests simulate overload as a
  typed demand event, not a new physical failure rule).
- Automatic in-run recovery strategies (Phase 5 disruption tests perform
  explicit restoration via inverse events; there is still no automatic policy
  running during normal simulation).
- Separate recovery-process states; restoration is immediate at current
  visibility.

### 4.3 Coverage, resilience, and analytics — Implemented (Phase 5)

Phase 5 adds a pure analytical/optimization layer in
`lib/simulation/analysis/**`, `lib/simulation/optimization/**`, and
`lib/simulation/space/visibility.ts` (`evaluateGeodeticPointVisibility`). No
UI, React, Zustand, or Three.js imports exist in these modules.

**Resilience dimensions (kept separate):**

- **Availability A:** operational satellite fraction, operational ground-station
  fraction, and operational total-infrastructure fraction. Denominators are
  the corresponding total counts; an empty set returns `null` (not 0).
- **Connectivity C:** connected components, largest component size, isolated
  nodes, fraction of operational satellites connected to at least one station,
  fraction of operational satellites ground-reachable from an operational
  station, and largest-component fraction `largest / operational satellites`.
  A satellite is physically operational separately from being ground-reachable.
  Missing denominators return `null`.
- **Capacity B:** total theoretical capacity (sum of all node capacities),
  available capacity (operational node capacities), used capacity (allocated
  demand), remaining capacity defined as the larger of 0 and available − used,
  overloaded links,
  unserved demand, and served-demand fraction
  `allocated / (allocated + unserved)` (`null` when offered demand is zero).
  Capacity is counted once per node rather than once per incident link; this
  avoids double-counting a shared constrained endpoint. Allocation still uses
  the Phase 3/4 local link model, not network-wide routing.
- **Geographic coverage G:** three definitions are reported separately:
  *geometric visibility* (a sample point sees any satellite),
  *operational coverage* (sees at least one operational satellite; default
  definition used in score G), and *ground-network access* (sees at least one
  operational satellite with a path to an operational ground station).

**Geographic coverage method:** a deterministic latitude/longitude sample grid
is generated at the configured spacing (default 15°, about 1,665 km at the
equator; global default 266 points, poles counted once). Supported areas are
Global, predefined regional bounds (`north-america`, `south-america`, `europe`,
`africa`, `asia`, `oceania`, `polar`), or a custom latitude/longitude box.
Each sample point is evaluated against current satellite positions with the
existing spherical-Earth line-of-sight and range rules and an explicit minimum
elevation angle (default 10°, configurable). Coverage fraction =
covered sample points / total selected points. This is spatial sampling, not a
continuous footprint guarantee; coarse grids can miss small gaps and a custom
area uses the same grid spacing.

**Composite resilience score:** `R = 100 × Σ wᵢxᵢ`, where xᵢ are availability,
connectivity, coverage, and demand served. Components are normalized from 0 to 1. Default weights are 0.25 each, a neutral
teaching default so no dimension is privileged. Weights must be finite,
non-negative, and sum to 1 (tolerance 1e-6); the UI scales the other weights
proportionally when one slider moves. Each component's contribution
weight × value × 100 for valid weights is displayed. If any component is
missing (`null`) or weights are invalid, the score is `null`/“Not measurable”
with an explanation; missing metrics are never silently replaced with zero.
This is a CONFLUX-defined analytical metric, not a universal scientific
standard.

**Baseline-relative performance:** reported separately from R as
P = Q<sub>after</sub> ÷ Q<sub>baseline</sub>, where Q is allocated served
demand throughput in Mbps. When baseline Q ≤ 1e-6, the ratio is `null` with a reason rather than
infinity or a fabricated baseline. P and R are never combined.

**Bottleneck analysis:** for every operational node, a hypothetical removal
runs on an isolated copy of the graph/network (no event is recorded and the
active simulation is not mutated). The rank uses the transparent formula
`criticality = 0.40 × groundAccessLoss + 0.25 × largestComponentLoss +
0.20 × servedDemandLoss + 0.15 × articulationIndicator`. Loss fractions are
clamped 0–1 relative to pre-removal values. Articulation points use Tarjan's
DFS algorithm on the current active graph; being an articulation point is a
structural property, not a failure state. Capacity bottlenecks list overloaded
links, links at or above 75% utilization, stations at or above 75% utilization,
and satellites carrying unserved demand or high incident utilization. Full
node-removal metrics and components are exposed in the UI.

**Timeout and capacity:** these are single-snapshot calculations on the current
simulation state. Capacity totals use node capacities; local allocation and
no-routing limitations from Phase 4 still apply.

### 4.4 Resilience optimization, disruption testing, comparison, and time series — Implemented (Phase 5)

**Immutable configurations and cost model:** `InfrastructureConfiguration`
contains satellite definitions, ground-station definitions, network flags,
demand overrides, failed link ids, epoch, and budget. Configurations are cloned
before mutation. Simulated costs use relative units, not commercial prices:
satellite deployment 100, ground station 60, capacity upgrade 10 per 100 Mbps
above the reference capacity (1,000 Mbps satellite / 800 Mbps station).
Default total budget is 100,000 with max 60 satellites / 30 stations; scenarios
or Experiment D can override these. Structural validation rejects negative or
non-finite budgets/costs, budget overrun, count overruns, duplicate/invalid
definitions, invalid demand overrides, and invalid epoch/network interval.

**Optimizer:** deterministic greedy local search, no random seed required.
It evaluates the baseline, generates candidate actions from the candidate set,
and repeatedly selects the best feasible improving single action until no
improvement, no feasible neighbor, or an iteration/evaluation limit is reached.
Supported actions: add candidate satellites (altitude, inclination, RAAN, phase,
capacity), add candidate ground stations, adjust existing satellite orbits,
increase node capacity, and change node demand. Six objectives are supported:
maximize geographic coverage, maximize ground-connected satellite fraction,
maximize network connectivity (largest-component fraction), maximize demand
served, maximize resilience against selected disruptions (worst/average
post-disruption score), and minimize infrastructure cost while satisfying
performance targets. Constraints include budget, max satellite/ground-station
counts, minimum geographic coverage, minimum network connectivity, minimum
demand served, and required performance after selected disruptions. Coverage,
connectivity, and demand constraints are checked at the minimum sampled value
over the observation window; the disruption constraint uses the worst selected
disruption test. Missing metrics fail a constraint. Each candidate is evaluated
by a fresh isolated `SpaceSimulationEngine` at the configured common sample
times; disruption tests use the existing typed Phase 4 events and restoration
events. If no feasible configuration is found, the result reports
`no-feasible-solution` with reasons and no recommendation. Results are always
labeled best-found, not a proof of global optimality. The algorithm does not
relax constraints. Search runs in a browser Web Worker with an evaluation
limit, iteration limit, and 15 s UI timeout; the greedy heuristic can miss a
combination that requires a non-improving first step.

**Disruption-based resilience testing:** default tests disable one satellite,
disable multiple satellites, disable one ground station, disable one
communication link, introduce a capacity overload, or combine satellite,
station, and overload events. Each test runs on an isolated engine from the
same configuration/time, captures before, immediately after, and restored
assessments, and uses typed events; restoration dispatches inverse events.
Results report remaining availability, connectivity, coverage, capacity, and
served demand; unsupported tests are marked explicitly.

**Scenario comparison:** two configurations are evaluated at the same absolute
epoch and identical simulation sample times (common timestamp plus an
observation window); the same weights, coverage options, and disruption tests
are applied to both. Source epochs that differ are normalized to a common epoch
and labeled. Comparison rows include infrastructure counts, simulated cost,
geographic coverage, ground-connected satellite percentage, active links,
connected components, capacity, demand served/unserved, resilience score, and
average post-disruption score. Configuration differences list added, removed,
and changed satellites/stations, demand overrides, capacity changes, and cost
delta. A missing metric on either side makes the row value `null`/“Not
measurable” and the delta `null`; no invented values are shown.

**Multi-time evaluation:** a configuration is sampled at a configurable
simulation-time interval across an observation window (inclusive endpoints).
Reported values include average and minimum coverage, average and minimum
ground-connected fraction, average and minimum network connectivity, average
and minimum resilience score, full-connectivity fraction (share of sampled
time with every operational satellite ground-reachable), outage intervals,
total outage duration, and maximum uninterrupted outage duration. Durations
use piecewise-constant sample holding between sample points and are deterministic
for fixed inputs; they are not continuous guarantees and depend on sampling
resolution. A fully isolated or partially connected state can make the
composite score not measurable when a component is undefined; averages ignore
`null` values and state how many samples were valid.

**Experiment D — Design a Resilient Constellation:** registered as
`experiment-resilient-constellation` with an 8-satellite / 4-station baseline,
1,400 simulated budget, coverage/connectivity/disruption targets, candidate
satellites and stations, orbit adjustments, and one disable-satellite test.
Users build a design interactively (evaluated by the real engine on isolated
copies), compare it with the optimizer best-found proposal under identical
conditions, and see constraint checks and trade-offs. No answer is scripted.

**Known Phase 5 limitations:** flat spherical Earth; no routing/queuing;
coverage is sampled on a configurable grid and can miss narrow gaps; time-series
outages are sampled/piecewise-constant; single-node removal does not explore
multi-node simultaneous removal beyond predefined disruption tests; greedy
optimization is heuristic, not globally optimal; costs are simulated relative
units; candidate sets are bounded; worker execution stops at the 15 s UI cap;
restoration is immediate at current geometry/status; and composite weights are
priority choices, not a universal standard.

### 4.5 Phase 7 — Advanced scenarios and complex disruptions (implemented, with limitations)

Simplified engineering approximations built on the existing power, network, and
event models. They are not physical propagation or risk-prediction models. See
`docs/SCENARIOS.md` for the registered scenario reference.

#### Additive disruption models — Approximation

- **Space weather (`SpaceWeatherEffect`):** applies configurable multipliers to
  selected satellites (or all if `affectedSatelliteIds === null`): power
  generation ×`powerGenerationMultiplier`, consumption ×`powerConsumptionMultiplier`,
  communication capacity ×`communicationCapacityMultiplier`, and optional
  `degradeAvailability`. Affected available satellites get status `degraded`
  while the effect is active; offline satellites are unchanged. The engine's
  power step uses effective generation/consumption rates from the existing
  battery model; available satellites deplete below the operational threshold
  if the reserve cannot support the event. When aggregated, the most severe
  multipliers apply (minimum generation/capacity, maximum consumption).
  Affected links are flagged `degraded` when effective link capacity is below
  nominal capacity. **Not modeled:** solar flux, geomagnetic indices, particle
  propagation, radiation damage, or orbit errors.
- **Communication interference (`CommunicationInterferenceEffect`):** matches
  links by explicit link ids, ground-station ids, or station `region` (or all
  links). Matching links get capacity ×`capacityMultiplier`; if `unavailable`,
  matching links become temporarily unavailable (`failed` with
  `failureKind: "temporary"`), distinct from permanent failures. Interference
  changes actual link capacity and graph edges through the existing
  `computeNetwork` path. **Not modeled:** RFI/electromagnetic propagation,
  spectrum sharing, antenna patterns, or jammer geometry.
- **Demand surge (`DemandSurgeEffect`):** matches links by explicit node keys,
  station regions, or all nodes. Matching links have offered demand multiplied
  by `demandMultiplier` and increased by `addedDemandMbps` inside the existing
  local capacity/allocation model. Multiple active surges multiply and add
  additively in deterministic effect-id order. Existing capacity, utilization,
  unserved-demand, and overload metrics report the results; overload does not
  auto-fail endpoints. **Not modeled:** routing, queues, admission control, or
  flow rebalancing beyond existing demand allocation.
- **Effect lifecycle:** effects live in
  `SimulationState.environmentalEffects` with `startedAtSimSeconds` and
  `endsAtSimSeconds`. `step()` processes scheduled events, due effect expiries,
  and completion on simulated time. Expiry emits deterministic `*_ENDED`
  events; degraded satellites return to operational, temporary outages restore
  through the existing restoration path, and expired effects stop affecting
  network/power calculations. Power already spent is not refunded.

#### Orbital congestion indicators — Approximation (not collision risk)

- Satellites with circular orbits are assigned to altitude shells by
  altitude = `semiMajorAxisMeters − EARTH_MEAN_RADIUS_METERS`, using
  minAltitudeMeters ≤ altitude < maxAltitudeMeters.
- Shell volume = 4π × outer radius³ ÷ 3 − 4π × inner radius³ ÷ 3, with outer and
  inner radii equal to R + altitude in kilometers.
- Density = satellite count ÷ shell volume × 10⁹, in satellites per billion km³.
  Shared-plane occupancy counts satellites with the same circular plane key
  (radius, inclination, RAAN) within the shell; the busiest plane is reported.
- Status: **high** if density ≥ high threshold or busiest plane ≥ plane-high
  threshold; **moderate** if density ≥ warning or busiest plane ≥ plane-warning;
  otherwise **low**. Regions with density or plane above warning are listed as
  congested. User threshold overrides in `interfaceStore` affect indicators and
  the 3D layer; scenario objective evaluation uses the scenario's defined
  thresholds.
- Every assessment returns `collisionRiskModeled: false` and an explicit
  limitation string. **Not modeled:** collision probability, conjunction
  screening, object-size/velocity distributions, covariance, or debris evolution.
  A dense-region indicator must never be read as a collision prediction.

#### Scenario scheduling, observation, and evaluation — Modeled

- `scenarioRun` stores duration, schedule entries (unique ids, `atSimSeconds` or
  `afterEventId`/`delaySeconds`, optional `dependsOnEventIds`), fired/skipped
  ids, deterministic disruption/user-intervention event ids, observed extremes,
  and first baseline recovery time.
- Scheduled events fire only when simulated time reaches their due time and all
  dependencies have fired. Ties sort by resolved due time then entry id. If a
  dependency finishes later than an entry's nominal time, the event is recorded
  at the later time for chronological history. A failed or skipped dependency
  causes its dependents to be skipped deterministically. A rejected scheduled
  event is skipped (no partial state).
- Scenario ids: `scenario-<scenarioId>-<scheduleId>`;
  `auto-<kind>-ended-<effectId>`; `auto-scenario-completed-<scenarioId>`.
  Completion occurs at the scenario duration once every schedule entry has been
  processed. Completion adds an event, pauses the clock, and freezes the engine
  at the completion boundary (interventions still apply at that simulated time).
- Observation tracks extremes from actual engine metrics/state after each step
  (highest unserved demand, lowest operational satellites/ground-connected
  satellites/active links/ground stations, highest overloaded links, components,
  etc.). Recovery time is the first observed time when no active environmental
  effects remain, operational satellites and ground stations are at least their
  baseline counts, and unserved demand is no greater than baseline.
- Objectives compare existing metrics or congestion indicators against
  explicit thresholds and operators. Results report initial/final conditions,
  major disruptions, lowest observed performance, unserved demand, disconnected
  components, recovery, bottlenecks, objective status and plain-language
  criteria, plus user interventions separately. No arbitrary success score is
  computed.
- Initial battery overrides for scenarios are validated against satellite
  capacity and operational bounds before runtime creation. Scenario runs always
  build fresh definitions and never mutate saved configurations or registry
  baselines.
- Phase comparison uses observed phases and explicitly marks them as not
  equivalent; configuration comparison reuses Phase 5
  `compareConfigurations` under shared epoch/evaluation times.

**Known Phase 7 limitations:** simplified space-weather/interference/demand
models; no collision probability; no routing/queueing; no separate multi-stage
repair process; recovery is immediate effect expiry/restoration at current
geometry/status; simulation timeline scrubbing replays the current scenario
and recorded store events deterministically to a fixed step (no branching
history or persisted checkpoints); congestion density uses simplified
spherical shells and shared-plane keys only.

### 4.6 Phase 8 — Infrastructure intelligence, dependency analysis, stress testing, and recommendations (implemented, with limitations)

All Phase 8 analysis is pure TypeScript in `lib/simulation/intelligence/` and
`types/intelligence.ts`; it has no React, Three.js, or store imports. It reuses
the existing active-link graph (`createCommunicationGraph`), network
recalculation (`computeNetwork`), resilience assessment
(`calculateResilienceAssessmentAt`), coverage sampling, and Phase 5 budget
model. It does not run a second simulation engine.

**Important distinction:** these are deterministic findings about the
simplified CONFLUX model at the current simulated instant. They are not
real-world engineering predictions, failure probabilities, or safety
certifications.

#### 4.6.1 Dependency analysis

`analyzeDependencies` builds typed relationships from active links and from
sampled geographic visibility. It distinguishes:

- **Direct communication** (`direct-communication`): an active communication
  link in the current graph. It does not by itself imply an operational ground
  dependency.
- **Operational ground access** (`operational-ground-access`): a satellite's
  modeled route to a reachable operational ground station through active links
  (shortest path by latency). The route records its link ids, latency, whether
  it is the only route, and the alternative-route count. A ground-station
  profile records the operational satellites that can reach it.
- **Alternative routes** (`alternative-route`): emitted only when a satellite
  can reach more than one operational station. Each route's shared bottleneck
  links are recorded.
- **Resource / shared bottleneck** (`resource-shared-bottleneck`): an active
  link at utilization ≥ 0.75, with unserved demand > 0, or with zero capacity,
  plus `sharedBottleneckGroups` listing every node whose direct links or
  operational routes use that link.
- **Geographic service dependencies** (`geographicDependencies`): the coverage
  sampler's regional grid (default 30° dependency step) records covering
  satellites, serving stations, ground-access fraction, and whether at least
  two serving stations make the region redundant. This is a sampled
  approximation, not continuous coverage.

Node profiles also report direct links/neighbors, nodes that would lose all
modeled ground access if the node were removed, articulation/bridge status,
shared bottleneck links, regions served, and service-point counts. Dependencies
are derived only from actual links and visibility; unknown infrastructure is
not invented. Limitations: active graph and geometry are evaluated at one
instant; routing is shortest-path, not load-aware; no RF, antenna-pattern,
spectrum, or contractual dependencies are modeled.

#### 4.6.2 Criticality and graph algorithms

Shared graph algorithms extended in `communicationGraph.ts`:

- degree centrality (active neighbor count), normalized by `N − 1`;
- betweenness centrality by Brandes' algorithm (unweighted, undirected, over
  connected node pairs), normalized by `(N−1)(N−2)/2` for `N > 2`;
- articulation points and bridge links via Tarjan low-link DFS;
- connected components, isolated nodes, diameter/average path length (hop
  counts, only when connected; per component otherwise), density
  `2E/(N(N−1))`, average degree, and redundancy distribution.

Node removal consequences are computed by removing one node from an isolated
draft, recomputing network and resilience-free graph metrics, and comparing
with the baseline: ground-reachable satellite loss fraction, largest-component
loss fraction, allocated-demand loss fraction, and newly isolated nodes/ground
access loss.

Documented composite formulas (`criticality.ts`):

```text
nodeCriticality = 0.35 × removalConsequence
                + 0.15 × normalizedBetweenness
                + 0.15 × normalizedDependents
                + 0.10 × normalizedDegree
                + 0.10 × normalizedServiceImportance
                + 0.15 × lackOfAlternatives

removalConsequence = 0.40 × groundAccessLoss
                   + 0.25 × largestComponentLoss
                   + 0.20 × demandThroughputLoss
                   + 0.15 × articulationIndicator

linkCriticality = 0.40 × groundAccessLoss
                + 0.25 × largestComponentLoss
                + 0.20 × demandThroughputLoss
                + 0.15 × bridgeIndicator
```

All components are clamped between 0 and 1. `lackOfAlternatives` is 1 for an
operational satellite with exactly one reachable operational station, or an
operational station with at least one sole-route dependent; otherwise 0.
Service importance is service sample points divided by the maximum across
present nodes. Individual measures, components, formulas, normalization, and
limitations are exposed in the assessment/UI. Scores are transparent model
rankings; weights are not empirically calibrated.

#### 4.6.3 Vulnerability assessment

`assessVulnerabilities` emits a finding only when a documented rule is crossed.
Each finding includes id, name, category, severity, severity rationale,
affected node/link/region keys, measured metrics, simulation evidence, why it
exists, potential consequences, and mitigation strategies. Categories:
single point of failure (node/articulation or bridge link), insufficient
ground-station redundancy, limited alternative routes, station dependence,
weakly connected regions, isolated infrastructure, weak geographic coverage,
capacity bottlenecks, and insufficient satellite power reserves.

Severity rules (`vulnerabilityAssessment.ts`):

- **Impact-fraction findings** (SPOF, bridge links, station dependence,
  limited routes, redundancy, isolation, weak connectivity): critical ≥ 50%,
  high 25–49%, medium 10–24%, low < 10% or zero immediate modeled loss.
- **Geographic coverage deficits**: based on sampled ground-network access
  fraction for regions below 50%: critical ≤ 5%, high < 25%, medium < 50%.
  Regions with ≥ 50% access are not flagged.
- **Capacity**: critical when utilization ≥ 100% with unserved demand or
  utilization ≥ 125%; high when unserved demand exists or utilization ≥ 90%;
  medium 75–89%; edge-case zero/very low capacity is low.
- **Power reserve**: critical at/below operational threshold; high within 125%
  of threshold or below 10% of capacity; medium below 20% of capacity. This
  uses current battery energy in the simplified energy model.

These thresholds are CONFLUX documentation rules, not industry standards or
failure probabilities. Severity therefore describes immediate modeled impact,
not likelihood. Duplicate symptoms can produce separate findings (for example a
bridge link and its dependent satellite).

#### 4.6.4 Isolated stress testing and failure propagation

`runStressTest`/`runStressTestBatch` clone the input into a fresh draft, apply
one hypothetical change, recompute visibility/links/capacity with
`computeNetwork`, recalculate coverage/resilience with
`calculateResilienceAssessmentAt`, and compare with the same baseline computed
in an isolated copy. The active simulation, saved configurations, and input
arrays are never mutated. Supported specs: remove satellite, remove ground
station, fail link, multiple simultaneous node/link failures (including custom
selections), regional loss (removes all ground stations assigned to a region;
station region names are normalized so `"Asia"` and `"asia"` match), percentage
loss of operational nodes, capacity reduction (all/ground stations/satellites),
and demand increase. Percentage loss selects `ceil(operationalNodes * pct/100)`
nodes by sorted qualified key deterministically.

Batch guards: default max 60 tests (hard cap 500), pairwise default limit 40
(up to 1000); `createPairwiseFailureSpecs` reports the full possible operational
node-pair count and the tested subset. Results include requested/tested/
not-applicable/skipped counts, completion status, cancellation state, limit,
and limitation text. `onProgress` and `shouldCancel` are synchronous hooks; the
UI yields between small chunks to keep 3D rendering responsive. `complete` is
true only when every requested case ran without cancellation or truncation.
Not-applicable targets return an explicit reason and null after/deltas.

**Failure propagation** (`failurePropagation.ts`) emits only stages supported
by actual before/after calculations or event records:

1. `direct-failure` — requested removal/failure/capacity/demand change, with
   directly affected active links.
2. `network-disconnection` — surviving operational nodes lose their last
   ground path or become isolated, or operational components increase. Nodes
   that became unavailable are excluded here.
3. `capacity-shift` — surviving active links show increased utilization or new
   overload/pressure after traffic shifts.
4. `coverage-loss` — measured global ground-network-access or operational
   coverage declines.
5. `secondary-failure` — a non-target operational node actually becomes
   unavailable in the after state. Isolated snapshot tests do not simulate
   time-dependent power depletion, repair, or cascades, so this stage is never
   fabricated from disconnection or unserved demand; time-dependent cascades
   remain in the engine's event history.

Limitations: evaluated at one simulated instant; 30° default coverage grid;
no time evolution, queues, load-aware rerouting, repair, or stochastic
probability. Removing a component from the draft is not the same as a
scheduled scenario event over time.

#### 4.6.5 Topology analysis

`analyzeTopology` reports nodes (operational/offline, status, degree, component
index, critical/vulnerable/SPOF flags, region, ground reachability), links
(active/degraded/failed, critical, capacity, utilization, unserved demand),
components with per-component size/operational counts/internal edge
count/diameter/average path length, largest component, fragmentation fraction
(outside largest component), network diameter/average path (whole network only
when connected), density, average degree, isolated and failed node keys,
articulation points, bridges, and degree redundancy distribution.
`computeTopologyLayout` places components on a grid with satellites on an outer
ring and stations on an inner ring in sorted-key order. Positions are
deterministic diagram coordinates, not geographic/orbital positions.

#### 4.6.6 Explainable recommendations

`generateRecommendations` builds deterministic candidates from current findings
and, where a concrete action exists, tests it in an isolated copy using
`evaluateRecommendationAction`. Tested actions: add ground station (coverage
gap or under a dependent satellite's footprint), add backup satellite in a
critical satellite's orbit, increase node capacity, reduce node demand. Each
recommendation includes problem, evidence, proposed intervention, expected
improvement, tradeoffs, estimated cost, category, action, status, and test
result. Status is `tested-improvement`, `tested-no-improvement`, or `untested`.
A tested result compares baseline/after resilience score, served/unserved
demand, ground-reachable satellites, active links, coverage, and components;
improvement requires a measured positive change in a metric and no worse
headline harm (see `buildTestResult`). Costs use Phase 5 relative budget units
(`modeled: true`), not real prices. Untested suggestions (orbital redesign,
power hardware) have `action: null`, `testResult: null`, modeled cost false, and
explicitly claim no improvement. No generative AI is used.

Limitations: recommendations are snapshot-specific and may improve one metric
while trading off another; only a small deterministic action set is modeled;
coverage uses the configured sampling grid; no real cost, launch, schedule, or
multi-step build sequence is modeled.

#### 4.6.7 Caching and UI performance

`computeIntelligenceReport` combines modules and shares dependency/criticality/
vulnerability objects. `getCachedIntelligenceReport` caches up to four reports
keyed by a rounded state fingerprint (simulation time, epoch, satellite
positions/status/power/capacity/orbit fields, stations, failed links, demand,
effects, link status/capacity/unserved, and analysis options). The
`useIntelligenceReport` hook subscribes to the simulation store and trailing
throttles updates by 750 ms (and injects the active scenario's
inter-satellite-link setting); it disables work when passed `null`. The 3D
overlay computes a recommendation-free report only when an intelligence layer
is enabled. Cache/throttling affect responsiveness only, not the deterministic
result for a given input/options.

### 4.7 Phase 9 — Engineering Design Laboratory, evaluation, optimization, and challenges (implemented, with limitations)

#### 4.7.1 Design configuration architecture

A design (`EngineeringDesign` in `types/design.ts`) is a serializable working
draft built from the existing `SatelliteDefinition` and `GroundStation` types —
the lab does not create a separate satellite/station model. It stores identity,
source scenario, optional challenge id, epoch, infrastructure, inter-satellite
link flag, network update interval, demand overrides, failed link ids, budget,
constraints, objectives/weights/target regions/coverage definition, selected
disruptions, and evaluation settings (`evaluationTimesSeconds` default `[0,
1800]`, 30° coverage sampling step, 10° minimum elevation, shared resilience
weights). Validation uses the same satellite/ground-station constructors and
validators as the simulation, plus circular-orbit checks: eccentricity must be
0 (elliptical propagation is not implemented), altitude must be 160–100,000 km,
and inclination 0–180°. Design edits reject invalid values with `RangeError`
and never silently clamp or adjust the user's configuration. `designFingerprint`
is a deterministic content hash excluding runtime timestamps, used for dirty
tracking, report validity, and optimizer staleness checks. Baseline scenarios
and blank designs are built fresh; no shared arrays are mutated.

#### 4.7.2 Cost assumptions

Costs use the existing shared budget model in simplified **illustrative relative
units**, not real deployment prices: `totalCost = satelliteCount ×
satelliteCost + groundStationCount × groundStationCost + capacityAboveReference
× upgradeCostPer100Mbps`. Defaults: satellite cost 100, ground station cost 60,
capacity upgrade 10 per 100 Mbps above each node type's reference capacity
(1,000 Mbps satellite, 800 Mbps station), budget 3,000, max 24 satellites and 12
stations (designs may edit these). The cost model note is shown in the UI and
stored in reports. Budget and count violations are reported; the app never
modifies infrastructure automatically to satisfy them.

#### 4.7.3 Objective functions

All objective values are computed from measured performance:

- **Coverage:** mean over evaluation times and target regions of the selected
  coverage-definition fraction (0–1; default operational coverage over the
  sampled 30° grid at 10° minimum elevation).
- **Connectivity:** 0.5 × groundConnectedSatelliteFraction + 0.5 ×
  largestComponentFraction, averaged over evaluation times.
- **Resilience:** mean post-disruption composite resilience score ÷ 100 over
  selected disruptions and evaluation samples; baseline average resilience ÷
  100 when no disruption is selected.
- **Capacity:** mean servedDemandFraction = allocated demand ÷ offered demand.
- **Cost efficiency:** 1 − total simulated cost ÷ total budget, floored at 0.
- **Balanced:** Σ wᵢ × objectiveValueᵢ over coverage, connectivity, resilience,
  capacity, and cost efficiency, where user importance values are non-negative
  and normalized to sum to 1. All five raw
  objective values, normalized weights, formula text, and measured tradeoff
  notes are reported separately so conflicts are not hidden in one score; no
  configuration is claimed universally optimal.

#### 4.7.4 Isolated evaluation process

`evaluateDesign` validates structure/budget/counts/objective weights first. An
invalid design returns a report marked invalid with constraint violations and
no simulation results. For valid designs it: (1) builds inventory and cost;
(2) converts the design to an immutable configuration and runs
`evaluateConfigurationAtTimes` at the selected times with the design's coverage
settings and resilience weights; (3) computes sampled coverage/capacity/
connectivity/resilience summaries, including target-region operational and
ground-network coverage; (4) runs every selected disruption in fresh isolated
copies through the existing disruption models (single/multiple satellite
failure, ground-station outage, interference, demand surge, simplified space
weather, compound failure) and records before/after/restored metrics, deltas,
recovery note, and supported propagation where available; (5) reuses
`computeIntelligenceReport` for vulnerabilities, dependency/critical findings,
and suggested improvements; (6) checks performance constraints (coverage,
connectivity, resilience, post-disruption resilience, capacity); (7) assembles a
structured report with conditions, inventory, cost, constraint checks,
objective assessment, reasons, tradeoffs, suggestions, and limitations.
Evaluation is deterministic for equivalent inputs, does not mutate the input
design or the active simulation, and reports progress stages. Workers run it
off the UI thread with cancel; the main-thread fallback uses the same pure
function.

#### 4.7.5 Optimization method and limits

The design optimizer is deterministic **constraint-aware greedy hill-climbing
with local search** over a finite candidate action set rebuilt each iteration
from the current configuration. Actions reuse the Phase 5 candidate generator
and action applicator and include adding satellites (including deterministic
phase-shifted copies), adding ground stations at candidate sites, orbit
rotations/inclination changes, capacity upgrades, and infrastructure removals.
Each candidate is evaluated with the real isolated evaluation and disruption
models; candidates violating structural/budget/count/performance constraints
are rejected (an infeasible baseline may still accept an objective improvement
with the same violation count; cost-efficiency on a feasible baseline searches
removals). Objective ordering changes which candidates count as improvements.
Defaults are 80 evaluations and 4 iterations, with hard caps 500/20. The result
reports actions, measured improvements, tradeoffs, limit reason, and the
explicit **best-found-not-global-proof** note. It never overwrites the draft;
Accept applies the best design only if the draft fingerprint still matches the
optimizer baseline (otherwise the proposal is stale and rejected).

#### 4.7.6 Persistence and comparison

Saved designs and saved reports share the versioned browser envelope
`conflux.designs.v1 = { version: 1, designs, reports }` via the existing
`StorageAdapter` (`designStorage`), separate from scenario storage and the
active simulation. Corrupt/foreign/partial data is treated as empty; write
failures return false without throwing; deleting a design cascades its reports.
Evaluation never auto-saves. Reports are tied to a design fingerprint and
stale reports are flagged after design edits. Comparison builds metric rows
(cost, counts, coverage, connectivity, capacity, resilience, redundancy,
disruption performance), reports deltas, advantages, tradeoffs, and disruption
before/after rows; it warns when evaluation conditions differ.

#### 4.7.7 Engineering challenges

Four challenges reuse the Global Ground Network baseline with fixed initial
budgets/constraints/objectives/disruptions; criteria are checked against fixed
challenge definitions (not editable design fields):

- **A — Global Communication Network:** budget 2,200, max 14 satellites/8
  stations; average coverage ≥ 48%, connectivity ≥ 20%, capacity ≥ 12,000 Mbps.
- **B — Resilient Constellation:** budget 2,000, max 14/8; coverage ≥ 42%,
  connectivity ≥ 20%, baseline resilience ≥ 65, post-disruption average ≥ 62,
  worst disruption ≥ 50, capacity ≥ 8,000 Mbps.
- **C — Connect Remote Communities:** budget 2,200, max 14/8; target regions
  Africa/South America/Oceania with floors 50%/55%/70%, average 62%,
  ground-network coverage ≥ 25%, connectivity ≥ 20%, resilience ≥ 60, capacity
  ≥ 8,000 Mbps. Coverage uses the operational/grid definition, 30° sampling,
  unweighted grid points, and the existing region boxes; it is not a
  population, terrain, or regulatory model.
- **D — Maximum Performance, Minimum Cost:** budget 1,700, max 12/6; cost ≤
  1,320, coverage ≥ 40%, connectivity ≥ 15%, resilience ≥ 55, post-disruption
  ≥ 50, capacity ≥ 6,000 Mbps.

Each definition includes objective, initial conditions, constraints, criteria,
hints, completion conditions, and post-challenge explanation. Baselines are
calibrated to be incomplete; each is solvable by the heuristic optimizer.
Design challenges are simplified engineering exercises, not validated mission
specifications.

#### 4.7.8 Known design-lab limitations

Circular orbits only (eccentricity 0; argument of periapsis inert); two-body
propagation without perturbations; coarse unweighted coverage grid; simplified
capacity/demand allocation without queues or routing; illustrative relative
costs; deterministic disruption targeting rather than probabilistic risk;
spatial/single-snapshot approximations inherited from the existing models;
optimizer is finite heuristic search and not globally optimal; saved designs/
reports use browser storage only and optimizer proposals/workspace drafts are
not persisted; the 3D design preview uses its own preview time and does not
advance the active simulation.

### 4.8 Phase 11 — Operations Control, scheduling, allocation, missions, and challenges (implemented, with simplifications)

Operations Control runs on simulated time through the existing engine and
clock. It adds no physics and does not modify orbital propagation, visibility,
graph construction, failure rules or existing metrics.

#### 4.8.1 Operational scheduler

- An operations run has a duration in simulated seconds, illustrative budget
  units, telemetry sample interval and allocation policy. The default is 24
  simulated hours, 2,000 budget units, 300 s telemetry, two concurrent
  maintenance slots and the `priority` policy.
- Scheduled events live in `operations.schedule` at absolute simulated seconds.
  The scheduler selects `scheduled` events with
  `scheduledAtSimSeconds <= currentSimulatedTime`, sorts by
  `(scheduledAtSimSeconds, id)` and executes each once. Events scheduled at the
  current time execute during dispatch. Status transitions are
  `scheduled → completed | failed | cancelled`; only `scheduled` events are
  eligible.
- Start events for maintenance and repositioning emit deterministic generated
  completion events (`${id}-completion`) in the same scheduler order. Completion
  payloads are accepted only when marked as scheduler-generated from the
  matching source.
- Structural validation happens when scheduling; live preconditions (target
  status, capacity bounds, budget, concurrency, maintenance slot state) are
  revalidated at execution. A failed live check records a reason and does not
  mutate the target.
- At run duration the engine cancels unexecuted events, cancels unfinished
  maintenance without counting it complete, marks the run completed and the
  orchestrator pauses the shared clock. Pausing stops time and therefore stops
  execution; acceleration changes only how fast simulated time advances;
  reset restores initial state, schedule and telemetry.

#### 4.8.2 Demand and priority allocation

- Demand classes in strict order:
  `emergency > critical-infrastructure > navigation-timing > scientific > general`.
  Demand profiles are stored per node and class in Mbps; missing classes are
  zero.
- For each active link, offered demand for a class is the maximum profile value
  of its two endpoints for that class. This avoids double-counting a node's
  demand across every incident link. Inactive links offer zero. Demand on a
  node with no active link is unserved.
- Link capacity is the existing endpoint capacity limit. Node endpoint capacity
  is shared among its active links; allocations are produced in deterministic
  link-id order when a node has multiple links.
- `priority`: allocate each class globally in priority order; capacity left
  after higher classes is available to lower classes. `proportional`: split a
  link's available capacity in proportion to offered demand per class.
  `throughput`: fill links in deterministic link-id order, serving higher
  classes before lower classes within each link; earlier links may consume
  shared endpoint capacity before later links' high-priority demand.
- Link results report offered, allocated and unserved Mbps per class and total,
  utilization, overloaded status and unserved amounts. Network metrics aggregate
  allocated demand, unserved demand, offered demand and overloaded link count.
  No queues, packet latency, routing or preemption are modeled; this is a
  deterministic capacity split, not a traffic simulator.
- When a sandbox scenario without explicit initial demand or operations demand
  profiles starts operations, the store seeds 300 Mbps general demand on each
  ground station. Explicit scenario/challenge profiles are preserved.

#### 4.8.3 Resource budget and maintenance

- Budget units are illustrative relative units, not currency. Cost rules:
  maintenance 20 units per started hour with a minimum of 1 unit; infrastructure
  upgrade 0.5 units per Mbps added with a minimum of 1 unit; repositioning 60
  units plus the fixed simplified battery cost. Budget is checked before
  execution and insufficient budget fails the event rather than clamping.
- Maintenance takes an asset offline for its scheduled duration, removes its
  links through the normal network pass and occupies one of two concurrent
  maintenance slots. Completion restores the asset only if the window was
  started and not cancelled; unfinished windows at run end do not count.
- The maintenance preview reports dependencies, cost, feasibility, affected
  links/satellites and alternatives. Immediate windows are tested in an isolated
  engine copy; future windows are not tested because they depend on future
  orbital state.
- Six resource summary categories are reported with units: power (Wh/fraction),
  capacity (Mbps), satellites (count), station availability (count/fraction),
  budget (illustrative units) and maintenance capacity (slots).

#### 4.8.4 Operational telemetry and analytics

- Telemetry samples are recorded at the configured simulated interval (default
  300 s) and at run start/completion where applicable. Samples include simulated
  time, operational counts, active links, allocated/unserved/offered demand,
  availability, utilization, power reserve, budget spent and event counts.
- Analytics series derive only from recorded samples plus the live state; no
  value is synthetic. With fewer than two samples, charts show the live snapshot
  and say so.
- Overview metrics are operational satellites, active ground stations, active
  links, network availability, communication demand served and power reserve.

#### 4.8.5 Missions

- Five templates: Global Communications Support, Emergency Response Network,
  Scientific Observation Campaign, Critical Infrastructure Continuity and
  Resource-Constrained Operations. Mission conditions are typed metric
  comparisons with operators `>=`, `<=`, `>` and `<`.
- Mission metrics: coverage fraction (target region or global, at evaluation),
  demand served fraction over the window (allocated / (allocated + unserved)),
  mission uptime fraction (share of samples with allocated demand ≥ required
  communication capacity), network availability, infrastructure availability,
  minimum satellite power fraction, average unserved demand, resource usage
  units, failed scheduled events, and final operational satellite/station
  counts.
- Evaluation window is `[startAtSimSeconds, startAtSimSeconds + durationSimSeconds]`
  clipped to operational completion. Recorded telemetry samples inside the
  window are used; the live state is used only when the evaluation time is
  inside the window or as a fallback when no samples exist, and the evaluation
  records which was used. Before the window starts the mission is `scheduled`
  with no completion fraction. During the window it is `active`. At window end
  it is `completed` only when all success conditions are met and no failure
  condition triggered; otherwise `failed` with unmet/triggered condition ids.
  Later state changes do not rewrite a finished window result.
- Evaluation is deterministic and read-only; there is no manual completion
  flag.

#### 4.8.6 Warnings, recommendations and intervention testing

- Warnings are deterministic rules over current state and telemetry. Rule
  categories cover low power reserve, disconnected/unserved demand, capacity
  bottlenecks, maintenance redundancy/budget and mission performance. Each
  warning reports severity, title, cause, consequences, affected node keys,
  supporting data and linked recommendations/interventions.
- Recommendations are deterministic mappings from warnings to typed
  interventions and include rationale, evidence and intervention summary.
- Testing an intervention (`evaluateIntervention`) clones the current state,
  applies the intervention through an isolated engine copy and reports
  before/after measured metrics, assumptions and support status. Results are
  labeled measured (current state), tested (isolated run) or predicted (not
  simulated). Testing never mutates active state; applying is a separate
  explicit action that dispatches real typed events and can fail live
  validation.

#### 4.8.7 Repositioning, power, weather and upgrades (simplifications)

- **Repositioning** is not a maneuver model: duration and fixed battery/budget
  cost are applied at start, the satellite is offline during the window and the
  target circular orbit is installed at completion. There is no delta-v,
  transfer trajectory or intermediate state.
- **Infrastructure upgrade** raises node capacity by a validated delta subject
  to the existing capacity bounds; cost is illustrative units.
- **Power depletion** sets battery energy to zero/low through the existing
  failure path. **Space weather** applies the existing deterministic power and
  capacity stress effect for a duration. Offline satellites in mission
  scenarios neither drain nor generate power; no eclipse or recharge model is
  added.

#### 4.8.8 Guided challenges

Four registered scenarios define the challenge baselines and fixed criteria:
`ops-72h-communications`, `ops-emergency-activation`,
`ops-maintenance-without-blackout`, `ops-resource-allocation-crisis`. Criteria
are evaluated only from real operational telemetry/final state and include
thresholds on demand served, emergency/critical served fractions, mission
uptime, network/regional coverage, minimum power, operational satellite count,
completed required maintenance, failed event count and budget spend. A challenge
is complete only when the operational run has finished and every criterion is
met; definitions also include objective, initial conditions, constraints, hints,
completion description and debrief. The challenge scenarios are calibrated so
default unoperated runs do not automatically satisfy all criteria.

#### 4.8.9 Known operations limitations

Simplified repositioning; timed offline maintenance without condition/spares;
no demand queues, packets, latency guarantees or routing; no eclipse/recharge;
illustrative budget units not currency; deterministic rule-based warnings and
recommendations rather than probabilistic risk; telemetry sampled at a fixed
interval so between-sample transients may be missed; operational state is
runtime/scenario state rather than a separate saved timeline; challenge
criteria are fixed definitions and not editable; and all results are
educational model outputs, not certified mission operations.

### 4.9 Phase 12 — Real-World Space data, SGP4, tracking, comparison, and Digital Twin (implemented, with limitations)

#### 4.9.1 Data ingestion, validation, and provenance — Modeled

Public GP/OMM records (CelesTrak per-object JSON, optional Space-Track GP JSON,
the bundled 20-object snapshot, and local TLE text) are parsed by source
adapters/parsers into `GpElements` with the original record preserved verbatim.
TLE lines are validated as fixed-column records (line numbers, catalog IDs,
checksum at column 69, field ranges). OMM fields use the public GP JSON keys.
Validation rejects missing/non-finite/out-of-range identifiers, epochs, mean
motion, eccentricity (≥0, <1), inclination (0–180°), and non-SGP4 ephemeris
types. Duplicate NORAD IDs keep the record with the newest epoch and count the
rest as duplicates. Missing names fall back to `NORAD <id>` with a warning;
missing designators remain null.

Derived orbital properties use Kepler's third law with
μ = 3.986004418 × 10¹⁴ m³/s² and spherical Earth radius 6,371,000 m:

- semi-major axis a = cube root of μ ÷ n², with n = meanMotionRevPerDay × 2π ÷ 86,400
- apogee/perigee altitude = a × 1 + e − R and a × 1 − e − R
- orbital period = 2π ÷ n
- orbit class from apogee/perigee/eccentricity/period (LEO ≤2,000 km apogee,
  HEO when apogee−perigee >5,000 km or e >0.25, GEO for 20–28 h period and
  perigee ≥25,000 km, MEO otherwise when perigee ≥2,000 km, else UNKNOWN).

All derived values are labeled **CALCULATED**; sourced fields are labeled
**REAL DATA**; category assignment is an **ASSUMED** curated grouping.
Provenance stores source name/URL, retrieval time, source epoch, original
record, parsing/validation status/messages, transformations, freshness, and
delivery mode. Live network data, browser/server cache, bundled snapshot, and
local import are never conflated.

Freshness thresholds (`FRESHNESS_THRESHOLDS`): current ≤2 h; aging >2–72 h;
stale >72 h; unavailable if epoch missing. Dataset/catalog freshness uses the
oldest element epoch in the loaded catalog (conservative), while each record
shows its own age. Propagation accuracy warns after 7
days from epoch and is refused after 30 days. Cache TTL is 2 h on the server
(per-source memory) and in the browser (`conflux.real-world.catalog.v1`).
Fallback order prefers the labeled bundled snapshot only when no browser cache
exists; a failed live refresh with cached data shows cached data with a
degraded warning. The bundled snapshot retrieval time is fixed and not live.

#### 4.9.2 SGP4 propagation and frames — Modeled (third-party SGP4)

`SGP4Propagator` uses maintained `satellite.js@6.0.2` (`json2satrec` /
`twoline2satrec`, `sgp4`) behind a small interface. It returns TEME position
(km) and velocity (km/s) at requested Unix seconds within ±30 days of epoch,
cached by element identity (512 entries). It rejects invalid elements,
non-SGP4 ephemeris types, non-finite times, satrec initialization failures, and
expired elements with `SGP4PropagationError`. Real satellite positions are
**CALCULATED**, not measurements.

Official Vallado verification vectors are checked in
`tests/realWorldPropagation.test.ts` (TLE 00005 at 0/360/720 min; TLE 04632 at
0/−5,184 min) with position/velocity tolerance 1e-4 km / 1e-4 km/s.

Frames:

- TEME → CONFLUX ECI: km × 1,000, treated as the existing ECI frame. TEME is
  not rotated to J2000/GCRF (documented limitation).
- ECI/TEME → ECEF: existing GMST rotation (`gmstRadFromUnixSeconds`, IAU 1982
  linear form) at the requested time; rotation preserves radius.
- ECEF → geodetic: existing spherical-Earth conversion (mean radius 6,371 km).
- Scene: existing mapping of ECI x, y, z to scene x, z, −y scaled by R shared with the
  simulation rendering frame; Earth rotation uses the selected real-world time.

#### 4.9.3 Observer geometry and pass prediction — Modeled / Approximation

Observer ENU look angles: ECEF topocentric vector is projected onto local east,
north, and up for the observer's geodetic latitude/longitude:

- elevation = `atan2(up, horizontal)`, azimuth = `atan2(east, north)`
  normalized to [0, 360°), range = vector magnitude.
- visibility = elevation ≥ observer minimum elevation (default 10°).

`PassPredictor` samples SGP4 states over the interval (default 24 h, 5 passes,
30 s step), detects crossings of the elevation threshold, refines rise/set by
bisection to 0.25 s, refines peak elevation by golden-section search, and
returns durations, max elevation, and azimuths. A pass already in progress at
the start, or not setting before the end, is skipped with a note. Outputs are
labeled CALCULATED and approximate; they are geometric visibility only, not
communication-link guarantees. Observer presets are ASSUMED reference cities.

#### 4.9.4 Real-world comparison — CALCULATED geometric snapshot

`RealWorldComparison` reuses `calculateGeographicCoverage` (30° geographic grid,
≥10° elevation) at one snapshot time. Real-side positions come from SGP4;
saved-design and custom sides use existing circular simulation orbits. It
compares satellite count, altitude/inclination/period summaries, orbital plane
count, orbit-class counts, altitude density, and global geometric coverage
fraction (left minus right deltas). Coverage is a single-instant geometric
fraction, not capacity or 24 h availability. Real orbital data does not reveal
communication capacity, power, operational availability, priorities, or actual
network connectivity; those are not fabricated. Hypothetical capabilities exist
only in Digital Twin Mode and are labeled ASSUMED.

#### 4.9.5 Digital Twin Mode — SIMULATED with ASSUMED parameters

The twin is isolated from catalog records, source data, saved designs,
scenarios, and the default simulation. Each selected real record is converted
to an equivalent circular orbit for the existing engine:

- semi-major axis, inclination, and RAAN preserved from derived real elements;
- eccentricity set to 0;
- initial argument of latitude u = ω + M at the source epoch, advanced by
  circular mean motion n = √μ ÷ √a³ to the twin epoch and stored as mean
  anomaly in the circular orbit.

This preserves approximate orbital size/orientation/phase geometry but not
eccentricity or SGP4 perturbations; it is labeled as an approximation, not SGP4
inside the simulation engine. Hypothetical assumptions (defaults) are:
satellite capacity 500 Mbps/link, range 3,000 km; battery 400 Wh, draw 120 W,
generation 180 W, operational threshold 60 Wh; station capacity 800 Mbps,
range 3,000 km, minimum elevation 10°; inter-satellite links enabled; initial
satellite status operational. Ground stations are hypothetical ASSUMED points.
The existing `SpaceSimulationEngine`, `SimulationClock`, network/power/failure
models, and orchestrator run in a private manager with disable/restore/reset
actions. Events/metrics are **SIMULATED**; no result is a measurement of real
satellite networks. Tests confirm catalog/source/saved-design/default-simulation
state remains unchanged.

### 4.10 Phase 13 — Space sustainability, conjunction screening, maneuvers, debris, and long-term model (implemented, with limitations)

#### 4.10.1 Orbital objects and classification — Sourced / ASSUMED / SIMULATED

`lib/sustainability/catalog/**` maps real Phase 12 records read-only to
`OrbitalObject`; origin distinguishes `real-catalog` from `hypothetical`.
Real categories are `active-satellite`, `inactive-satellite`, `rocket-body`,
`cataloged-debris`, and `other-object`; hypotheticals use
`hypothetical-satellite` and `hypothetical-fragment`. Category/status come only
from named source metadata (CelesTrak group classification, bundled snapshot
curation, or a user TLE-import classification assumption) and are never
inferred from orbital elements. Optional physical properties keep `null` when
unknown; no mass, size, area, or radar cross-section is invented. CelesTrak
group queries are whitelisted to `active`, `debris`, `rocket-bodies`,
`cosmos-2251-debris`, `iridium-33-debris`, and `fengyun-1c-debris`; the server
caps group results at 300 records and marks them sampled. Source epochs,
retrieval time, freshness, propagation/validation status, and provenance stay
attached; cached/bundled records are never labeled live.

#### 4.10.2 Regions and density — CALCULATED exploration indicators

Exploration altitude regions (`OrbitalRegions.ts`): LEO = apogee altitude
≤2,000 km; GEO belt = mean altitude 35,586–35,986 km (35,786 ± 200 km); MEO =
remaining objects with apogee below 35,586 km; high/HEO = eccentricity ≥0.25,
apogee−perigee >5,000 km, or mean altitude above the GEO belt; unclassified when
geometry is unavailable. These are altitude bands, not uniform physical regimes
or risk classes. Density = object count ÷ modeled spherical shell volume, where shell volume =
4π × outer radius³ ÷ 3 − 4π × inner radius³ ÷ 3, reported per million km³ for shells
0–500, 500–1,000, 1,000–1,500, 1,500–2,000, 2,000–5,000, 5,000–10,000,
10,000–20,000, 20,000–35,786, 35,786–35,986, and 35,986–1,000,000 km (mean
altitude = semi-major axis − 6,371 km; beyond last shell assigned to last).
Inclination cells are 15° wide. Counts/density use the complete filtered object
set, not sampled 3D markers; eccentric objects count by mean-altitude shell.
Density is not spatial flux or collision probability.

#### 4.10.3 Propagation and frames — Modeled

Real catalog objects reuse Phase 12 `SGP4Propagator` (`satellite.js`) with TEME→
CONFLUX ECI conversion and the same 7/30-day age warnings/limits.
Hypothetical objects, fragments, and post-maneuver states use elliptic
two-body Kepler propagation in `lib/simulation/space/twoBodyKepler.ts`:
state↔Keplerian conversion, eccentric-anomaly Newton solve (50 iterations,
1e-14 tolerance), μ = 3.986004418×10¹⁴ m³/s², mean Earth radius 6,371 km,
no J2/drag/SRP/third-body/relativity. Both classes are propagated at identical
UTC Unix times in the shared ECI frame; TEME is treated as ECI without
J2000/GCRF rotation. Propagation failure is reported and excludes the object
from screening with warnings.

#### 4.10.4 Geometric conjunction screening and closest approach — CALCULATED

Pipeline (`lib/sustainability/conjunction/**`): validate request (≥2 distinct
objects, interval ≤7 days, threshold 0–50,000 km, step 1–3,600 s, pairs/samples
bounded); sort objects by id; propagate at start to obtain osculating radial
intervals. The broad phase keeps pairs whose combined range lies between
perigee − 100 km and apogee + 100 km and whose intervals overlap within the
threshold plus the 100 km guard; deterministic
canonical pairs are capped (default 500, max 2,000, truncation reported). For
each pair, evaluate both propagators at `start + i·step` (and end); form
Euclidean separation; find local minima in valid sample runs (including run
endpoints); refine each with bounded golden-section search (64 iterations,
1e-3 s) over adjacent samples; reject candidates above threshold; deduplicate
deterministically and sort by separation/time/id. Records include event id,
object details/epochs/freshness/validity, closest-approach time, minimum
separation, relative speed, both ECI states and relative vectors, interval,
threshold, step, and limitations. `operationalAssessment: false`,
`uncertaintyAvailable: false`, `collisionProbability: null`, and
`calculationLabel: "geometric-conjunction-screening"` are mandatory: public GP
data has no covariance, so this is not operational conjunction assessment.
Async screening batches pairs, yields, reports progress, and supports
cancellation; sync/async results are identical for identical inputs.
`computeSeparationSeries` samples propagated separation over a window around
the event (half-span `clamp(interval/8, 300 s, 1,800 s)`, 5–501 points) and
always includes closest approach; the chart uses calculated values only.

#### 4.10.5 Avoidance maneuvers — SIMULATED / ASSUMED

Simplified isolated maneuvers: impulsive RTN Δv (along-track, radial,
cross-track, combined) applied to the propagated state at the maneuver time in
local radial/along-track/normal unit-vector directions, or instantaneous
osculating element adjustment (semi-major axis/eccentricity/inclination).
Post-burn state is converted to an elliptic two-body orbit and propagated with
the Kepler model. Validation: target in conjunction, maneuver time inside the
screening interval and at/before original closest approach, Δv magnitude
>0 and ≤1,000 m/s for RTN, nonzero element change for element adjustment, zero
orthogonal components for single-axis types, wet mass 1–1,000,000 kg, Isp
1–1,000 s, optional budget ≥0. Unsupported/invalid/sub-surface results are
rejected safely. Evaluation compares original screening approach, same-interval
baseline, and modified approach over the post-burn interval; original records
remain unchanged. Propellant mass uses the rocket equation with ASSUMED wet
mass/Isp; operational Δv budget remaining is an explicit constraint. Mission
impact reports osculating changes and a single-snapshot geometric global
coverage fraction before/after using the existing 30° grid, ≥10° elevation
model (not availability or capacity). SGP4-vs-two-body differences contribute
to miss-distance changes.

#### 4.10.6 Fragmentation, debris propagation, and bounded cascade — SIMULATED

`generateFragmentData` uses `createSeededRandom` (mulberry32, `seed >>> 0`). All
fragments start at the parent propagated position at the event time with
impulsive RTN velocity perturbations: along-track uniform `[−spread,+spread]`;
radial/cross-track uniform between −0.4 × spread and +0.4 × spread for breakup
and collision events, or between −0.1 × spread and +0.1 × spread for deliberate
release; spread 0–5,000 m/s, count
1–1,000. Non-elliptic or perigee <100 km fragments are discarded and counted.
Size classes use an illustrative deterministic distribution (15% large, 35%
medium, 50% small); mass is null unless an explicit scenario mass is supplied.
Fragments use two-body Kepler propagation (`two-body-kepler-state`), unique
`frag-<event>-<index>` ids, deterministic event ids, `SIMULATED` provenance,
and isolated hypothetical objects. `DebrisImpact` computes population/density
changes, total/possible pair workload, and new geometric close approaches
against base targets in a bounded window (default 6 h, 50 km, 60 s, ≤300
fragment-target pairs). Optional cascade screens only fragment-versus-base
encounters; secondary events occur only when modeled separation ≤ ASSUMED
collision radius (default 50 m), bounded by max generations 1–3, max 5,000
fragments, interval ≤7 days, and fragments per collision 1–200. No collision
probability or fabricated chains.

#### 4.10.7 Long-term sustainability and Clean Up Earth's Orbit — SIMULATED scenario accounting

`runSustainabilityScenario` is an annual mean-field count model. Year 0 is the
initial population; each year applies deployment by regional altitude
distribution, retirement fraction (compliant fraction queued for disposal after
whole-year delay; non-compliant becomes inactive/derelict), due disposals,
natural decay `1/lifetimeYears` per region (capped at 1) for
inactive/rocket-body/debris/other objects, scenario debris generation,
then optional removal (rate × success fraction after lead time, target region,
capped by available objects, resource cost per removal). Counts are
weighted/floating expected values. Validated inputs include duration (whole
years), deployment, distribution summing to 1, retirement/compliance between 0 and 1,
disposal delay, debris rates, lifetimes >0, removal assumptions; invalid inputs
throw. Policies A–D are fixed illustrative presets (unrestricted growth;
responsible deployment; active debris mitigation with LEO removal; high-density
environment). Metric definitions and `null` semantics are explicit; modeled
close approaches and collisions are `null` unless actual screening/cascade
results are supplied; no composite sustainability score exists. Excluded
processes include spatial propagation of population objects, density/count-
derived collisions, J2/drag/solar/third-body details, interaction breakup
chains, economics, reliability, coverage, and mission performance. Clean Up
Earth's Orbit compares an intervention against a no-intervention baseline using
fixed criteria: final debris reduction ≥10%, final active retention ≥45%,
cumulative removal resource ≤60,000, and total possible object pairs reduced
≥10%. Active removal uses the simplified expected-value model above with lead
time and cost; no immediate disappearance. Outcomes expose tradeoffs.

#### 4.10.8 Guided experiments — Action-based

Experiments A–D track actual workspace actions: (A) inspect objects/categories/
regions, filter, view density; (B) run screening, inspect conjunction, series,
conjunction explanation; (C) evaluate maneuver, evaluate one increasing miss
distance, save proposal, maneuver explanation; (D) edit an assumption, run
scenario, compare policies, evaluate cleanup challenge. No arbitrary scores.

### 4.11 Phase 14 — Autonomous agents, decision policies, communication, and coordination (implemented educational models)

Full reference: [`docs/AUTONOMOUS_SYSTEMS.md`](AUTONOMOUS_SYSTEMS.md).

#### 4.11.1 Agent model and lifecycle — Deterministic rules

Six agent types are implemented: satellite operations, ground-station
operations, network coordination, mission management, sustainability
monitoring, and infrastructure recovery. Each has fixed capabilities; candidate
actions are validated against capabilities before scoring. Lifecycle states are
idle, observing, evaluating, executing, coordinating, waiting,
awaiting-approval, blocked, degraded, failed, and recovering. Every transition
is validated deterministically; invalid transitions are rejected.

Observations come from the actual `SimulationState`: satellite status and power,
ground-station status and connected-satellite count, active links, capacity and
unserved demand, network metrics, operations-active state, failed links, recent
events, and optional sustainability density/screening indicators. No telemetry
is invented. Agents run on a simulated-time interval, default 5 s, with a 20 s
action cooldown and 2 s message hop delay; cycles are not driven by render
frames.

#### 4.11.2 Decision policies and utility calculation — Transparent arithmetic

Candidate actions are generated from observed conditions and validated against
capability, resource budget, recovery/demand constraints, target existence,
and operations availability. Policies:

- Rule-based: deterministic rule-order preference.
- Priority-based: action message priority and configured action ranking.
- Utility-based: maximize normalized weighted utility.
- Cooperative: utility plus bounded cooperative bonus and shared-need boost
  from delivered coordination messages.

The utility formula is:

**U = w₁P + w₂R + w₃C − w₄K**

where P is mission performance, R is resilience contribution, C is communication
service, K is resource cost, and w₁ through w₄ are configurable nonnegative
weights. P, R, C, and K are normalized from 0 to 1; cost is subtracted. Default
balanced weights are 0.35, 0.30, 0.25, and 0.10. Selection uses:

**selection score = U + cooperative bonus − risk penalty**

with risk penalty = 1 − risk tolerance × risk weight and risk weights 0 for
low, 0.02 for moderate, 0.08 for high, and 0.2 for restricted. The utility value
and selection score are reported separately; decision explanations show the
actual weight × component arithmetic. Scores are heuristic teaching estimates,
not learned predictions or universal operationally validated values.

#### 4.11.3 Communication routing — Deterministic modeled constraints

Typed messages carry unique id, sender, recipients, type, simulation timestamp,
priority, payload, required capacity, delivery status, delivery time, failure
reason, and route ids. Supported types include STATUS_UPDATE, RESOURCE_REQUEST,
RESOURCE_ALLOCATION, FAILURE_ALERT, MAINTENANCE_REQUEST, MISSION_ASSIGNMENT,
ROUTE_REQUEST, ROUTE_UPDATE, RECOVERY_REQUEST, TASK_COMPLETED, and
COORDINATION_PROPOSAL.

Routing uses deterministic breadth-first search over active modeled links.
Satellite and ground-station agents anchor to their assigned node; global agents
anchor to a virtual control node linked only to operational ground stations.
Each path reserves required capacity on every link, adds link propagation
latency plus hop delay, ignores duplicate message ids, and fails messages when
no active path or sufficient capacity exists. At delivery time the route is
revalidated against current links/endpoint status; lost routes fail the message
and release capacity reservations. This is message-level capacity reservation,
not RF propagation, queuing, or packet retransmission.

#### 4.11.4 Tasks, coordination, and conflict resolution — Deterministic rules

Tasks have ids, names, descriptions, assigned agents, required capabilities,
priority, start/deadline times, dependencies, resource requirements, completion
conditions, status, and results. States are pending, available, assigned,
in-progress, blocked, completed, failed, and cancelled with validated
transitions. Dependencies must exist and be acyclic; blocked tasks report
blockers. Assignment requires a capable, reachable, unpaused, nonfailed agent
with no current task, chosen deterministically by workload, type affinity, and
id. Completion conditions evaluate actual state, not elapsed animation.

Per cycle, proposed operational actions are sorted by action priority
descending, risk severity descending, agent id, target key, and decision id.
Non-low-risk actions reserve an exclusive target key for the cycle; conflicting
later actions are deferred with a reason and retried in a later cycle. Low-risk
reports do not reserve exclusive targets.

#### 4.11.5 Autonomy levels, authorization, and adaptation — Bounded educational models

- Level 1 Monitoring Only: low-risk reporting only; operational actions cannot
  execute.
- Level 2 Recommendation: low-risk automatic; moderate/high/restricted require
  explicit human approval.
- Level 3 Supervised Autonomy: low/moderate automatic; high and restricted
  require approval unless high-risk approval is explicitly changed; restricted
  always requires approval.
- Level 4 Constrained Autonomy: low/moderate/high automatic within constraints
  unless configured otherwise; restricted always requires approval and
  unsupported restricted actions never execute.

Centralized authorization, approval resolution, pause/resume, autonomy disable,
override, and approval-rule changes are recorded with simulation time and notes.
Restricted orbit maneuvers and critical configuration changes are never
autonomously executed.

Optional policy adaptation is deterministic and reversible: recorded outcomes
move weights and risk tolerance by bounded steps, all changes are logged, reset
restores baseline weights, and capabilities, allowed actions, autonomy level,
approval rules, and safety constraints never change. This is **not machine
learning** and trains no neural network.

#### 4.11.6 Comparison and evaluation — Isolated deterministic scenarios

Policy and autonomy-strategy comparisons build fresh isolated engines per
configuration with identical scenario, initial state, demand baseline, event
sequence, duration, and decision interval. Pending approvals remain pending
because no human is present. Design autonomy comparison builds an isolated
scenario from an engineering draft and compares monitoring-only vs configured
autonomy without changing the draft. Digital Twin experiments use the isolated
twin state/clock and never modify sourced catalog records.

Metrics derive from actual runtime records: mission completion rate, completed
and failed tasks, response/recovery times, executed/rejected actions, resource
consumption, coordination overhead, delivered messages, communication failures,
unauthorized action attempts, human interventions, decisions, and duration.
Experiments A–D and the eight-step tutorial use actual activity/state; no
arbitrary completion score is invented. Known limits: agents are educational
simulations, not real spacecraft autonomy; no covariance-based collision
assessment or operational conjunction authority; no full network flow/RF model;
comparisons use a short deterministic event sequence and are not exhaustive
optimizations; live network retrieval and browser visual review were not
verified in this environment.

## 5. Constants reference

| Constant | Value | Use |
| --- | --- | --- |
| `EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2` (μ) | 3.986004418 × 10¹⁴ m³/s² | Two-body circular propagation and derived period/speed |
| `EARTH_MEAN_RADIUS_METERS` | 6,371,000 m | Spherical Earth in geodetic transforms and scene scale |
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
| `MIN_SATELLITE_ALTITUDE_METERS` | 160,000 m | Lower bound for edited circular orbits |
| `MAX_SATELLITE_ALTITUDE_METERS` | 100,000,000 m | Upper bound for edited circular orbits |
| `MIN_GROUND_STATION_ALTITUDE_METERS` | −1,000 m | Lower elevation bound |
| `MAX_GROUND_STATION_ALTITUDE_METERS` | 10,000 m | Upper elevation bound |
| `MIN_GROUND_STATION_RANGE_METERS` | 1,000 m | Minimum station range |
| `MAX_GROUND_STATION_RANGE_METERS` | 200,000,000 m | Maximum station range (200,000 km) |
| `MAX_GROUND_STATION_CAPACITY_MBPS` | 1,000,000 Mbps | Maximum node capacity |
| `DEFAULT_NETWORK_UPDATE_INTERVAL_SECONDS` | 1 s | Default scheduled network rebuild interval |
| `SPEED_OF_LIGHT_METERS_PER_SECOND` | 299,792,458 m/s | Propagation latency estimate |
| `SATELLITE_GROUND_LINK_DEMAND_MBPS` | 120 Mbps | Simplified offered demand per sat-ground link |
| `INTER_SATELLITE_LINK_DEMAND_MBPS` | 30 Mbps | Simplified offered demand per inter-satellite link |
| `DEFAULT_SATELLITE_POWER_CONSUMPTION_WATTS` | 240 W | Default continuous satellite consumption |
| `DEFAULT_SATELLITE_POWER_GENERATION_WATTS` | 150 W | Default continuous satellite generation |
| `DEFAULT_SATELLITE_OPERATIONAL_POWER_THRESHOLD_WH` | 500 Wh | Default battery threshold for automatic power failure |
| `MAX_NODE_DEMAND_MBPS` | 1,000,000 Mbps | Maximum explicit node demand accepted by `DEMAND_CHANGED` |
| `MAX_CASCADE_ITERATIONS` | 16 | Safe upper bound on automatic cascade events per primary event |
| `DEFAULT_ORBITAL_CONGESTION_THRESHOLDS` | density warning 0.05, high 0.15 /bn km³; plane warning 6, high 10 satellites | Phase 7 congestion indicators (not collision risk) |
| `DEFAULT_ORBITAL_CONGESTION_REGIONS` | 300–700, 700–1,000, 1,000–1,500, 1,500–2,000 km | Simplified altitude shells |
| `DEFAULT_ORBITAL_CONGESTION_THRESHOLDS` | density warning 0.05, high 0.15 /bn km³; plane warning 6, high 10 satellites | Phase 7 congestion indicators (not collision risk) |
| `DEFAULT_ORBITAL_CONGESTION_REGIONS` | 300–700, 700–1,000, 1,000–1,500, 1,500–2,000 km | Simplified altitude shells |

| `OPERATIONS_DEFAULT_DURATION_SECONDS` | 24 h (86,400 s) | Default operational run duration |
| `OPERATIONS_DEFAULT_BUDGET_UNITS` | 2,000 units | Default illustrative operational budget |
| `OPERATIONS_DEFAULT_TELEMETRY_INTERVAL_SECONDS` | 300 s | Default telemetry sample interval |
| `OPERATIONS_MAX_CONCURRENT_MAINTENANCE` | 2 | Maximum simultaneous maintenance windows |
| `OPERATIONS_MAINTENANCE_COST_PER_HOUR_UNITS` | 20 units per started hour (minimum 1) | Maintenance cost rule |
| `OPERATIONS_UPGRADE_COST_PER_MBPS` | 0.5 units/Mbps (minimum 1) | Capacity upgrade cost rule |
| `OPERATIONS_REPOSITIONING_BUDGET_COST_UNITS` | 60 units | Simplified repositioning budget cost |
| `OPERATIONS_REPOSITIONING_DEFAULT_DURATION_SECONDS` | 1,800 s | Default simplified repositioning duration |
| `OPERATIONS_REPOSITIONING_DEFAULT_POWER_COST_WH` | 250 Wh | Fixed battery cost deducted at maneuver start |
| `OPERATIONS_POWER_WARNING_HOURS` / `OPERATIONS_POWER_CRITICAL_HOURS` | 6 h / 1 h | Power warning thresholds |
| `OPERATIONS_LINK_WARNING_UTILIZATION` / `OPERATIONS_LINK_CRITICAL_UTILIZATION` | 0.8 / 0.95 | Utilization warning thresholds |
| `OPERATIONS_BUDGET_WARNING_FRACTION` | 0.8 spent | Budget warning threshold |
| `OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS` | 6 h | Maintenance planning lookahead |

The authoritative simulation values are in `lib/simulation/shared/constants.ts` and the operations defaults in `lib/operations/core/OperationsConfig.ts`; this table is a summary.

## 6. References

- Earth gravitational parameter: WGS-84 / IERS conventional value
  μ = 3.986004418 × 10¹⁴ m³/s².
- GMST polynomial: IAU 1982 (Meeus, *Astronomical Algorithms*) linear form.
- Earth mean radius: IUGG mean radius 6,371,008 m rounded to 6,371 km for the
  spherical teaching model.
- Earth textures: NASA public-domain imagery redistributed in the three.js
  examples; see `public/assets/earth/ATTRIBUTION.md`.
