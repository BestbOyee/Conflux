# Rendering Performance and Asset Management

This document describes the Phase 16 performance strategy for the high-fidelity
Earth. It also states clearly what was and was not measured. No frame-rate,
GPU-memory, load-time, or memory-leak measurement was possible in the
development environment; the numbers below are design limits, asset sizes, and
analytical estimates, not measured performance results. See §7.

## 1. Quality tiers

`lib/rendering/renderingQuality.ts` defines three effective tiers. The user can
choose Auto, Low, Medium, or High in the Layers panel. Settings persist under
`conflux:earth-settings:v1` with safe validation and fallback.

| Setting | Low | Medium | High |
| --- | --- | --- | --- |
| Day texture | 1024×512 | 2048×1024 | 4096×2048 |
| Night texture | 1024×512 | 2048×1024 | 2048×1024 |
| Cloud texture | 512×256 | 1024×512 | 2048×1024 |
| Elevation texture | 512×256 | 1024×512 | 2048×1024 |
| Water mask | 512×256 | 1024×512 | 2048×1024 |
| Compressed texture payload | 584.3 KiB | 1,255.0 KiB | 3,591.6 KiB |
| Estimated GPU texture memory (RGBA8 + ~33% mipmaps) | 7.3 MiB | 29.3 MiB | 85.3 MiB |
| Max anisotropy cap | 2× | 4× | 8× |
| Canvas DPR range | [1, 1] | [1, 1.5] | [1, 2] |
| Boundary dataset | Natural Earth 110m | 110m | 110m immediately; lazy 50m (1.46 MiB) |
| Geographic labels | Disabled | Close-range, limited | Close/medium-range, limited |
| Surface mesh segments (far / medium / close) | 32×16 / 48×24 / 64×32 | 64×32 / 96×48 / 128×64 | 96×48 / 160×80 / 256×128 |
| Clouds | Optional, default on; can be turned off | Optional | Optional |
| Atmosphere | Optional, intensity adjustable | Optional | Optional |

Notes:

- Texture memory estimates use the `estimateTextureMemoryMiB` formula in
  `lib/rendering/textureManager.ts`: total pixels × 4 bytes (RGBA8) × 4/3
  (mipmaps) ÷ 1,048,576. Actual GPU memory depends on driver format and whether
  textures remain compressed; the estimate is conservative for uncompressed
  RGBA8.
- Transport files are JPEG/PNG-compressed, not GPU-compressed texture formats
  (no KTX2/Basis transcode pipeline is implemented). This is a remaining
  limitation for memory-sensitive mobile GPUs.
- The High tier's 4096×2048 day map is loaded only at High quality; Low and
  Medium never request it.

## 2. Automatic quality selection

`selectDefaultEarthQuality(info)` in `lib/rendering/renderingQuality.ts`:

- **Low** for data-saver mode (`navigator.connection.saveData`), ≤ 2 GB device
  memory, ≤ 2 logical cores, or MAX_TEXTURE_SIZE < 4096 when supplied.
- **Medium** for coarse-pointer/touch devices, small viewports (< 768 px),
  modest memory (≤ 4 GB), or modest cores (≤ 4).
- **High** otherwise (desktop with fine pointer, large viewport, sufficient
  resources).

`readBrowserRenderEnvironment` reads `navigator.deviceMemory`,
`navigator.hardwareConcurrency`, `navigator.connection.saveData`,
`matchMedia("(pointer: coarse)")`, and viewport width on the client. Device
memory and save-data hints are not implemented consistently by all browsers.
Missing device-memory or core hints are not treated as constrained: a
fine-pointer desktop with a large viewport and no save-data flag resolves to
High. Coarse-pointer, touch, small-viewport, save-data, and provided low-spec
hints resolve to Medium or Low. If `matchMedia` is unavailable, coarse-pointer
is undefined and the other hints decide. `selectDefaultEarthQuality` supports
`maxTextureSize`, but the browser helper does not currently query the WebGL
context maximum texture size; it is covered by unit tests for future
integration. Users can always override Auto with an explicit tier. On the
server/SSR, effective quality defaults to Medium; the client applies saved
settings and detection after mount to avoid hydration mismatches.

## 3. Texture loading, filtering, and disposal

- Only the five maps for the active tier are requested (`loadEarthTextures`),
  in parallel via `THREE.TextureLoader`. Textures are cached by the browser
  HTTP cache; URLs are local and deterministic.
- Mipmaps are enabled (`LinearMipmapLinearFilter` minification,
  `LinearFilter` magnification). S uses `RepeatWrapping` to hide the longitude
  seam; T uses `ClampToEdgeWrapping` to avoid latitudinal wrap artifacts at the
  poles.
