import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import {
  earthLocalToGeodeticDegrees,
  geodeticDegreesToEarthLocal,
  geodeticDegreesToSceneAtTime,
  greatCircleDistanceMeters,
  scenePointToGeodeticAtTime,
} from "@/lib/geography/coordinateTransforms";
import {
  solarDeclinationRad,
  solarDirectionEci,
  solarDirectionScene,
  solarInclinationAtPoint,
  subsolarPoint,
} from "@/lib/geography/solarPosition";
import {
  COUNTRIES,
  MAJOR_CITIES,
  buildBoundaryLinePositions,
  buildGeographicGridPositions,
  parseCountryDataset,
  type CountryFeature,
} from "@/lib/geography/geographicData";
import {
  findCountryAt,
  findNearestCity,
  lookupGeographicLocation,
  parseCoordinateQuery,
  searchPlaces,
} from "@/lib/geography/geographicLookup";
import {
  ELEVATION_GRID_HEIGHT,
  ELEVATION_GRID_WIDTH,
  formatElevationMeters,
  getElevationGrid,
  sampleElevationMeters,
} from "@/lib/geography/elevationData";
import {
  EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS,
  EARTH_TERRAIN_TRUE_SCALE_DISPLACEMENT,
  GEOGRAPHIC_GRID_RADIUS,
  GEOGRAPHIC_OVERLAY_RADIUS,
  terrainDisplacementForCameraDistance,
} from "@/lib/geography/terrainConfig";
import {
  recommendedDprRange,
  recommendedMaxAnisotropy,
  resolveEarthQuality,
  selectDefaultEarthQuality,
} from "@/lib/rendering/renderingQuality";
import {
  earthLodState,
  earthLodTierForDistance,
  labelVisibilityForView,
  resolveEarthLodTier,
} from "@/lib/rendering/levelOfDetail";
import {
  EARTH_TEXTURE_TIERS,
  estimateTextureMemoryMiB,
  listEarthTextureUrls,
} from "@/lib/rendering/textureManager";
import {
  EARTH_VIEW_MODES,
  EARTH_VIEW_MODE_LAYERS,
  earthSurfaceEffectsForMode,
} from "@/lib/rendering/earthViewModes";
import {
  EARTH_SETTINGS_STORAGE_KEY,
  parseEarthSettings,
  useEarthStore,
} from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import {
  eciToScene,
  eciToSceneDirection,
  geodeticToEci,
  gmstRadFromUnixSeconds,
  sceneToEciDirection,
} from "@/lib/simulation/space/coordinateTransforms";
import {
  createConfiguredGroundStation,
  groundStationEciMeters,
} from "@/lib/simulation/space/groundStations";
import { DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS } from "@/lib/simulation/shared/constants";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";

const R = 6_371_000;
const DEG = Math.PI / 180;

function rotateY(point: { x: number; y: number; z: number }, angleRad: number) {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return {
    x: point.x * cos + point.z * sin,
    y: point.y,
    z: -point.x * sin + point.z * cos,
  };
}

function angularDifferenceDeg(a: number, b: number): number {
  let delta = a - b;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return Math.abs(delta);
}

beforeEach(() => {
  window.localStorage.clear();
  useEarthStore.setState({
    qualityPreference: "auto",
    effectiveQuality: "medium",
    cloudOpacity: 0.56,
    atmosphereIntensity: 0.62,
    visualizationMode: "natural",
    selectedGeographicLocation: null,
    cameraFocusRequest: null,
  });
  useInterfaceStore.setState({
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    selectedEntity: null,
  });
});

