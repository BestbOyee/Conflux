# Earth Rendering Architecture

**Phase 16 — High-Fidelity Earth Rendering, Geographic Detail, and Advanced Planetary Visualization**

This document records the audit of the pre-Phase 16 Earth and the architecture of
the Phase 16 planetary renderer. Rendering and geographic data remain presentation
and inspection systems. They do not change orbital mechanics, simulation time,
satellite or ground-station positions, visibility, communications, or coverage.
See also [`GEOGRAPHIC_DATA_SOURCES.md`](GEOGRAPHIC_DATA_SOURCES.md) and
[`RENDERING_PERFORMANCE.md`](RENDERING_PERFORMANCE.md).

## 1. Audit of the original Earth rendering

### 1.1 Scene frame and rotation

- The 3D scene is an inertial frame: CONFLUX ECI coordinates are mapped to
  Three.js Y-up with Earth mean radius = 1 scene unit
  (`eciToScene` in `lib/simulation/space/coordinateTransforms.ts`).
- The old `components/space/Earth.tsx` placed its content inside a group named
  `earth-fixed-frame` and rotated that group about scene `+Y` by
  `gmstRadFromUnixSeconds(simulated UTC)` every frame. The Earth's local axes
  match ECEF at GMST = 0: local `+X` is 0° longitude, local `+Y` is the north
  pole, local `+Z` completes the right-handed frame. At 60× simulated speed the
  globe visibly rotates.
- The Earth group rotation came from the simulation clock. The simulation clock
  is owned by `SimulationClock` in `store/simulationStore.ts`; presentation
  components read it per frame and never write to it.

### 1.2 Original surface, atmosphere, clouds, and night lights

| Layer | Geometry | Material / texture | Notes |
| --- | --- | --- | --- |
| Day surface | `SphereGeometry(1, 128, 128)` | `MeshPhongMaterial` with 2048×1024 day map, normal map, and specular map | Lit by one directional light and ambient light |
| Night lights | Separate shell at radius 1.0015, `SphereGeometry(1, 96, 96)` | Custom additive `ShaderMaterial` masking a 2048×1024 night-lights texture with a fixed sun direction | Could overlap the day surface and was a separate transparent pass |
| Clouds | Sphere at radius 1.004, `SphereGeometry(1, 96, 96)` | `MeshPhongMaterial` with 1024×512 cloud map, transparent, opacity 0.64, `depthWrite: false` | Rotated rigidly with the Earth group; no independent drift, no opacity control |
| Atmosphere | Back-side sphere at radius 1.06, `SphereGeometry(1, 64, 64)` | View-space rim shader, additive blending, no sun dependence | Fixed blue limb glow |

Textures were local files under `public/assets/earth`: 2048 day map (Blue
Marble-derived), 2048 night lights (Black Marble/DMSP-derived), 1024 clouds,
2048 normal map, and 2048 specular map. They were preloaded at scene module
import with `useTexture.preload`. There were no quality tiers, no progressive
loading or texture disposal policy, and no mipmap/anisotropy policy beyond a
global anisotropy setting of `min(16, GPU max)`.

### 1.3 Lighting and sun direction

`SCENE_SUN_DIRECTION` was a fixed constant `(0.42, 0.32, -0.85)` normalised.
`SpaceEnvironment` placed the directional light along that fixed vector. It was
documented as illustrative, not an ephemeris model. The night-lights shader
also used the fixed vector, so the terminator did not move with simulated date
or rotate correctly as the simulation clock changed.

### 1.4 Satellite, station, link, and coverage geometry

All infrastructure was already positioned from simulation data:

- **Satellites:** `SatelliteLayer`/`Satellite.tsx` propagate each satellite's
  orbit with `propagateOrbit` and place the marker with `eciToScene`. Orbit
  paths use `sampleOrbitPath` and the same transform. Category and status
  styling, selection rings, and labels were unchanged in Phase 16.
- **Ground stations:** `GroundStationLayer`/`GroundStationMarker.tsx` compute
  `groundStationEciMeters(station, simulated UTC)` and map the result with
  `eciToScene`. Stations rotate consistently with the Earth group.
