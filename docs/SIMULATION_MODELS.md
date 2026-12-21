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

## 2. Implemented models (Phases 1–3)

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
- Ground stations: latitude in [−π/2, π/2], elevation in [−1,000 m, 10,000 m],
  minimum elevation in [0, π/2], range in [1 km, 200,000 km], capacity in
  (0, 1,000,000] Mbps, valid status, string-array runtime lists.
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

For the 1,200 km demonstration orbit r = 6,371,000 + 1,200,000 = 7,571,000 m:

```text
T ≈ 6,556.03 s  (≈ 109.27 min)
v ≈ 7,255.92 m/s
n ≈ 9.5838 × 10⁻⁴ rad/s
```

Altitude above the surface and radius from Earth's center are different
quantities:

```text
r = R_E + h          (altitudeToOrbitalRadiusMeters)
h = r − R_E          (orbitalRadiusToAltitudeMeters)
R_E = 6,371,000 m
```

Both helpers reject non-finite values; altitude must be positive and radius
must be greater than `R_E` (`RangeError`). Orbital elements always store the
radius from Earth's center (`semiMajorAxisMeters`). Altitude appears only at
input and display boundaries (scenario definitions and the orbit editor).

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
  - `GROUND_STATION_DISABLED`: requires an existing, non-offline station. Marks
    it `offline`, records an `ActiveDisruption`
    (`kind: "ground-station-disabled"`), and removes its links through the
    immediate network rebuild.
  - `GROUND_STATION_ENABLED`: requires an offline station. Restores
    `operational`, clears its disruption, and rebuilds links/visibility.
  - `GROUND_STATION_ADDED`: requires a valid station object whose id is not
    already present; adds it and rebuilds the network.
  - `GROUND_STATION_MODIFIED`: requires an existing station and an editable
    `changes` object; validates via `applyGroundStationChanges` (id, status,
    runtime lists preserved) and rebuilds the network.
  - `GROUND_STATION_REMOVED`: requires an existing station; removes it, removes
    its active links and any ground-station-disabled disruption, and rebuilds
    the network.
- Every accepted satellite, orbit, or station event rebuilds links, station
  runtime lists, graph metrics, and components immediately at the current
  simulated time.
- Rejected events (malformed envelope, unknown target, invalid payload,
  redundant transition, elliptical orbit, duplicate station id) return
  `{ accepted: false, reason }` and leave state unchanged, including object
  identity of the state snapshot.