describe("Phase 16 coordinate consistency", () => {
  it("places longitude and latitude in the Earth group matching Three SphereGeometry UVs", () => {
    const greenwich = geodeticDegreesToEarthLocal(0, 0);
    expect(greenwich.x).toBeCloseTo(1, 12);
    expect(greenwich.y).toBeCloseTo(0, 12);
    expect(greenwich.z).toBeCloseTo(0, 12);

    const east90 = geodeticDegreesToEarthLocal(0, 90);
    expect(east90.x).toBeCloseTo(0, 12);
    expect(east90.y).toBeCloseTo(0, 12);
    expect(east90.z).toBeCloseTo(-1, 12);

    const northPole = geodeticDegreesToEarthLocal(90, 0);
    expect(northPole.x).toBeCloseTo(0, 12);
    expect(northPole.y).toBeCloseTo(1, 12);
    expect(northPole.z).toBeCloseTo(0, 12);
  });

  it("matches the existing geodetic → ECEF → ECI → scene chain at GMST rotation", () => {
    const samples = [
      [40.7128, -74.006, 10],
      [-33.8688, 151.2093, 58],
      [51.5074, -0.1278, 550_000],
      [-54.8019, -68.303, 0],
      [0, 179.9, 1_000],
      [78.2232, 15.6469, 0],
    ] as const;
    const times = [
      DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
      DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS + 3_600,
      DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS + 45_000,
    ];

    for (const [latitudeDeg, longitudeDeg, altitudeMeters] of samples) {
      const local = geodeticDegreesToEarthLocal(latitudeDeg, longitudeDeg, altitudeMeters);
      const roundTrip = earthLocalToGeodeticDegrees(local);
      expect(roundTrip.latitudeDeg).toBeCloseTo(latitudeDeg, 9);
      expect(angularDifferenceDeg(roundTrip.longitudeDeg, longitudeDeg)).toBeLessThan(1e-7);

      for (const unixSeconds of times) {
        const expected = eciToScene(
          geodeticToEci(
            {
              latitudeRad: latitudeDeg * DEG,
              longitudeRad: longitudeDeg * DEG,
              altitudeMeters,
            },
            unixSeconds,
          ),
        );
        const rotated = rotateY(local, gmstRadFromUnixSeconds(unixSeconds));
        expect(rotated.x).toBeCloseTo(expected.x, 12);
        expect(rotated.y).toBeCloseTo(expected.y, 12);
        expect(rotated.z).toBeCloseTo(expected.z, 12);

        const wallScene = geodeticDegreesToSceneAtTime(
          latitudeDeg,
          longitudeDeg,
          unixSeconds,
          altitudeMeters,
        );
        expect(wallScene.x).toBeCloseTo(expected.x, 12);
        expect(wallScene.y).toBeCloseTo(expected.y, 12);
        expect(wallScene.z).toBeCloseTo(expected.z, 12);
      }
    }
  });

  it("keeps ground station markers aligned with the geographic surface frame", () => {
    const station = createConfiguredGroundStation("gs-alignment-test", {
      name: "Alignment station",
      latitudeRad: 48.8566 * DEG,
      longitudeRad: 2.3522 * DEG,
      altitudeMeters: 35,
      minimumElevationRad: 10 * DEG,
      communicationRangeMeters: 2_000_000,
      communicationCapacityMbps: 100,
    });
    const unixSeconds = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS + 12_345;
    const sceneFromSimulation = eciToScene(groundStationEciMeters(station, unixSeconds));
    const local = geodeticDegreesToEarthLocal(
      station.latitudeRad / DEG,
      station.longitudeRad / DEG,
      station.altitudeMeters,
    );
    const localRotated = rotateY(local, gmstRadFromUnixSeconds(unixSeconds));
    expect(localRotated.x).toBeCloseTo(sceneFromSimulation.x, 12);
    expect(localRotated.y).toBeCloseTo(sceneFromSimulation.y, 12);
    expect(localRotated.z).toBeCloseTo(sceneFromSimulation.z, 12);
    expect(Math.hypot(local.x, local.y, local.z)).toBeCloseTo(1 + 35 / R, 12);
  });

  it("inverts scene clicks back to the same geographic point at simulation time", () => {
    const unixSeconds = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS + 8_400;
    const samples = [
      [37.7749, -122.4194, 0],
      [-1.2921, 36.8219, 500_000],
      [64.1466, -21.9426, 0],
    ] as const;
    for (const [latitudeDeg, longitudeDeg, altitudeMeters] of samples) {
      const scene = geodeticDegreesToSceneAtTime(
        latitudeDeg,
        longitudeDeg,
        unixSeconds,
        altitudeMeters,
      );
      const geodetic = scenePointToGeodeticAtTime(scene, unixSeconds);
      expect(geodetic.latitudeDeg).toBeCloseTo(latitudeDeg, 8);
      expect(angularDifferenceDeg(geodetic.longitudeDeg, longitudeDeg)).toBeLessThan(1e-6);
    }
  });

  it("maps ECI directions to scene axes and back without scaling", () => {
    const direction = { x: 0.3, y: -0.5, z: 0.8 };
    const mapped = eciToSceneDirection(direction);
    expect(mapped.x).toBeCloseTo(direction.x, 12);
    expect(mapped.y).toBeCloseTo(direction.z, 12);
    expect(mapped.z).toBeCloseTo(-direction.y, 12);
    const inverse = sceneToEciDirection(mapped);
    expect(inverse.x).toBeCloseTo(direction.x, 12);
    expect(inverse.y).toBeCloseTo(direction.y, 12);
    expect(inverse.z).toBeCloseTo(direction.z, 12);
  });

  it("computes great-circle distances consistently with the spherical Earth radius", () => {
    // One degree of latitude is ~111.19 km on the sphere.
    const distance = greatCircleDistanceMeters(0, 0, 1, 0);
    expect(distance).toBeGreaterThan(111_000);
    expect(distance).toBeLessThan(111_400);
    expect(greatCircleDistanceMeters(48.8566, 2.3522, 48.8566, 2.3522)).toBeCloseTo(0, 6);
  });
});