- **Communication links:** `CommunicationLinkLayer`/`CommunicationLink.tsx`
  draw only links present in the engine's network snapshot. Endpoint positions
  are recalculated every frame from the same propagation and station transforms.
- **Coverage:** `CoverageLayer` renders grid points produced by the existing
  coverage analysis in `lib/simulation/analysis/coverage.ts`. It was not
  recalculated or changed by Phase 16.
- **Other overlays:** congestion shells, environmental effects, intelligence
  overlays, preview infrastructure, and agent overlays were already separate
  presentation layers reading simulation state. They were not modified by
  Phase 16 except for the shared time-dependent sun direction.

### 1.5 Camera, interaction, and performance limitations

- `OrbitControls` supported drag rotation and zoom only (`enablePan={false}`),
  with minimum distance 1.75, maximum distance 8, damping, and a 480 ms reset
  animation. The camera FOV was 38°, near 0.1, far 200, and DPR was fixed at
  `[1, 2]`.
- There was no camera focus on infrastructure or geographic locations, no
  geographic click selection, no search, and no reset/focus conflict handling
  beyond the existing reset nonce.
- There were no geographic datasets at runtime: no country boundaries,
  graticule, labels, or geographic lookup/inspector. Geographic coverage was a
  sampled analysis layer only.
- Mobile rendering had no device detection or reduced-quality mode. Every
  device loaded the same 2048/1024 maps and the same 128×128 surface mesh, with
  DPR up to 2. The original report did not measure mobile frame rate, GPU
  memory, or texture load time; Phase 16 still does not claim measured mobile
  performance (see `RENDERING_PERFORMANCE.md`).

## 2. Phase 16 module architecture

The implementation follows the suggested organization with these additions and
adaptations: the surface shader and terrain logic are combined in `EarthTerrain`
plus `earthShaders`/`earthMaterials` rather than a separate `EarthSurface.tsx`
and `EarthNightLights.tsx` (night lights are part of the surface shader); a
`store/earthStore.ts` owns presentation settings; `hooks/useEarthTextures.ts`
owns texture loading/disposal; and the compatibility re-export remains at
`components/space/Earth.tsx`.

```text
components/space/
  Earth.tsx                     compatibility re-export of earth/Earth.tsx
  EarthScene.tsx                canvas, orbit/pan controls, geographic click, camera focus
  SpaceEnvironment.tsx          time-dependent directional light + seeded starfield
  Satellite.tsx, GroundStationMarker.tsx, CommunicationLink.tsx
                                contrast backing/casing only; positions unchanged
  earth/
    Earth.tsx                   Earth-fixed group, GMST rotation, sun vector, layer composition
    EarthLayerManager.tsx       surface, clouds, boundaries, grid, labels, marker
    EarthTerrain.tsx            surface mesh + per-frame LOD + click → scene point
    EarthClouds.tsx             independent cloud sphere, sim-time drift, opacity
    EarthAtmosphere.tsx         separate outer atmosphere shell
    EarthLighting.tsx           updates shared sun direction from simulated UTC
    EarthCameraController.tsx   smooth focus/reset animation, pan clamp
    EarthQualitySettings.tsx    quality preference/sliders + Earth view mode selector
  geography/
    GeographicBoundaries.tsx    Natural Earth 110m / lazy 50m boundary lines
    GeographicGrid.tsx          30° latitude/longitude graticule
    GeographicLabels.tsx        distance/screen-space-limited country and city labels
    GeographicSelectionMarker.tsx
    GeographicInspector.tsx     selected point details, nearby infrastructure
    GeographicSearch.tsx        countries, cities, coordinates, stations, satellites

hooks/useEarthTextures.ts       quality-tier loading, progressive swap, disposal

lib/geography/
  coordinateTransforms.ts       wrappers around simulation transforms + degrees helpers
  solarPosition.ts              presentation-only low-precision solar direction
  geographicData.ts             Natural Earth parsing, normalized rings, line buffers
  geographicLookup.ts           point-in-polygon, nearest city, search, coordinate parser
  elevationData.ts              coarse 360×180 inspection grid
  terrainConfig.ts              visual limits, LOD radii, overlay radii
  data/countries.json           Natural Earth 1:110m countries (compacted)
  data/cities.json              Natural Earth 1:110m populated places (major cities)
  data/elevationGrid.ts         360×180 base64 elevation grid

lib/rendering/
  earthShaders.ts               modular GLSL for surface, clouds, atmosphere
  earthMaterials.ts             ShaderMaterial factories and uniform contracts
  textureManager.ts             texture manifest, tier loading, memory estimate
  renderingQuality.ts           device detection, anisotropy/DPR caps, labels
  levelOfDetail.ts              distance LOD, hysteresis, label limits
  earthViewModes.ts             five mode presets and surface shading effects

store/earthStore.ts             presentation-only quality/effects/mode/selection/focus

public/assets/earth/            local texture tiers and attribution
public/geography/countries-50m.json   lazy high-quality boundaries
```

