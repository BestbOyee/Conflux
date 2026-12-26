# Geographic Data Sources and Asset Attribution

This document lists the geographic datasets, texture assets, licenses, sources,
resolutions, file sizes, and accuracy limits used by the Earth renderer and
geographic inspection tools. All assets are bundled locally; no external map
or imagery service is called at runtime. The only lazy runtime geographic fetch
is the local file `/geography/countries-50m.json` at High quality.

## 1. Datasets

| Dataset | File | Format / content | Features | Size | License / source |
| --- | --- | --- | --- | --- | --- |
| Natural Earth Admin 0 Countries, 1:110m | `lib/geography/data/countries.json` | Compact JSON array: name, ISO codes, continent/region/subregion, label lat/lon, Polygon/MultiPolygon rings rounded to 0.01° | 177 | 183.7 KiB | Public domain — [Natural Earth](https://www.naturalearthdata.com/), vector mirror on GitHub (`nvkelso/natural-earth-vector`) |
| Natural Earth Admin 0 Countries, 1:50m | `public/geography/countries-50m.json` | Same compact schema with finer rings, lazy-loaded at High quality when boundaries visible | 242 | 1,459.4 KiB | Public domain — Natural Earth 1:50m |
| Natural Earth Populated Places, 1:110m | `lib/geography/data/cities.json` | Major cities sorted by population: name, country, ISO2, lat/lon, population, capital flag, rank | 243 | 32.8 KiB | Public domain — Natural Earth 1:110m Populated Places |
| Coarse elevation inspection grid | `lib/geography/data/elevationGrid.ts` | 360 × 180 base64 bytes, 1° cells, 50 m steps, row 0 = north; derived offline from the prepared relief map and water mask | 64,800 cells | 85.1 KiB | Derived from NASA/USGS-derived public-domain relief imagery |

Notes:

- Country polygons are simplified Natural Earth representations. Labels use
  Natural Earth label points; city labels render only the largest 80 cities.
- Empty ISO codes in the dataset (Natural Earth uses `-99` for some entries)
  were normalised to empty strings; lookup uses names and geometry, not codes.
- Point-in-polygon tests use longitude/latitude degrees in the standard
  `[-180, 180]` × `[-90, 90]` convention. Antimeridian-crossing rings are
  treated as dataset polygons; boundary line rendering skips segments with
  |Δlongitude| > 180° to avoid chords across the globe.
- The 50m dataset is validated by `parseCountryDataset` before use; on fetch
  failure the bundled 110m boundaries remain.
- Elevation values are **approximate inspection values only**: derived offline
  from an 8-bit relief image quantised in 50 m steps, not authoritative DEM
  elevations. Ocean cells return 0 m ("not modeled"). The grid and the
  elevation texture are not used by any simulation, visibility, link, or
  coverage calculation.

## 2. Earth texture assets

All textures are equirectangular (2:1) local files under
`public/assets/earth/`. Sizes below are compressed file sizes on disk; GPU
memory is larger after decoding (see `RENDERING_PERFORMANCE.md`).

### 2.1 Active Phase 16 texture tiers

| Quality | Map | File | Resolution | Size | Origin / use |
| --- | --- | --- | --- | --- | --- |
| High | Day | `earth-day-4096.jpg` | 4096×2048 | 1,023.7 KiB | NASA Blue Marble-derived 4K composite, public-domain imagery via public GitHub mirrors |
| High | Night | `earth-lights-2048.png` | 2048×1024 | 400.5 KiB | NASA Black Marble / DMSP night-lights composite (three.js / NASA origin) |
| High | Clouds | `earth-clouds-2048.png` | 2048×1024 | 1,746.5 KiB | NASA-style global cloud composite via public GitHub mirrors; visual approximation |
| High | Elevation | `earth-elevation-2048.jpg` | 2048×1024 | 101.1 KiB | Derived grayscale relief from NASA/USGS-derived topography |
| High | Water mask | `earth-water-2048.png` | 2048×1024 | 319.8 KiB | Derived ocean/water mask from public-domain Earth imagery |
| Medium | Day | `earth-day-2048.jpg` | 2048×1024 | 500.6 KiB | NASA-derived day map (three.js examples `earth_atmos_2048.jpg`) |
| Medium | Night | `earth-lights-2048.png` | 2048×1024 | 400.5 KiB | Same as High night map |
| Medium | Clouds | `earth-clouds-1024.png` | 1024×512 | 220.8 KiB | NASA-derived cloud map (three.js examples) |
| Medium | Elevation | `earth-elevation-1024.jpg` | 1024×512 | 28.8 KiB | Downsampled from the derived relief source |
| Medium | Water mask | `earth-water-1024.png` | 1024×512 | 104.3 KiB | Downsampled from the derived water mask |
| Low | Day | `earth-day-1024.jpg` | 1024×512 | 71.6 KiB | Downsampled from the 4K day source |
| Low | Night | `earth-lights-1024.png` | 1024×512 | 342.3 KiB | Downsampled from the night-lights source |
| Low | Clouds | `earth-clouds-512.png` | 512×256 | 126.9 KiB | Downsampled cloud composite |
| Low | Elevation | `earth-elevation-512.jpg` | 512×256 | 9.2 KiB | Downsampled relief |
| Low | Water mask | `earth-water-512.png` | 512×256 | 34.3 KiB | Downsampled water mask |

Per-tier compressed payload totals:

| Tier | Compressed assets loaded |
| --- | --- |
| Low | 584.3 KiB |
| Medium | 1,255.0 KiB |
| High | 3,591.6 KiB |

High quality also optionally loads `public/geography/countries-50m.json`
(1,459.4 KiB) lazily when boundaries are visible.

### 2.2 Original / retained assets

The following original local files remain in `public/assets/earth/` for
compatibility and attribution:

| File | Resolution | Size | Origin | Status |
| --- | --- | --- | --- | --- |
| `earth-day-2048.jpg` | 2048×1024 | 500.6 KiB | three.js examples `earth_atmos_2048.jpg` (NASA-derived) | Loaded as Medium day map |
| `earth-lights-2048.png` | 2048×1024 | 400.5 KiB | three.js examples `earth_lights_2048.png` (NASA-derived) | Loaded as Medium/High night map |
| `earth-clouds-1024.png` | 1024×512 | 220.8 KiB | three.js examples `earth_clouds_1024.png` | Loaded as Medium clouds |
| `earth-normal-2048.jpg` | 2048×1024 | 328.9 KiB | three.js examples `earth_normal_2048.jpg` | Retained legacy asset; not loaded by the Phase 16 manifest |
| `earth-specular-2048.jpg` | 2048×1024 | 218.2 KiB | three.js examples `earth_specular_2048.jpg` | Retained legacy asset; not loaded by the Phase 16 manifest |

### 2.3 Imagery provenance and license notes

- The underlying imagery is public-domain NASA Earth observation imagery
  (Blue Marble day composite, Black Marble / DMSP night-lights composite, cloud
  and topography/relief products), together with the MIT-licensed three.js
  example assets. NASA media usage guidelines: <https://www.nasa.gov/nasa-brand-center/images-and-media/>.
- NASA Visible Earth Blue Marble collection: <https://visibleearth.nasa.gov/collection/1484/blue-marble>
  and NASA Earth Observatory night lights: <https://earthobservatory.nasa.gov/features/NightLights>.
- NASA eoimages/visibleearth direct downloads were not reachable from the
  development environment (connection timeouts). New 4K source images were
  therefore retrieved from public GitHub mirrors of the same NASA-derived
  public-domain imagery (including the MIT-licensed three.js examples and
  `turban/webgl-earth`-style public web-globe asset sets). Downsampled 1024/512
  and 2048 derivatives were produced offline; no generation scripts are
  committed.
- Sea-level/low-land value ≈ 0.09 and peak value ≈ 0.90 in the prepared
  elevation map are used by shader thresholds; elevation is visual relief, not a
  surveyed DEM.
- **Clouds are not live weather.** `earth-clouds-*.png` is a static global
  cloud composite. It is displayed with a simulated-time relative drift as a
  visual approximation only. It does not represent current weather, forecast
  cloud cover, precipitation, or measured optical depth, and it never blocks or
  attenuates communication links, coverage, or line-of-sight calculations.

## 3. Data and code ownership

| Concern | Location |
| --- | --- |
| Dataset loading/validation, boundary/grid buffer construction | `lib/geography/geographicData.ts` |
| Point-in-polygon country lookup, nearest city, place search, coordinate parsing | `lib/geography/geographicLookup.ts` |
| Geodetic ↔ Earth-local/scene wrappers, great-circle distance | `lib/geography/coordinateTransforms.ts` |
| Coarse elevation sampling and display formatting | `lib/geography/elevationData.ts` |
| Texture manifest, tier URLs, memory estimate | `lib/rendering/textureManager.ts` |
| Attribution (texture details) | `public/assets/earth/ATTRIBUTION.md` |

## 4. Known limitations

- Natural Earth 1:110m/1:50m boundaries are simplified and may omit small
  islands, disputed boundaries, or fine coastal detail; they are not a legal or
  navigational boundary reference.
- Elevation is coarse (1° inspection grid; 2K relief texture; ~8,849 m
  normalisation) and has no ocean bathymetry. Mountains are not surveyed peaks;
  displayed elevation is an approximate value from an offline-derived grid.
- The geography is spherical (mean radius), not WGS-84 ellipsoidal. Ground
  station altitude and terrain elevation are not applied to simulation
  geometry.
- City dataset population/rank reflects Natural Earth 1:110m, not live
  population; label display is intentionally selective.
- Solar position uses a low-precision approximation documented in
  `EARTH_RENDERING_ARCHITECTURE.md` §3.3; it is visual-only and not an
  ephemeris.