describe("Phase 16 solar presentation model", () => {
  const juneSolstice = Date.UTC(2026, 5, 21, 12, 0, 0) / 1000;
  const decemberSolstice = Date.UTC(2026, 11, 21, 12, 0, 0) / 1000;
  const marchEquinox = Date.UTC(2026, 2, 20, 12, 0, 0) / 1000;

  it("returns unit directions in ECI and scene frames", () => {
    for (const unixSeconds of [marchEquinox, juneSolstice, decemberSolstice]) {
      const eci = solarDirectionEci(unixSeconds);
      expect(Math.hypot(eci.x, eci.y, eci.z)).toBeCloseTo(1, 12);
      const scene = solarDirectionScene(unixSeconds);
      expect(Math.hypot(scene.x, scene.y, scene.z)).toBeCloseTo(1, 12);
      expect(scene.x).toBeCloseTo(eci.x, 12);
      expect(scene.y).toBeCloseTo(eci.z, 12);
      expect(scene.z).toBeCloseTo(-eci.y, 12);
    }
  });

  it("reproduces the seasonal solar declination within the low-precision model", () => {
    expect(solarDeclinationRad(juneSolstice) / DEG).toBeGreaterThan(23.0);
    expect(solarDeclinationRad(juneSolstice) / DEG).toBeLessThan(23.7);
    expect(solarDeclinationRad(decemberSolstice) / DEG).toBeLessThan(-23.0);
    expect(solarDeclinationRad(decemberSolstice) / DEG).toBeGreaterThan(-23.7);
    expect(Math.abs(solarDeclinationRad(marchEquinox) / DEG)).toBeLessThan(0.6);
  });

  it("puts the subsolar point near the equator at equinox noon and near 0 longitude", () => {
    const subsolar = subsolarPoint(marchEquinox);
    expect(Math.abs(subsolar.latitudeDeg)).toBeLessThan(0.8);
    expect(Math.abs(subsolar.longitudeDeg)).toBeLessThan(5);
    expect(solarInclinationAtPoint(subsolar.latitudeDeg, subsolar.longitudeDeg, marchEquinox)).toBeGreaterThan(0.999);

    const june = subsolarPoint(juneSolstice);
    expect(june.latitudeDeg).toBeGreaterThan(23.0);
    expect(june.latitudeDeg).toBeLessThan(23.7);
    expect(Math.abs(june.longitudeDeg)).toBeLessThan(5);
  });

  it("marks the subsolar point as day, its antipode as night, and the terminator near zero", () => {
    const unixSeconds = Date.UTC(2026, 3, 15, 12, 0, 0) / 1000;
    const subsolar = subsolarPoint(unixSeconds);
    expect(solarInclinationAtPoint(subsolar.latitudeDeg, subsolar.longitudeDeg, unixSeconds)).toBeGreaterThan(0.999);
    expect(
      solarInclinationAtPoint(
        -subsolar.latitudeDeg,
        subsolar.longitudeDeg >= 0 ? subsolar.longitudeDeg - 180 : subsolar.longitudeDeg + 180,
        unixSeconds,
      ),
    ).toBeLessThan(-0.999);

    const westOfSubsolar = (subsolar.longitudeDeg + 90 + 540) % 360 - 180;
    expect(
      Math.abs(solarInclinationAtPoint(subsolar.latitudeDeg, westOfSubsolar, unixSeconds)),
    ).toBeLessThan(0.05);
  });

  it("advances the terminator as the Earth rotates with simulated time", () => {
    const start = Date.UTC(2026, 0, 1, 12, 0, 0) / 1000;
    const longitudeDeg = 10;
    const before = solarInclinationAtPoint(0, longitudeDeg, start);
    // Six simulated hours later the Earth has rotated ~90°, so a fixed point
    // at longitude 10° sees a different illumination angle.
    const after = solarInclinationAtPoint(0, longitudeDeg, start + 6 * 3_600);
    expect(Math.abs(after - before)).toBeGreaterThan(0.5);
  });

  it("rejects non-finite simulation times", () => {
    expect(() => solarDirectionEci(Number.NaN)).toThrow(RangeError);
  });
});