### 2.1 Dependency and separation rules

- `lib/simulation/**` remains pure TypeScript and does not import Three.js,
  React, Zustand, `lib/geography/**`, or `lib/rendering/**`. The only simulation
  change is two new pure direction helpers in `coordinateTransforms.ts`
  (`eciToSceneDirection`, `sceneToEciDirection`); existing transforms are
  unchanged.
- `lib/geography/**` contains no React or Zustand imports. `coordinateTransforms`
  delegates to `lib/simulation/space/coordinateTransforms.ts` and does not
  define a second convention. `solarPosition.ts` is explicitly presentation-only.
- `lib/rendering/**` may import Three.js (materials/textures) and pure geography
  config, but never stores or simulation engine state.
- `store/earthStore.ts` stores presentation settings and forwards layer preset
  changes to `interfaceStore`. It never writes simulation state.
- React components read stores and simulation snapshots, compute display
  values from pure helpers, and update shader uniforms. They do not perform
  orbital, visibility, link, or coverage calculations.
- Terrain displacement, normals, clouds, atmosphere, solar direction, elevation
  lookup, and geographic selection never feed physics. Elevation inspection is
  an explicit geographic service (`sampleElevationMeters`) and is not used for
  geometry or line-of-sight calculations.

## 3. Coordinate conventions and units

| Quantity | Convention |
| --- | --- |
| Simulation clock | `epochUnixSeconds + timeSeconds`, simulated UTC seconds |
| Geodetic (simulation) | Spherical mean Earth radius `EARTH_MEAN_RADIUS_METERS = 6,371,000 m`; latitude/longitude radians; altitude meters |
| ECEF | Meters; `+X` at 0°N 0°E, `+Y` at 0°N 90°E, `+Z` north pole |
| ECI | ECEF rotated by `+GMST(eval Unix time)` about `+Z`, meters |
| Scene | ECI mapped to Y-up: `(x, y, z)_scene = (x, z, -y)_ECI × Earth radius / mean radius`; Earth radius = 1 unit |
| Earth-local | ECEF at GMST = 0 mapped to Y-up with Earth radius = 1; `geodeticDegreesToEarthLocal(latDeg, lonDeg, altM, radius)` |
| World overlay position | Earth group rotated about scene `+Y` by GMST; a local overlay point `p` becomes `RotY(GMST) · p`, matching `geodeticDegreesToSceneAtTime` |
| Texture UV | Equirectangular: longitude −180° at `u = 0`, 0° at `u = 0.5`, +180° at `u = 1`; latitude +90° at `v = 1` after `flipY`; `RepeatWrapping` in S, `ClampToEdgeWrapping` in T |
| Elevation textures | Grayscale relief, ocean/low land ≈ 0.09, highest peaks ≈ 0.90; sampled as linear data |
| Water masks | White/red channel mask; land vs ocean used for specular and hypsometric colour |

`components/space/geography/GeographicBoundaries.tsx`, `GeographicGrid.tsx`,
`GeographicLabels.tsx`, and `GeographicSelectionMarker.tsx` all build positions
with `geodeticDegreesToEarthLocal` and sit inside the rotating Earth group.
`GeographicInspector` and `GeographicSearch` use the same latitude/longitude
degrees for lookup and camera focus.

### 3.1 Click selection

