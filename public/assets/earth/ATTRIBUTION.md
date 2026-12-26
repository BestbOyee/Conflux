# Earth texture and geographic data attribution

All assets in this repository are local. No external imagery or map service is
requested at runtime (the only lazy geographic fetch is the local file
`/geography/countries-50m.json`). See `docs/GEOGRAPHIC_DATA_SOURCES.md` for
resolutions, sizes, dataset schemas, and limitations.

## Earth textures

The underlying imagery is public-domain NASA Earth observation imagery (Blue
Marble day composite, Black Marble / DMSP night-lights composite, cloud and
relief/topography products), combined with the MIT-licensed three.js example
maps. NASA media usage guidelines: <https://www.nasa.gov/nasa-brand-center/images-and-media/>.

NASA Visible Earth Blue Marble collection:
<https://visibleearth.nasa.gov/collection/1484/blue-marble>.

NASA Earth Observatory night lights:
<https://earthobservatory.nasa.gov/features/NightLights>.

Direct NASA eoimages/visibleearth downloads timed out in the development
environment, so the new 4K source images were retrieved from public GitHub
mirrors of the same NASA-derived public-domain imagery (including the
MIT-licensed `mrdoob/three.js` examples and public web-globe asset sets such as
`turban/webgl-earth`). The 1024/512/2048 derivatives were produced offline; no
generation scripts are committed.

| Local file | Resolution | Approx. size | Origin / use |
| --- | --- | --- | --- |
| `earth-day-4096.jpg` | 4096×2048 | 1,023.7 KiB | NASA Blue Marble-derived 4K day composite; High day map |
| `earth-day-2048.jpg` | 2048×1024 | 500.6 KiB | `mrdoob/three.js` examples `textures/planets/earth_atmos_2048.jpg` (NASA-derived); Medium day map |
| `earth-day-1024.jpg` | 1024×512 | 71.6 KiB | Downsampled from the 4K day source; Low day map |
| `earth-lights-2048.png` | 2048×1024 | 400.5 KiB | `mrdoob/three.js` examples `earth_lights_2048.png` (NASA Black Marble/DMSP-derived); Medium/High night map |
| `earth-lights-1024.png` | 1024×512 | 342.3 KiB | Downsampled from the night-lights source; Low night map |
| `earth-clouds-2048.png` | 2048×1024 | 1,746.5 KiB | NASA-style global cloud composite from public GitHub mirrors; High cloud map (static visual approximation, not live weather) |
| `earth-clouds-1024.png` | 1024×512 | 220.8 KiB | `mrdoob/three.js` examples `earth_clouds_1024.png`; Medium cloud map |
| `earth-clouds-512.png` | 512×256 | 126.9 KiB | Downsampled cloud composite; Low cloud map |
| `earth-elevation-2048.jpg` | 2048×1024 | 101.1 KiB | Derived grayscale relief from NASA/USGS-derived topography (`bump4k.jpg` public mirror source); High elevation map |
| `earth-elevation-1024.jpg` | 1024×512 | 28.8 KiB | Downsampled relief; Medium elevation map |
| `earth-elevation-512.jpg` | 512×256 | 9.2 KiB | Downsampled relief; Low elevation map |
| `earth-water-2048.png` | 2048×1024 | 319.8 KiB | Derived ocean/water mask from public-domain Earth imagery; High water mask |
| `earth-water-1024.png` | 1024×512 | 104.3 KiB | Downsampled water mask; Medium water mask |
| `earth-water-512.png` | 512×256 | 34.3 KiB | Downsampled water mask; Low water mask |
| `earth-normal-2048.jpg` | 2048×1024 | 328.9 KiB | `mrdoob/three.js` examples `earth_normal_2048.jpg`; retained legacy asset, not loaded by the Phase 16 manifest |
| `earth-specular-2048.jpg` | 2048×1024 | 218.2 KiB | `mrdoob/three.js` examples `earth_specular_2048.jpg`; retained legacy asset, not loaded by the Phase 16 manifest |

Source repository for three.js maps:
<https://github.com/mrdoob/three.js/tree/dev/examples/textures/planets>.

Clouds are a static composite displayed with a simulated-time visual drift. They
do not represent live weather, forecast cloud cover, or measured optical depth,
and they never block or modify communication links or visibility.

## Geographic datasets

- **Countries and populated places:** Natural Earth, public domain —
  <https://www.naturalearthdata.com/>. Bundled compacted extracts:
  `lib/geography/data/countries.json` (Admin 0 Countries 1:110m, 177 features),
  `lib/geography/data/cities.json` (Populated Places 1:110m, 243 major cities),
  and `public/geography/countries-50m.json` (Admin 0 Countries 1:50m, 242
  features, lazy-loaded at High quality). Natural Earth vector mirror:
  <https://github.com/nvkelso/natural-earth-vector>.
- **Coarse elevation grid:** `lib/geography/data/elevationGrid.ts` is an
  offline-derived 360×180 approximation (1° cells, 50 m steps) from the prepared
  relief map and water mask. It is for approximate geographic inspection only
  and is never used by simulation or link/coverage calculations.
- Natural Earth data is public domain; no endorsement by Natural Earth or NASA
  is implied. Simplified boundaries are not authoritative legal or navigational
  references.