describe("Phase 16 geographic data and lookup", () => {
  it("loads Natural Earth countries and major cities with valid coordinates", () => {
    expect(COUNTRIES.length).toBeGreaterThan(150);
    expect(MAJOR_CITIES.length).toBeGreaterThan(150);
    for (const country of COUNTRIES.slice(0, 25)) {
      expect(country.name.length).toBeGreaterThan(0);
      expect(country.labelLat).toBeGreaterThanOrEqual(-90);
      expect(country.labelLat).toBeLessThanOrEqual(90);
      expect(country.labelLon).toBeGreaterThanOrEqual(-180);
      expect(country.labelLon).toBeLessThanOrEqual(180);
    }
    expect(COUNTRIES.some((country) => country.name === "United States of America")).toBe(true);
    expect(MAJOR_CITIES.some((city) => city.name === "Paris")).toBe(true);
  });

  it("finds countries at known locations, including islands and the antimeridian", () => {
    expect(findCountryAt(40, -100)?.name).toBe("United States of America");
    expect(findCountryAt(-15, -47)?.name).toBe("Brazil");
    expect(findCountryAt(35, 105)?.name).toBe("China");
    expect(findCountryAt(-25, 134)?.name).toBe("Australia");
    expect(findCountryAt(48.8566, 2.3522)?.name).toBe("France");
    expect(findCountryAt(30.0444, 31.2357)?.name).toBe("Egypt");
    expect(findCountryAt(51.5074, -0.1278)?.name).toBe("United Kingdom");
    expect(findCountryAt(0, -140)).toBeNull();
    expect(findCountryAt(-33.9, 151.2)?.name).toBe("Australia");
  });

  it("reports region, nearest city, and elevation-friendly lookup results", () => {
    const paris = lookupGeographicLocation(48.8566, 2.3522);
    expect(paris.country?.name).toBe("France");
    expect(paris.region).toBe("Europe");
    expect(paris.nearestCity?.city.name).toBe("Paris");
    expect(paris.nearestCity?.distanceKm).toBeLessThan(20);

    const ocean = lookupGeographicLocation(0, -140);
    expect(ocean.country).toBeNull();
    expect(ocean.region).toBe("Ocean");
    expect(ocean.nearestCity).not.toBeNull();
  });

  it("searches countries and cities and parses coordinate formats", () => {
    expect(searchPlaces("fran").some((entry) => entry.name === "France")).toBe(true);
    expect(searchPlaces("paris").some((entry) => entry.name === "Paris" && entry.kind === "city")).toBe(true);

    expect(parseCoordinateQuery("48.8566, 2.3522")).toEqual({ latitudeDeg: 48.8566, longitudeDeg: 2.3522 });
    expect(parseCoordinateQuery("48.8566N 2.3522E")).toEqual({ latitudeDeg: 48.8566, longitudeDeg: 2.3522 });
    expect(parseCoordinateQuery("33.87S 151.21E")).toEqual({ latitudeDeg: -33.87, longitudeDeg: 151.21 });
    expect(parseCoordinateQuery("40.7, -74.0")).toEqual({ latitudeDeg: 40.7, longitudeDeg: -74 });
    expect(parseCoordinateQuery("95, 0")).toBeNull();
    expect(parseCoordinateQuery("not coordinates")).toBeNull();
  });

  it("builds boundary segments on the globe with no antimeridian chords or seams", () => {
    const positions = buildBoundaryLinePositions(COUNTRIES, GEOGRAPHIC_OVERLAY_RADIUS);
    expect(positions.length).toBeGreaterThan(1000);
    expect(positions.length % 6).toBe(0);
    expect(buildBoundaryLinePositions(COUNTRIES, GEOGRAPHIC_OVERLAY_RADIUS)).toBe(positions);

    let maxSegmentLength = 0;
    for (let index = 0; index < positions.length; index += 6) {
      const ax = positions[index]!;
      const ay = positions[index + 1]!;
      const az = positions[index + 2]!;
      const bx = positions[index + 3]!;
      const by = positions[index + 4]!;
      const bz = positions[index + 5]!;
      expect(Number.isFinite(ax)).toBe(true);
      expect(Number.isFinite(by)).toBe(true);
      expect(Math.hypot(ax, ay, az)).toBeCloseTo(GEOGRAPHIC_OVERLAY_RADIUS, 6);
      expect(Math.hypot(bx, by, bz)).toBeCloseTo(GEOGRAPHIC_OVERLAY_RADIUS, 6);
      maxSegmentLength = Math.max(
        maxSegmentLength,
        Math.hypot(bx - ax, by - ay, bz - az),
      );
    }
    // Without the antimeridian guard a segment would span nearly 2 scene units.
    expect(maxSegmentLength).toBeLessThan(0.25);
  });

  it("builds graticule positions every 30 degrees on the grid radius", () => {
    const grid = buildGeographicGridPositions(30, GEOGRAPHIC_GRID_RADIUS);
    expect(grid.length).toBeGreaterThan(500);
    expect(grid.length % 6).toBe(0);
    for (let index = 0; index < grid.length; index += 3) {
      const x = grid[index]!;
      const y = grid[index + 1]!;
      const z = grid[index + 2]!;
      expect(Number.isFinite(x)).toBe(true);
      expect(Math.hypot(x, y, z)).toBeCloseTo(GEOGRAPHIC_GRID_RADIUS, 6);
    }
  });

  it("validates the lazy-loaded 1:50m boundary dataset", () => {
    const detailPath = join(process.cwd(), "public", "geography", "countries-50m.json");
    const dataset: unknown = JSON.parse(readFileSync(detailPath, "utf8"));
    const parsed = parseCountryDataset(dataset);
    expect(parsed).not.toBeNull();
    expect(parsed!.length).toBeGreaterThan(200);
    expect(parseCountryDataset({ invalid: true })).toBeNull();
    // The 50m dataset contains more rings than the bundled 110m set.
    const detailPositions = buildBoundaryLinePositions(parsed!, GEOGRAPHIC_OVERLAY_RADIUS);
    const coarsePositions = buildBoundaryLinePositions(COUNTRIES, GEOGRAPHIC_OVERLAY_RADIUS);
    expect(detailPositions.length).toBeGreaterThan(coarsePositions.length);
  });

  it("keeps the geographic data immutable for rendering and the API surface typed", () => {
    const sample: CountryFeature = COUNTRIES[0]!;
    expect(sample.geometry.type === "Polygon" || sample.geometry.type === "MultiPolygon").toBe(true);
    expect(findNearestCity(48.8566, 2.3522)?.city.name).toBe("Paris");
  });
});