`EarthTerrain` raycasts the actual displaced surface mesh. It ignores pointer
movement larger than 5 px (so dragging does not select) and stops propagation
so `EarthScene.onPointerMissed` does not clear selection after a surface click.
The scene point is converted with `scenePointToGeodeticAtTime(point, simulated
UTC)` — the exact inverse of geodetic → ECI → scene — using only the direction
from the Earth's centre (sub-point on the mean sphere). It does not use
approximate screen-space coordinates. No elevation correction is applied to the
click result.

`EarthScene.onPointerMissed` clears both entity and geographic selection only
when the pointer down/up movement is not a drag. Entity selection
(`interfaceStore.selectedEntity`) and geographic selection
(`earthStore.selectedGeographicLocation`) are separate fields; clicking an
object stops propagation and does not clear the other selection.

### 3.2 Ground-station and satellite alignment

Ground stations use `geodeticToEci` → `eciToScene`. Surface points, boundaries,
graticule, labels, and clicks use the Earth-local frame plus GMST group
rotation. Tests in `tests/phase16Earth.test.ts` verify that rotating
`geodeticDegreesToEarthLocal` by `gmstRadFromUnixSeconds(t)` equals
`eciToScene(geodeticToEci(...))` to 1e-12 for multiple latitudes, longitudes,
altitudes, and times, and that a configured ground station matches
`eciToScene(groundStationEciMeters(...))`. Satellite round-trip click tests
verify that `geodeticDegreesToSceneAtTime` and `scenePointToGeodeticAtTime` are
inverses within 1e-6°.

### 3.3 Solar position (presentation model)

`lib/geography/solarPosition.ts` computes a low-precision visible-light solar
direction from simulated UTC:

- days since J2000.0 from Unix time;
- mean longitude and mean anomaly with standard low-precision rates, plus the
  two-term equation of centre to get ecliptic longitude;
- obliquity of the ecliptic (23.439° with a small secular term);
- unit vector in ECI: `(cos λ, cos ε sin λ, sin ε sin λ)`;
- scene vector through the existing `eciToSceneDirection` (Y-up) mapping;
- `subsolarPoint` converts the same solar direction through the existing
  `eciToGeodetic` and GMST Earth rotation, so the subsolar point and shader
  terminator agree;
- `solarDeclinationRad` is `asin(sunEci.z)`; `solarInclinationAtPoint` rotates
the sun vector into ECEF with `eciToEcef` and returns its dot product with the
local outward normal (positive = day, negative = night).

Assumptions and accuracy: this is a visual lighting approximation, accurate to
roughly a degree in declination/terminator position over normal use, with no
precession/nutation/aberration/parallax, atmospheric refraction, terrain
shadowing, eclipse geometry, or atmospheric scattering model. UT1 is treated
as UTC. It is reused by `SpaceEnvironment`'s directional light,
`EarthLighting`/surface shader, clouds, and atmosphere so all layers agree.
Simulation physics does not read it. Presentation surfaces with a fixed epoch
(`DesignScene`, `RealWorldScene`, `DigitalTwinScene`, `SustainabilityScene`)
pass their `clockOverride` to `SpaceEnvironment` so their directional light
matches the Earth orientation at the same epoch.

## 4. Rendering layers

### 4.1 Surface, day/night, and terrain (`EarthTerrain.tsx`, `earthShaders.ts`)

A single custom `ShaderMaterial` replaces the Phong day sphere and separate
night-lights shell:

- **Day colour:** 2048/4096 day map (quality-dependent), lit by the shared sun
  direction with a soft ambient term and directional diffuse response.
- **Terminator:** `smoothstep(-0.12, 0.16, dot(N, sun))` blends day to night;
  world normals are computed from `modelMatrix`, so the terminator moves
  correctly as Earth rotates and as simulated time advances.
- **City lights:** normalized Black Marble/DMSP night texture, thresholded
  (`smoothstep(0.12, 0.42, luminance)`) and shown only on the dark side
  (`1 - smoothstep(-0.18, 0.08, sun)`); tinted warm and weighted so lights do
  not wash over the day side. The `nightLights` layer toggle sets
  `uNightLightsEnabled`.
- **Oceans:** water-mask-driven specular highlight using a half-vector and
  roughness exponent 42, restrained to 0.55 strength.