- Anisotropic filtering is requested per active tier (Low 2×, Medium 4×, High
  8×), capped by `gl.capabilities.getMaxAnisotropy()`.
- Day, night, and cloud maps use sRGB color space; elevation and water masks use
  `NoColorSpace` linear data.
- **Progressive swap:** `hooks/useEarthTextures.ts` keeps the previous tier
  visible while a new tier loads. When the new set resolves, the old set is
  disposed immediately; if loading fails, the old set stays active and the
  error is logged. Unmounting disposes the active set. Each texture set has an
  idempotent `dispose()` guard.
- Shader materials and custom geometries are disposed in effect cleanups:
  - `EarthTerrain`: surface `ShaderMaterial`, `SphereGeometry` on LOD/quality
    changes.
  - `EarthClouds`: cloud `ShaderMaterial` (sphere geometry is a JSX primitive
    owned and disposed by React Three Fiber).
  - `EarthAtmosphere`: atmosphere `ShaderMaterial` on unmount/toggle.
  - `GeographicBoundaries`: merged `BufferGeometry` on toggle/dataset change;
    boundary position buffers are cached in a `WeakMap` keyed by dataset and
    radius so mode changes/remounts reuse the same float array. The cached array
    is CPU-side only; GPU buffers belong to the geometry and are disposed.
  - `GeographicGrid`: `BufferGeometry` disposed on toggle/unmount.
  - `SpaceEnvironment`: star geometries/materials disposed on unmount.
- `listEarthTextureUrls()` and `tests/phase16Earth.test.ts` verify every manifest
  URL exists under `public/`. `tests/phase16Earth.test.ts` also verifies the
  lazy 50m boundary file parses and is larger than the 110m set.

## 4. Level of detail and geometry

`lib/rendering/levelOfDetail.ts` selects three camera-distance tiers measured
from Earth's centre (scene Earth radius = 1):

| Tier | Distance | Hysteresis |
| --- | --- | --- |
| Close | ≤ 2.0 | Entering close from Medium/Far requires < 1.88; staying close permits up to 2.12 |
| Medium | ≤ 3.2 | Staying Medium permits 1.88–3.32; entering from Far requires ≤ 3.08 |
| Far | > 3.2 | — |

- LOD checks in `EarthTerrain` are throttled to 250 ms, so state updates do not
  run every frame. Shader displacement is updated every frame from the current
  tier and distance (`terrainDisplacementForCameraDistance`): max 0.0045 scene
  units close, 72% at medium (2.0–3.2), 45% far (> 3.2). Terrain relief normal
  perturbation occurs in the fragment shader regardless of mesh density.
- Segment counts rise only as camera distance decreases and quality increases.
  Low quality close (64×32) is cheaper than High far (96×48). The High close
  mesh (256×128 ≈ 32k vertices) is only created for close viewing on desktops
  that selected High quality.
- Clouds use a fixed `SphereGeometry(1, 64, 48)`; atmosphere uses
  `SphereGeometry(1, 64, 48)`. Both are far below the old 96×96 cloud and 64×64
  atmosphere geometry counts, while remaining smooth at their shell radii.
- Label candidates (all countries + top 80 cities) are evaluated at most every
  250 ms, only when the label layer is enabled and quality is not Low, and only
  a small nearest-visible set is rendered as HTML. This avoids rendering all
  labels at once.
- Boundary lines use merged `LineSegments` (one draw call) rather than
  individual meshes; 50m detail loads only at High quality when boundaries are
  visible. The 110m dataset is available immediately.

## 5. Shader and frame-loop efficiency

- Earth surface is one opaque `ShaderMaterial` pass (no separate night-lights
  shell, no normal-map texture fetch): combined day/night/elevation/water
  sampling, analytic lighting, and ocean specular in one fragment shader.
- Clouds and atmosphere are separate transparent/additive passes with
  `depthWrite: false`; they render at fixed outer radii and are unmounted when
  disabled. Near-transparent cloud fragments are discarded. No extra
  transparent shells were added for geographic overlays (they are line geometry
  and sparse HTML labels).
- Per-frame work:
  - `Earth`: one group rotation assignment from simulated UTC.
  - `EarthLighting` and `SpaceEnvironment`: one solar direction computation and
    vector set per frame (no allocations beyond the returned small object).
  - `EarthTerrain`: throttled LOD check (250 ms) plus uniform scalar assignment;
    no React state update per frame.
  - `EarthClouds`/`EarthAtmosphere`: rotation/uniform scalar updates from
    store/clock reads, no React re-renders.
  - `GeographicLabels`: at 250 ms intervals; otherwise returns immediately.
  - `GeographicSelectionMarker` and boundary/grid layers: only re-render on
    store/state changes.