describe("Phase 16 elevation and terrain", () => {
  it("decodes the coarse 360 × 180 elevation grid", () => {
    expect(ELEVATION_GRID_WIDTH).toBe(360);
    expect(ELEVATION_GRID_HEIGHT).toBe(180);
    expect(getElevationGrid().length).toBe(360 * 180);
  });

  it("returns zero for oceans and increases over major mountains", () => {
    expect(sampleElevationMeters(0, -140)).toBe(0);
    expect(sampleElevationMeters(30, -40)).toBe(0);
    expect(sampleElevationMeters(-3, -60)).toBeLessThan(500);
    expect(sampleElevationMeters(30, 85)).toBeGreaterThan(4000);
    expect(sampleElevationMeters(28, 87)).toBeGreaterThan(2000);
    expect(sampleElevationMeters(-20, -68)).toBeGreaterThan(2500);
    expect(sampleElevationMeters(72, -40)).toBeGreaterThan(1000);
    expect(sampleElevationMeters(-80, 0)).toBeGreaterThan(1000);
    expect(sampleElevationMeters(23, 10)).toBeGreaterThan(100);
    expect(sampleElevationMeters(23, 10)).toBeLessThan(2500);
    expect(formatElevationMeters(0)).toMatch(/sea level/i);
    expect(formatElevationMeters(1234)).toMatch(/approximate/i);
  });

  it("keeps terrain displacement restrained and distance-dependent", () => {
    expect(EARTH_TERRAIN_TRUE_SCALE_DISPLACEMENT).toBeGreaterThan(0);
    expect(EARTH_TERRAIN_TRUE_SCALE_DISPLACEMENT).toBeLessThan(0.002);
    expect(EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS).toBeLessThan(0.006);
    expect(EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS).toBeGreaterThan(
      EARTH_TERRAIN_TRUE_SCALE_DISPLACEMENT,
    );
    expect(terrainDisplacementForCameraDistance(1.5)).toBeGreaterThan(
      terrainDisplacementForCameraDistance(2.6),
    );
    expect(terrainDisplacementForCameraDistance(2.6)).toBeGreaterThan(
      terrainDisplacementForCameraDistance(6),
    );
    // Overlays sit above the maximum terrain displacement to avoid z-fighting.
    expect(GEOGRAPHIC_OVERLAY_RADIUS).toBeGreaterThan(1 + EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS);
    expect(GEOGRAPHIC_GRID_RADIUS).toBeGreaterThan(GEOGRAPHIC_OVERLAY_RADIUS);
    expect(1 + EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS).toBeLessThan(1.012); // below clouds
  });
});