- **Terrain displacement:** vertex shader samples the elevation map and
  raises land along the normal by `land · uDisplacementScale`, where `land =
  smoothstep(0.09, 0.95, sample)` and `uDisplacementScale` is a camera-distance
  LOD value (maximum 0.0045 scene units at close range, 72% at medium, 45% at
  far). True-scale maximum elevation would be about 0.00139 units; the visual
  exaggeration is about 3× at closest range, documented as visual only. Ocean
  values sit below the low threshold, so the sea stays spherical.
- **Terrain normals:** fragment shader samples neighboring elevation texels
  and perturbs the world normal by east/north slopes (`EARTH_TERRAIN_RELIEF_STRENGTH
  = 5.5`), adding relief shading without a second geometry pass. Slopes are
  consistent with the Earth group's Y-only rotation.
- **Terrain visualization mode:** a restrained hypsometric ramp (muted green →
  tan → brown → grey → pale snow) blended at 72% via `uElevationMode`; ocean
  remains the day map tinted slightly cool. `uSurfaceExposure` lowers surface
  brightness slightly in Infrastructure/Coverage/Sustainability modes so
  infrastructure overlays remain readable.

Surface geometry is a `SphereGeometry(1, widthSegments, heightSegments)` whose
segment counts follow quality and LOD tier: Low 32/16 → 64/32, Medium 48/24 →
128/64, High 96/48 → 256/128 (far → close). Geometry and material are disposed
when the tier or quality changes or the component unmounts.

Seams: the texture wraps with `RepeatWrapping` in longitude and UV coordinates
match SphereGeometry; boundaries skip antimeridian chords rather than drawing
across the globe; grid lines sample every 5° along parallels/meridians and meet
at the ±180° edge. The elevation texture's ocean threshold prevents a visible
terrain step at coastlines. No seam artifact was verified in a browser (see
limitations).

### 4.2 Atmosphere (`EarthAtmosphere.tsx`)

A separate outer shell at radius 1.055 scene units (outside the Earth-fixed
group and above the cloud radius) uses a back-side additive shader. The limb
glow is a view/normal rim term (`pow(1 - |dot(N, V)|, 3.2)`) multiplied by a
sun-facing factor so the sunlit limb is brighter and the night limb is faint.
`uIntensity` is adjustable from 0 to 1.5 in the layer panel (default 0.62).
It does not touch infrastructure positioning, has no per-frame allocations, and
fades smoothly in the fragment shader. It is toggled by the Atmosphere layer
and is unmounted/disposed when off.

### 4.3 Clouds (`EarthClouds.tsx`)

- Separate sphere at radius 1.012 (above maximum terrain displacement 1.0045).
- Custom shader reads a cloud RGBA/alpha map, discards near-transparent pixels,
  and lights clouds with the shared sun direction (night side dimmed, slight
  cool/warm variation, no over-bright white).
- Rotation about `+Y` is the Earth's GMST (through the rotating parent group)
  plus `unixSeconds × CLOUD_DRIFT_RAD_PER_SIM_SECOND` (one relative rotation per
  10 simulated days). Drift is a pure function of simulated time, so clouds
  pause with the simulation and never depend on frame delta.
- Opacity is adjustable (default 0.56) from the layer panel; toggling the
  Clouds layer disables rendering entirely, and toggling Earth surface also
  hides clouds.
- **Data meaning:** the cloud texture is a static NASA-style composite visual
  approximation. It is not live weather, forecast data, or measured cloud
  cover, and clouds never block or modify communication links or visibility.

### 4.4 Geographic layers

- **Boundaries (`GeographicBoundaries.tsx`):** line segments built from Natural
  Earth 1:110m immediately, with lazy fetch of `/geography/countries-50m.json`
  only at High quality and when boundaries are enabled. Segments with
  |Δlongitude| > 180° are skipped to avoid antimeridian chords. Drawn at radius
  1.008 (`GEOGRAPHIC_OVERLAY_RADIUS`), light blue `#dbeafe`, opacity 0.24,
  `depthWrite: false`, render order 4. Geometry is disposed on toggle/change.
- **Graticule (`GeographicGrid.tsx`):** 30° parallels and meridians at radius
  1.0088, opacity 0.22, off by default; layer toggle shows/hides.