- `EarthCameraController` runs only during an active focus/reset animation;
  it clamps the pan target each frame and updates controls during animation.
  Idle camera control is handled by OrbitControls.
- Narrow Zustand selectors are used in the Earth components and layer panel so
  clock/value changes do not re-render unrelated UI. Store values like cloud
  opacity and atmosphere intensity are read via `getState()` inside the shader
  update loops rather than subscribing React components to slider changes.
- Infrastructure rendering was not changed computationally; only a small
  contrast backing mesh was added per satellite/station and a thin underlay
  mesh per communication link.

## 6. Mobile optimization

Implemented:

- Coarse-pointer, small-viewport, low-memory, low-core, and data-saver
  detection selects Medium or Low automatically.
- Low tier: 1024 day / 512 cloud / 512 relief, 512 water, no labels, DPR 1,
  anisotropy 2×, simplified geometry (32×16 to 64×32).
- Medium tier: 2048 maps, DPR up to 1.5, anisotropy 4×, geometry up to 128×64,
  limited close-range labels.
- Clouds, atmosphere, terrain, night lights, boundaries, grid, and labels each
  have independent toggleable layers so a user can turn off expensive effects.
  Atmosphere intensity and cloud opacity are adjustable; disabling a layer
  unmounts/skips it.
- Only the active tier's textures load; high-quality 4K imagery is not requested
  on Low/Medium. Previous textures are disposed on tier swap and unmount.
- No custom post-processing, bloom, or oversized transparent shells are added.

Headless browser check (not a physical mobile device): the production build was
loaded in headless Chrome with SwiftShader at an emulated touch viewport of
390×844 CSS px, DPR 2. Auto selected Medium (`earth-day-2048.jpg`,
`earth-lights-2048.png`, `earth-clouds-1024.png`, `earth-elevation-1024.jpg`,
`earth-water-1024.png`), did not request the 4096 day map or the lazy 50m
boundary JSON, rendered the Earth at canvas backing size 585×683 (CSS 390×456,
DPR 1.5), and produced no runtime exceptions or failed requests. The mobile
layout (compact controls, viewport, bottom context panel toggle) was visible in
the screenshot. Desktop 1440×900 selected High, loaded the High-tier maps plus
`/geography/countries-50m.json`, and rendered the Earth, Layers panel, and
Terrain mode without console errors.

Limitations: no physical mobile device was available for testing. Frame rate,
GPU memory, thermals, crash behavior, and heap/leak behavior on real mobile GPUs
were not measured, and GPU-compressed textures are not implemented. The Low
tier was unit-tested but was not exercised in the browser run (the emulated
mobile viewport selected Medium). This document makes no claim of measured
frame rates or memory usage.

## 7. Validation performed and not performed

Performed:

- Headless Chrome production-build check (see §6): desktop 1440×900 (Auto → High,
  High maps + lazy 50m fetch, Earth layers and Layers/Terrain mode rendered, no
  exceptions/log errors) and emulated touch 390×844 DPR 2 (Auto → Medium, only
  Medium maps, no 50m fetch, canvas 585×683 backing, no exceptions/log errors).
- `tests/phase16Earth.test.ts`: quality detection for desktop/touch/small
  viewport/save-data/low memory/low cores/max texture size; explicit preference
  override; anisotropy caps; DPR ranges; estimated texture memory ordering and
  absolute bounds (Low < 10 MiB, Medium < 40 MiB, High < 100 MiB); manifest URL
  existence; LOD thresholds, hysteresis, segment ordering, label thresholds;
  texture resolution tier assertions; boundary buffer reuse; lazy 50m dataset
  size/parse.
- `tests/phase16Components.test.tsx`: LayerControls quality/preferences and
  effect sliders, layer toggles, mode switches preserve simulation state.
- `npm run typecheck`, `npm run lint`, `npm test` (60 files, 578 tests), and
  `npm run build` passed after Phase 16.
- Static inspection of material/geometry disposal paths and shader uniform
  references was performed; no duplicate or leaked material creation paths were
  identified in the component lifecycle.

Not performed:

- No physical device GPU or mobile browser run; no FPS measurement, GPU memory
  query, texture load timing, thermal check, or leak/heap profiling was executed.
  The headless browser used SwiftShader software WebGL, not representative GPU
  timing.
- No automated WebGL shader compilation test or end-to-end rendering test; the
  Low tier was not browser-exercised.
- No real-world weather/cloud feed test (clouds are static visual data by
  design).

The design targets conservative defaults and bounded cost, but the project does
not claim a measured speedup or measured mobile suitability until browser and
device profiling is run.