describe("Phase 16 quality, LOD, and asset strategy", () => {
  it("selects conservative defaults for constrained devices", () => {
    expect(
      selectDefaultEarthQuality({
        deviceMemoryGb: 8,
        hardwareConcurrency: 8,
        coarsePointer: false,
        viewportWidth: 1440,
        saveData: false,
      }),
    ).toBe("high");
    expect(selectDefaultEarthQuality({ coarsePointer: true, viewportWidth: 390 })).toBe("medium");
    expect(selectDefaultEarthQuality({ viewportWidth: 600 })).toBe("medium");
    expect(selectDefaultEarthQuality({ saveData: true })).toBe("low");
    expect(selectDefaultEarthQuality({ deviceMemoryGb: 2 })).toBe("low");
    expect(selectDefaultEarthQuality({ hardwareConcurrency: 2 })).toBe("low");
    expect(selectDefaultEarthQuality({ maxTextureSize: 2048 })).toBe("low");
    expect(resolveEarthQuality("high", { coarsePointer: true })).toBe("high");
    expect(resolveEarthQuality("auto", { coarsePointer: true })).toBe("medium");
  });

  it("caps anisotropy, pixel ratio, and texture memory by quality tier", () => {
    expect(recommendedMaxAnisotropy("high", 16)).toBe(8);
    expect(recommendedMaxAnisotropy("medium", 16)).toBe(4);
    expect(recommendedMaxAnisotropy("low", 16)).toBe(2);
    expect(recommendedMaxAnisotropy("high", 1)).toBe(1);
    expect(recommendedDprRange("low")).toEqual([1, 1]);
    expect(recommendedDprRange("medium")).toEqual([1, 1.5]);
    expect(recommendedDprRange("high")).toEqual([1, 2]);

    const low = estimateTextureMemoryMiB("low");
    const medium = estimateTextureMemoryMiB("medium");
    const high = estimateTextureMemoryMiB("high");
    expect(low).toBeLessThan(10);
    expect(medium).toBeLessThan(40);
    expect(high).toBeLessThan(100);
    expect(low).toBeLessThan(medium);
    expect(medium).toBeLessThan(high);
    expect(EARTH_TEXTURE_TIERS.high.dayResolution).toEqual([4096, 2048]);
    expect(EARTH_TEXTURE_TIERS.low.dayResolution).toEqual([1024, 512]);
  });

  it("ships every texture URL in the manifest", () => {
    const urls = listEarthTextureUrls();
    expect(urls.length).toBeGreaterThanOrEqual(10);
    for (const url of urls) {
      const filePath = join(process.cwd(), "public", url.replace(/^\//, ""));
      expect(existsSync(filePath), `missing texture ${url}`).toBe(true);
    }
  });

  it("orders LOD tiers by distance and uses hysteresis at thresholds", () => {
    expect(earthLodTierForDistance(1.5)).toBe("close");
    expect(earthLodTierForDistance(2.6)).toBe("medium");
    expect(earthLodTierForDistance(5)).toBe("far");
    expect(resolveEarthLodTier(2.05, "close")).toBe("close");
    expect(resolveEarthLodTier(2.2, "close")).toBe("medium");
    expect(resolveEarthLodTier(3.25, "medium")).toBe("medium");
    expect(resolveEarthLodTier(3.4, "medium")).toBe("far");

    const highClose = earthLodState(1.6, "high");
    const highMid = earthLodState(2.6, "high");
    const highFar = earthLodState(5, "high");
    expect(highClose.surfaceSegments[0]).toBeGreaterThan(highMid.surfaceSegments[0]);
    expect(highMid.surfaceSegments[0]).toBeGreaterThan(highFar.surfaceSegments[0]);
    expect(earthLodState(1.6, "low").surfaceSegments[0]).toBeLessThan(highClose.surfaceSegments[0]);

    expect(labelVisibilityForView(5, "high")).toEqual({ showCountries: false, showCities: false });
    expect(labelVisibilityForView(3, "high")).toEqual({ showCountries: true, showCities: false });
    expect(labelVisibilityForView(1.8, "high")).toEqual({ showCountries: true, showCities: true });
    expect(labelVisibilityForView(1.8, "low")).toEqual({ showCountries: false, showCities: false });
  });
});

describe("Phase 16 visualization modes and presentation state", () => {
  it("defines five full layer presets with distinct purposes", () => {
    expect(EARTH_VIEW_MODES.map((mode) => mode.id)).toEqual([
      "natural",
      "infrastructure",
      "coverage",
      "terrain",
      "sustainability",
    ]);
    const layerKeys = Object.keys(DEFAULT_LAYER_VISIBILITY).sort();
    for (const mode of EARTH_VIEW_MODES) {
      expect(Object.keys(EARTH_VIEW_MODE_LAYERS[mode.id]).sort()).toEqual(layerKeys);
    }
    expect(EARTH_VIEW_MODE_LAYERS.natural.clouds).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.natural.terrain).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.infrastructure.clouds).toBe(false);
    expect(EARTH_VIEW_MODE_LAYERS.infrastructure.networkConnectivity).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.coverage.geographicCoverage).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.coverage.degradedCoverageAreas).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.terrain.terrain).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.terrain.latitudeLongitudeGrid).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.sustainability.congestedOrbitalRegions).toBe(true);
    expect(EARTH_VIEW_MODE_LAYERS.sustainability.orbitalTrajectories).toBe(true);
    expect(earthSurfaceEffectsForMode("terrain").elevationBlend).toBe(1);
    expect(earthSurfaceEffectsForMode("infrastructure").surfaceExposure).toBeLessThan(1);
  });

  it("applies mode presets to layers without touching simulation state", () => {
    const before = useSimulationStore.getState().simulationState;
    useEarthStore.getState().setVisualizationMode("coverage");
    expect(useEarthStore.getState().visualizationMode).toBe("coverage");
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.clouds).toBe(false);
    expect(useSimulationStore.getState().simulationState).toBe(before);

    useEarthStore.getState().setVisualizationMode("natural");
    expect(useInterfaceStore.getState().layerVisibility.clouds).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(false);
    expect(useSimulationStore.getState().simulationState).toBe(before);
  });

  it("persists quality preferences and validates saved settings safely", () => {
    expect(parseEarthSettings(null)).toBeNull();
    expect(parseEarthSettings({ version: 1, qualityPreference: "ultra" })).toBeNull();
    expect(
      parseEarthSettings({
        version: 1,
        qualityPreference: "high",
        cloudOpacity: 0.4,
        atmosphereIntensity: 0.5,
      }),
    ).toEqual({
      version: 1,
      qualityPreference: "high",
      cloudOpacity: 0.4,
      atmosphereIntensity: 0.5,
    });
    expect(
      parseEarthSettings({
        version: 1,
        qualityPreference: "low",
        cloudOpacity: 9,
        atmosphereIntensity: -3,
      }),
    ).toEqual({
      version: 1,
      qualityPreference: "low",
      cloudOpacity: 1,
      atmosphereIntensity: 0,
    });

    useEarthStore.getState().setQualityPreference("low");
    useEarthStore.getState().setCloudOpacity(0.25);
    useEarthStore.getState().setAtmosphereIntensity(0.9);
    const raw = window.localStorage.getItem(EARTH_SETTINGS_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = parseEarthSettings(JSON.parse(raw!) as unknown);
    expect(parsed?.qualityPreference).toBe("low");
    expect(parsed?.cloudOpacity).toBeCloseTo(0.25, 6);
    expect(parsed?.atmosphereIntensity).toBeCloseTo(0.9, 6);

    // Simulate a fresh session that loads the persisted settings.
    useEarthStore.setState({
      qualityPreference: "auto",
      effectiveQuality: "medium",
      cloudOpacity: 0.56,
      atmosphereIntensity: 0.62,
    });
    expect(useEarthStore.getState().applySavedSettings()).toBe(true);
    expect(useEarthStore.getState().qualityPreference).toBe("low");
    expect(useEarthStore.getState().effectiveQuality).toBe("low");
    expect(useEarthStore.getState().cloudOpacity).toBeCloseTo(0.25, 6);
    expect(useEarthStore.getState().atmosphereIntensity).toBeCloseTo(0.9, 6);

    window.localStorage.setItem(EARTH_SETTINGS_STORAGE_KEY, "{not json");
    expect(useEarthStore.getState().applySavedSettings()).toBe(false);
  });

  it("keeps geographic selection independent from infrastructure selection", () => {
    useInterfaceStore.getState().selectEntity({ kind: "satellite", id: "sat-1" });
    useEarthStore.getState().selectGeographicLocation({ latitudeDeg: 48.8566, longitudeDeg: 2.3522 });
    expect(useEarthStore.getState().selectedGeographicLocation).toEqual({
      latitudeDeg: 48.8566,
      longitudeDeg: 2.3522,
    });
    expect(useInterfaceStore.getState().selectedEntity).toEqual({ kind: "satellite", id: "sat-1" });

    useInterfaceStore.getState().selectEntity({ kind: "ground-station", id: "gs-1" });
    expect(useEarthStore.getState().selectedGeographicLocation?.latitudeDeg).toBeCloseTo(48.8566, 6);

    useEarthStore.getState().selectGeographicLocation({ latitudeDeg: 95, longitudeDeg: 200 });
    expect(useEarthStore.getState().selectedGeographicLocation).toEqual({
      latitudeDeg: 90,
      longitudeDeg: -160,
    });
    useEarthStore.getState().selectGeographicLocation(null);
    expect(useEarthStore.getState().selectedGeographicLocation).toBeNull();

    useEarthStore.getState().requestCameraFocus({ kind: "satellite", id: "sat-1" });
    const request = useEarthStore.getState().cameraFocusRequest;
    expect(request?.target).toEqual({ kind: "satellite", id: "sat-1" });
    const nonce = request?.nonce ?? 0;
    useEarthStore.getState().requestCameraFocus({ kind: "reset" });
    expect(useEarthStore.getState().cameraFocusRequest?.nonce).toBe(nonce + 1);
  });
});