- **Labels (`GeographicLabels.tsx`):** country labels from Natural Earth label
  points and up to the 80 largest major cities; shown only when the camera is
  close enough (`< 3.6` scene units) and quality is not Low; visibility uses
  the visible-hemisphere dot product and takes the closest-scoring few
  (typically 4–6 countries; 0–5/7 cities depending on quality/distance) so all
  labels never display simultaneously. Refresh is throttled to 250 ms. Labels
  are HTML overlays with `pointer-events: none`.
- **Selection marker:** small amber torus + point on the selected surface point
  at radius 1.018, depth-test off, non-interactive.
- **Geographic inspector/search:** selected point shows formatted latitude and
  longitude, country/region/subregion from Natural Earth point-in-polygon,
  nearest major city with distance, approximate elevation from the coarse grid
  (explicitly labelled approximate and not used by simulation), Focus camera,
  and nearby ground stations/satellite sub-points from live simulation state.
  Search matches countries, cities, coordinate formats, ground stations, and
  satellites; choosing a result selects/focuses the corresponding target.
- **No misleading selection:** geographic picking uses the raycast surface
  point and inverse transform, not approximate screen coordinates.

## 5. Visualization modes and layer controls

`lib/rendering/earthViewModes.ts` defines five full layer presets; switching a
mode calls `interfaceStore.applyLayerVisibility` only.

| Mode | Presentation focus |
| --- | --- |
| Natural Earth | Surface, terrain, atmosphere, clouds, day/night, subtle boundaries, labels; analysis overlays off |
| Infrastructure | Satellites, orbit paths, stations, active links, network connectivity, disconnected components; clouds/boundaries/labels off; surface exposure 0.84 |
| Coverage | Existing modeled coverage, degraded coverage areas, coverage weaknesses, boundaries; clouds/night lights off; surface exposure 0.82 |
| Terrain | Terrain displacement/relief, elevation ramp (`uElevationMode = 1`), graticule, labels, stations/satellites; clouds/night lights/orbits off |
| Sustainability | Orbital trajectories, satellite markers, congested orbital regions; clouds/terrain/night lights/links off; real catalog vs hypothetical distinction unchanged |

The compact `LayerControls` panel adds Earth view modes, quality selector, cloud
opacity, and atmosphere intensity, and exposes 25 layer toggles total (eight
Earth/geography environment layers: Earth surface, Atmosphere, Clouds, Terrain,
Night lights, Geographic boundaries, Latitude/longitude grid, Geographic
labels). Preferences remain presentation-only and backward-compatible:
`interfaceStore.applySavedLayerPreferences` fills missing new keys from
`DEFAULT_LAYER_VISIBILITY` when loading an older saved payload.

## 6. Infrastructure readability improvements

Only visual backing was added; geometry, positions, styling categories,
selection, and link logic are unchanged:

- `Satellite.tsx`: dark translucent contrast sphere behind each marker
  (render order 9) so coloured markers stay readable over bright terrain,
  clouds, and city lights; core/selection/status styling unchanged.
- `GroundStationMarker.tsx`: dark contrast octahedron behind the diamond
  marker; active/inactive/degraded styling and placement unchanged.
- `CommunicationLink.tsx`: thin dark underlay cylinder (2.1× radius, opacity
  0.32, hidden when dimmed or zero-length) beneath active/failed link
  cylinders so coloured links do not disappear over bright surface regions;
  endpoints still sampled every frame from engine link data.
- Visual priority (highest first): selected infrastructure and labels; active
  links and important network states; other infrastructure; Earth surface
  detail; atmosphere/decorative effects. Surface exposure is reduced in
  Infrastructure/Coverage/Sustainability modes, and clouds are off in those
  modes.

## 7. Camera and interaction

`EarthCameraController` replaces the old reset-only rig:

- **Rotation, zoom, pan:** `OrbitControls` remain damped with rotateSpeed 0.55
  and zoomSpeed 0.7. Panning is enabled (right-drag, screenSpacePanning false)
  with the target clamped to a 0.35-unit radius around Earth's centre so the
  globe cannot be panned off-screen. Zoom limits are now 1.15–8 scene units (the
  old minimum 1.75 prevented close terrain/label viewing). Camera near plane is
  0.05 to support close viewing.