- `COMMUNICATION_FAILURE`, `POWER_DEPLETED`, and `DEMAND_CHANGED` are rejected as
  not supported yet (Phase 4/5).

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
`tests/visibility.test.ts`, `tests/communicationGraph.test.ts`) cover analytic
stepping, snapshot immutability, every supported/rejected event, network
rebuild behavior, station management, capacity constraints, throttling, reset,
and deterministic replay across different real-time slicing and event sequences.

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
  Semi-major axis is `R_E + altitude` from `altitudeToOrbitalRadiusMeters`.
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
r = R_E + h
x = r cos φ cos λ
y = r cos φ sin λ
z = r sin φ
```

ECI position at simulated Unix time t is the shared transform
`geodeticToEci(station, t) = Rz(GMST(t)) · geodeticToEcef(station)`. Earth
rotation is therefore applied to every station before visibility is evaluated;
a fixed satellite moves relative to a station as the station rotates with GMST.
The local outward unit vector on the spherical Earth is radial, so it equals the
normalized station ECI position (`groundStationLocalUpEci`). No separate
coordinate convention is used for stations, links, or rendering.

Validation (`createConfiguredGroundStation`, `applyGroundStationChanges`, and
`isValidGroundStation`) enforces:

- latitude in [−90°, 90°], finite longitude (normalized), name non-empty;
- elevation in [−1,000 m, 10,000 m] — the lower bound permits below-sea-level
  sites on the spherical datum; the upper bound keeps stations near the surface;
- minimum elevation in [0°, 90°];
- communication range in [1 km, 200,000 km];
- capacity in (0, 1,000,000] Mbps.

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
   `d = r_sat − r_station`.
4. Distance is `|d|`. Elevation above the local horizon is
   `sin(el) = (d · u) / |d|`, clamped to [−1, 1] before `asin`.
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
| `out-of-range` | Distance > min(station range, satellite range) |
| `visible` | All constraints pass; a link is allowed |

A result contains `status`, `visible`, `elevationRad`, `distanceMeters`,
`earthObstructed`, and a readable `reason` when unavailable. `isGeometricallyVisible`
treats `visible` and `out-of-range` as above the minimum elevation with a clear
line of sight, which is used for station "visible satellites" lists while links
still require status `visible`.

Earth obstruction is a straight-segment versus sphere test, not a distance-only
check and not a global coordinate-plane test. For segment endpoints A and B in
ECI the closest point is `A + t(B − A)` with `t` the projection parameter clamped
to [0, 1]. The segment is obstructed when the closest distance is less than
`R_E − 1 mm`; a tangent segment is treated as clear. Station elevation is included
because A is `R_E + h` from Earth's center. Boundaries near the horizon, minimum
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

The network is an undirected time-varying graph `G(t) = (V, E(t))`:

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
- A link records source/destination node refs, type (`satellite-ground` or
  `inter-satellite`), status (`active`), capacity, utilization, allocated demand,
  remaining capacity, straight-line distance, elevation (satellite-ground only),
  and estimated one-way latency.
- Links are rebuilt from scratch: a link disappears as soon as its visibility or
  operational conditions fail. Disabling a satellite or station, removing a
  station, or editing an orbit/station triggers an immediate rebuild.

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
- immediately after any accepted event (satellite/orbit/station changes).

The interval is configurable. With a larger interval, link existence can lag
the propagated satellite positions by at most that interval; render positions
still track live positions, but the authoritative graph is the one from the last
rebuild. Propagation runs every step, visibility only on rebuilds, graph
construction only on rebuilds, and rendering runs per display frame — these
stages are separated. Determinism is preserved because rebuilds depend only on
simulation time, state, and the configured interval.

### 2.14 Capacity, utilization, latency, and metrics — Approximation

Reference: `lib/simulation/network/capacity.ts`, `networkModel.ts`.

Capacity model (simplified Mbps units, not measured bandwidth):

- Each satellite/station has `communicationCapacityMbps`.
- A link's capacity is `min(capacity of both endpoints)`.
- Each active link has a fixed offered demand: 120 Mbps for satellite-ground,
  30 Mbps for inter-satellite.
- Links are allocated in deterministic link-id order. For each link,
  `allocated = min(offered, link capacity, remaining capacity of both endpoints)`;
  endpoint remaining capacities are reduced by the allocation. This creates
  node-capacity constraints when many links share a node.
- `utilization = allocated / capacity` (0 when capacity is zero), and
  `remainingCapacityMbps = capacity − allocated`. Average link utilization is the
  mean over active links (0 when none).

Latency is a one-way propagation estimate at the speed of light in vacuum:
`latencyMs = distanceMeters / c × 1000`, with c = 299,792,458 m/s. Processing,
queuing, routing, and radio delays are not included.

Metrics computed by `computeNetwork` on every rebuild:

| Metric | Definition |
| --- | --- |
| `totalSatellites` / `totalGroundStations` | All nodes of each kind, offline included |
| `operationalSatellites` / `operationalGroundStations` | Nodes with status operational or degraded |
| `activeLinks` | Active links in the graph |
| `satelliteGroundLinks` / `interSatelliteLinks` | Active links by type |
| `connectedComponents` | Components over all satellite and station nodes (including isolated ones) |
| `isolatedNodes` | Nodes with degree 0 |
| `satellitesWithoutGroundConnection` | Satellites with no active graph path to any operational ground station |
| `reachableOperationalGroundStations` | Operational stations reachable from at least one operational satellite |
| `averageSatelliteGroundVisibilityFraction` | Geometrically visible operational satellite-station pairs divided by `operationalSatellites × operationalGroundStations` (0 if denominator is 0) |
| `networkDensity` | `2E / (N(N−1))` over all nodes, 0 when N < 2 |
| `averageNodeDegree` | `2E / N`, 0 when N = 0 |
| `largestComponentSize` | Node count of the largest component, 0 for an empty graph |
| `averageLinkUtilization` | Mean active-link utilization, 0 when no links |

Station runtime lists are refreshed with each rebuild: `visibleSatelliteIds`
contains operational satellites that are geometrically visible (above minimum
elevation, clear line of sight; including beyond-range cases), and
`activeLinkIds` contains the station's active link IDs. Satellite connectivity
summaries in the inspector are derived by the pure
`getSatelliteConnectivitySummary` helper from the same graph.

Limitations: fixed offered demand is an assumption, not traffic prediction;
there is no routing/flow optimization, congestion dynamics, resilience score, or
coverage model yet. Inter-satellite links currently have no capacity-aware path
selection — the graph only reports capacity and shortest latency paths.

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
| Link styling | `components/space/CommunicationLink.tsx`, `CommunicationLinkLayer.tsx`, `networkVisuals.ts` | Thin straight tube from real endpoints: cyan for satellite-ground, amber for inter-satellite. Selected-node incident links are thicker/brighter and other links dim. Tube radius/opacity are visual choices; existence, endpoints, type, and capacity come from the engine graph. |
| Network legend and selection highlighting | `SimulationViewport.tsx`, `InfrastructurePanel.tsx` | Colours, labels, and selection halos are presentation only. |

The Earth's **orientation** is modeled (GMST); its **lighting**, marker shapes/
colours, link styling, and legends are illustrative. Satellite/station positions,
motion, orbital ring geometry, visibility, link existence, capacity, and metrics
are computed by the simulation models.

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

### 4.2 Failure engine and disruption history — Planned (Phase 4)

State changes are explicit events processed by the engine. Disabling satellite
or ground-station endpoints already marks them offline, removes their active
links, recomputes the graph and metrics, and records an `ActiveDisruption`.
Phase 4 will add `COMMUNICATION_FAILURE`, `POWER_DEPLETED`, and `DEMAND_CHANGED`,
dependency-based cascading failures, disruption history including ended
disruptions, timeline markers, and before/after failure analytics. Cascading
failures will follow documented dependency rules, not arbitrary chained events.

### 4.3 Coverage, resilience, routing, and experiments — Planned (Phase 5)

Not yet modeled:

- Ground-target coverage grids/footprints, coverage fraction, and gap detection.
- Capacity-aware routing/flow and overload/congestion dynamics beyond the fixed
  offered-demand allocation; explicit demand changes and resource allocation.
- Resilience score, bottleneck detection, and performance analytics.
- Scenario Lab experiments 01–03 and Analytics charts.

`SimulationState.metrics` holds the Phase 3 network metrics while an engine is
initialized; the empty state factory leaves it `null`. No resilience score or
coverage fraction is presented until its model exists.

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