- **Smooth focus/reset:** reset requests (`interfaceStore.viewResetNonce`) and
  Earth focus requests (`earthStore.cameraFocusRequest` for geographic,
  ground-station, or satellite targets) animate spherical position and orbit
  target with a 560 ms smoothstep. Ground-station and geographic focus use the
  existing transforms; satellite focus propagates the orbit at current simulated
  time and frames the satellite with bounded distance. User pointer/wheel input
  cancels the animation.
- **Quality-dependent DPR:** Canvas `dpr` range follows quality ([1,1] Low,
  [1,1.5] Medium, [1,2] High).
- **Search/inspection:** GeographicSearch is available from the Simulation
  viewport; GeographicInspector appears when a surface point is selected. They
  do not interfere with entity selection; the inspector's Focus camera button
  moves to the selected coordinates.

## 8. Verification and limitations

- `tests/phase16Earth.test.ts` (31 tests) covers coordinate alignment chain,
  ground-station alignment, click inversion, ECI/scene direction mapping,
  great-circle distance, solar declination/subsolar/terminator/time advancement,
  country lookup including islands and antimeridian, search/coordinate parsing,
  boundary/grid buffers (finite, radius, no large antimeridian chords, lazy
  50m dataset validation), elevation grid values, terrain limits, quality
  detection/anisotropy/DPR/memory estimates, manifest file existence, LOD tiers
  and hysteresis, mode presets/simulation isolation, settings persistence and
  validation, and selection independence.
- `tests/phase16Components.test.tsx` (6 tests) covers LayerControls modes,
  quality/opacity/intensity controls, environment layer toggles, simulation
  state isolation, older saved layer compatibility, GeographicInspector
  rendering/focus/close/entity independence, and GeographicSearch coordinate,
  place, ground-station, and satellite flows.
- Existing 58 files / 541 tests passed unchanged before Phase 16 tests were
  added; the full suite is now 60 files / 578 tests passing. `npm run build`
  succeeds.
- **Headless browser check (software WebGL):** A production server (`next start`)
  was loaded in headless Chrome with SwiftShader on desktop 1440×900 and an
  emulated touch mobile viewport 390×844 (DPR 2). On desktop, Auto selected High
  and requested the High-tier maps (`earth-day-4096.jpg`, `earth-lights-2048.png`,
  `earth-clouds-2048.png`, `earth-elevation-2048.jpg`, `earth-water-2048.png`)
  plus lazy `/geography/countries-50m.json`; the rendered Earth showed day/night
  illumination, city lights, clouds, atmosphere, boundaries, satellites,
  stations, active links, and orbit tracks. The Layers panel opened and switched
  to Terrain mode without errors; advancing simulated time via 1800× Play updated
  the terminator and city lights. On the emulated mobile viewport, Auto selected
  Medium, loaded only `earth-day-2048.jpg`, `earth-lights-2048.png`,
  `earth-clouds-1024.png`, `earth-elevation-1024.jpg`, `earth-water-1024.png`
  (no 4096 map or 50m boundary fetch), rendered at canvas backing size 585×683
  (390×456 CSS, DPR 1.5), and showed the responsive mobile layout. No runtime
  exceptions, failed requests, or console errors were recorded in either run
  (only the existing Three.js `THREE.Clock` deprecation warnings and software
  GL read-pixel warnings). Boundary opacity was reduced from 0.34 to 0.24 after
  visual review. This was headless software WebGL, not a physical GPU/phone;
  FPS, GPU memory, thermals, and leak/heap profiling were not measured, and the
  antimeridian seam was not specifically inspected. See `RENDERING_PERFORMANCE.md`.
- Elevation data is coarse global relief (≈1° inspection grid, 50 m steps) and
  a 2048 relief texture, not high-resolution SRTM per-pixel terrain; no
  bathymetry, dynamic weather, or real-time cloud imagery is modeled. The
  low-precision solar model is for lighting only. Geographic boundaries are
  simplified Natural Earth datasets and label points are dataset label points,
  not full cartographic rendering. No political boundary or disputed-territory
  representation is authoritative.
