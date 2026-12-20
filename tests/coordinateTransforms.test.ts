import { describe, expect, it } from "vitest";
import {
  ecefToEci,
  ecefToGeodetic,
  eciToEcef,
  eciToGeodetic,
  eciToScene,
  geodeticToEcef,
  geodeticToEci,
  gmstRadFromUnixSeconds,
  type GeodeticCoordinates,
} from "@/lib/simulation/space/coordinateTransforms";
import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  EARTH_MEAN_RADIUS_METERS,
  EARTH_ROTATION_RATE_RAD_PER_SECOND,
  EARTH_SIDEREAL_DAY_SECONDS,
  GMST_DEGREES_AT_J2000,
  J2000_UNIX_SECONDS,
  SCENE_EARTH_RADIUS,
} from "@/lib/simulation/shared/constants";
import {
  degToRad,
  kmToMeters,
  normalizeAngleRad,
  radToDeg,
  wrapLongitudeRad,
} from "@/lib/simulation/shared/units";
import type { Vec3 } from "@/types/space";

function geodeticDegrees(latitudeDeg: number, longitudeDeg: number, altitudeMeters: number): GeodeticCoordinates {
  return {
    latitudeRad: degToRad(latitudeDeg),
    longitudeRad: degToRad(longitudeDeg),
    altitudeMeters,
  };
}

/** Shortest signed angular difference in [-pi, pi). */
function angularDifference(a: number, b: number): number {
  return normalizeAngleRad(a - b + Math.PI) - Math.PI;
}

describe("unit helpers", () => {
  it("converts degrees and radians in both directions", () => {
    expect(degToRad(180)).toBeCloseTo(Math.PI, 15);
    expect(degToRad(-90)).toBeCloseTo(-Math.PI / 2, 15);
    expect(radToDeg(Math.PI)).toBeCloseTo(180, 12);
    expect(radToDeg(Math.PI / 6)).toBeCloseTo(30, 12);
  });

  it("converts kilometers and meters in both directions", () => {
    expect(kmToMeters(1)).toBe(1_000);
    expect(kmToMeters(35786)).toBe(35_786_000);
  });

  it("normalizes angles to [0, 2*pi) and longitudes to [-pi, pi)", () => {
    expect(normalizeAngleRad(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2, 12);
    expect(normalizeAngleRad((5 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2, 12);
    expect(normalizeAngleRad(0)).toBe(0);

    expect(wrapLongitudeRad(degToRad(190))).toBeCloseTo(degToRad(-170), 12);
    expect(wrapLongitudeRad(degToRad(-190))).toBeCloseTo(degToRad(170), 12);
    expect(wrapLongitudeRad(Math.PI)).toBeCloseTo(-Math.PI, 12);
  });
});

describe("geodetic to ECEF and back", () => {
  const R = EARTH_MEAN_RADIUS_METERS;

  it("places cardinal surface points on the documented ECEF axes", () => {
    const equatorGreenwich = geodeticToEcef({ latitudeRad: 0, longitudeRad: 0, altitudeMeters: 0 });
    expect(equatorGreenwich.x).toBeCloseTo(R, 6);
    expect(equatorGreenwich.y).toBeCloseTo(0, 6);
    expect(equatorGreenwich.z).toBeCloseTo(0, 6);

    const equatorEast90 = geodeticToEcef({ latitudeRad: 0, longitudeRad: Math.PI / 2, altitudeMeters: 0 });
    expect(equatorEast90.x).toBeCloseTo(0, 6);
    expect(equatorEast90.y).toBeCloseTo(R, 6);
    expect(equatorEast90.z).toBeCloseTo(0, 6);

    const northPole = geodeticToEcef({ latitudeRad: Math.PI / 2, longitudeRad: 0.7, altitudeMeters: 0 });
    expect(northPole.x).toBeCloseTo(0, 6);
    expect(northPole.y).toBeCloseTo(0, 6);
    expect(northPole.z).toBeCloseTo(R, 6);

    const southPole = geodeticToEcef({ latitudeRad: -Math.PI / 2, longitudeRad: -2.1, altitudeMeters: 0 });
    expect(southPole.z).toBeCloseTo(-R, 6);
  });

  it("adds altitude along the local radial direction", () => {
    const altitudeMeters = kmToMeters(500);
    const point = geodeticToEcef({ latitudeRad: 0, longitudeRad: 0, altitudeMeters });
    expect(point.x).toBeCloseTo(R + altitudeMeters, 6);

    const pole = geodeticToEcef({ latitudeRad: Math.PI / 2, longitudeRad: 0, altitudeMeters });
    expect(Math.hypot(pole.x, pole.y, pole.z)).toBeCloseTo(R + altitudeMeters, 6);
  });

  it("round-trips geodetic coordinates across latitudes, longitudes, and altitudes", () => {
    const samples: GeodeticCoordinates[] = [
      geodeticDegrees(40.7128, -74.006, 10),
      geodeticDegrees(-33.8688, 151.2093, 58),
      geodeticDegrees(78.2232, 15.6469, 0),
      geodeticDegrees(-54.8019, -68.303, 0),
      geodeticDegrees(0, 179.9, 1_000),
      geodeticDegrees(51.5074, -0.1278, kmToMeters(550)),
    ];

    for (const sample of samples) {
      const ecef = geodeticToEcef(sample);
      const result = ecefToGeodetic(ecef);
      expect(result.latitudeRad).toBeCloseTo(sample.latitudeRad, 11);
      expect(angularDifference(result.longitudeRad, sample.longitudeRad)).toBeCloseTo(0, 11);
      expect(result.altitudeMeters).toBeCloseTo(sample.altitudeMeters, 6);
    }
  });

  it("rejects inputs outside the spherical model", () => {
    expect(() => geodeticToEcef({ latitudeRad: Math.PI / 2 + 0.01, longitudeRad: 0, altitudeMeters: 0 })).toThrow(
      RangeError,
    );
    expect(() => geodeticToEcef({ latitudeRad: -Math.PI / 2 - 0.01, longitudeRad: 0, altitudeMeters: 0 })).toThrow(
      RangeError,
    );
    expect(() =>
      geodeticToEcef({ latitudeRad: 0, longitudeRad: 0, altitudeMeters: -EARTH_MEAN_RADIUS_METERS }),
    ).toThrow(RangeError);
    expect(() => geodeticToEcef({ latitudeRad: 0, longitudeRad: 0, altitudeMeters: Number.NaN })).toThrow(
      RangeError,
    );
    expect(() => ecefToGeodetic({ x: 0, y: 0, z: 0 })).toThrow(RangeError);
  });
});

describe("GMST and Earth rotation", () => {
  it("matches the IAU 1982 value at J2000.0", () => {
    expect(gmstRadFromUnixSeconds(J2000_UNIX_SECONDS)).toBeCloseTo(degToRad(GMST_DEGREES_AT_J2000), 12);
  });

  it("advances at the documented sidereal rate", () => {
    const t0 = J2000_UNIX_SECONDS + 12_345.678;
    const delta = angularDifference(gmstRadFromUnixSeconds(t0 + 1), gmstRadFromUnixSeconds(t0));
    expect(delta).toBeCloseTo(EARTH_ROTATION_RATE_RAD_PER_SECOND, 9);
  });

  it("returns to the same angle after one sidereal day", () => {
    const t0 = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
    const afterOneDay = gmstRadFromUnixSeconds(t0 + EARTH_SIDEREAL_DAY_SECONDS);
    expect(angularDifference(afterOneDay, gmstRadFromUnixSeconds(t0))).toBeCloseTo(0, 8);
    expect(EARTH_SIDEREAL_DAY_SECONDS).toBeCloseTo(86_164.0905, 3);
  });

  it("always returns an angle in [0, 2*pi)", () => {
    for (const unixSeconds of [-1e9, 0, J2000_UNIX_SECONDS, 1_767_225_600, 4_102_444_800]) {
      const gmst = gmstRadFromUnixSeconds(unixSeconds);
      expect(gmst).toBeGreaterThanOrEqual(0);
      expect(gmst).toBeLessThan(2 * Math.PI);
    }
  });
});

describe("ECI and ECEF rotation", () => {
  const R = EARTH_MEAN_RADIUS_METERS;

  it("rotates an ECEF vector about +Z by GMST to ECI", () => {
    const theta = degToRad(GMST_DEGREES_AT_J2000);
    const eci = ecefToEci({ x: 1_000, y: 0, z: 250 }, J2000_UNIX_SECONDS);
    expect(eci.x).toBeCloseTo(1_000 * Math.cos(theta), 9);
    expect(eci.y).toBeCloseTo(1_000 * Math.sin(theta), 9);
    expect(eci.z).toBeCloseTo(250, 9);
  });

  it("maps the Greenwich surface point onto the ECI equatorial plane", () => {
    const theta = degToRad(GMST_DEGREES_AT_J2000);
    const eci = geodeticToEci({ latitudeRad: 0, longitudeRad: 0, altitudeMeters: 0 }, J2000_UNIX_SECONDS);
    expect(eci.x).toBeCloseTo(R * Math.cos(theta), 6);
    expect(eci.y).toBeCloseTo(R * Math.sin(theta), 6);
    expect(eci.z).toBeCloseTo(0, 6);
  });

  it("round-trips ECI <-> ECEF and preserves vector length", () => {
    const sample: Vec3 = { x: 4_200_000, y: -5_100_000, z: 2_800_000 };
    const unixSeconds = 1_800_000_000;
    const length = Math.hypot(sample.x, sample.y, sample.z);

    const eci = ecefToEci(sample, unixSeconds);
    expect(Math.hypot(eci.x, eci.y, eci.z)).toBeCloseTo(length, 6);

    const backToEcef = eciToEcef(eci, unixSeconds);
    expect(backToEcef.x).toBeCloseTo(sample.x, 6);
    expect(backToEcef.y).toBeCloseTo(sample.y, 6);
    expect(backToEcef.z).toBeCloseTo(sample.z, 6);

    const backToEci = ecefToEci(eciToEcef(eci, unixSeconds), unixSeconds);
    expect(backToEci.x).toBeCloseTo(eci.x, 6);
    expect(backToEci.y).toBeCloseTo(eci.y, 6);
    expect(backToEci.z).toBeCloseTo(eci.z, 6);
  });

  it("leaves the z axis unchanged by the Earth rotation", () => {
    const ecef = { x: 0, y: 0, z: R + 500_000 };
    const eci = ecefToEci(ecef, 1_767_225_600);
    expect(eci.x).toBeCloseTo(0, 6);
    expect(eci.y).toBeCloseTo(0, 6);
    expect(eci.z).toBeCloseTo(R + 500_000, 6);
  });
});

describe("ECI to geodetic (sub-satellite point)", () => {
  it("round-trips geodetic -> ECI -> geodetic at simulated times", () => {
    const samples: GeodeticCoordinates[] = [
      geodeticDegrees(0, 0, 0),
      geodeticDegrees(40.7128, -74.006, 10),
      geodeticDegrees(-33.8688, 151.2093, 58),
      geodeticDegrees(51.5074, -0.1278, kmToMeters(1_200)),
      geodeticDegrees(-54.8019, -68.303, kmToMeters(550)),
      geodeticDegrees(0, 179.9, 1_000),
    ];
    const times = [J2000_UNIX_SECONDS, DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS, 1_800_000_000];

    for (const unixSeconds of times) {
      for (const sample of samples) {
        const eci = geodeticToEci(sample, unixSeconds);
        const result = eciToGeodetic(eci, unixSeconds);
        expect(result.latitudeRad).toBeCloseTo(sample.latitudeRad, 10);
        expect(angularDifference(result.longitudeRad, sample.longitudeRad)).toBeCloseTo(0, 10);
        expect(result.altitudeMeters).toBeCloseTo(sample.altitudeMeters, 5);
      }
    }
  });

  it("returns altitude above the spherical Earth for a 1,200 km satellite", () => {
    const altitudeMeters = kmToMeters(1_200);
    const unixSeconds = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS + 1_234;
    const eci = geodeticToEci(
      { latitudeRad: degToRad(12.5), longitudeRad: degToRad(-45.25), altitudeMeters },
      unixSeconds,
    );
    const result = eciToGeodetic(eci, unixSeconds);
    expect(result.altitudeMeters).toBeCloseTo(altitudeMeters, 3);
    expect(result.latitudeRad).toBeCloseTo(degToRad(12.5), 11);
    expect(angularDifference(result.longitudeRad, degToRad(-45.25))).toBeCloseTo(0, 11);
  });

  it("returns longitude 0 at the poles", () => {
    const unixSeconds = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
    const north = geodeticToEci({ latitudeRad: Math.PI / 2, longitudeRad: 1.2, altitudeMeters: 0 }, unixSeconds);
    const result = eciToGeodetic(north, unixSeconds);
    expect(result.latitudeRad).toBeCloseTo(Math.PI / 2, 11);
    expect(result.longitudeRad).toBeCloseTo(0, 11);
    expect(result.altitudeMeters).toBeCloseTo(0, 5);
  });

  it("changes sub-satellite longitude as the Earth rotates", () => {
    const eci = { x: EARTH_MEAN_RADIUS_METERS + 500_000, y: 0, z: 0 };
    const first = eciToGeodetic(eci, J2000_UNIX_SECONDS);
    const later = eciToGeodetic(eci, J2000_UNIX_SECONDS + EARTH_SIDEREAL_DAY_SECONDS);
    expect(later.latitudeRad).toBeCloseTo(0, 10);
    // A sidereal day of Earth rotation brings the same longitude back to the point.
    expect(angularDifference(later.longitudeRad, first.longitudeRad)).toBeCloseTo(0, 6);
    expect(later.altitudeMeters).toBeCloseTo(500_000, 3);
  });

  it("rejects invalid ECI vectors", () => {
    expect(() => eciToGeodetic({ x: Number.NaN, y: 0, z: 0 }, J2000_UNIX_SECONDS)).toThrow(RangeError);
    expect(() => eciToGeodetic({ x: 0, y: 0, z: 0 }, Number.NaN)).toThrow(RangeError);
  });
});

describe("scene coordinates (Three.js Y-up)", () => {
  const R = EARTH_MEAN_RADIUS_METERS;

  it("maps ECI axes to scene axes as documented", () => {
    const east = eciToScene({ x: R, y: 0, z: 0 });
    expect(east.x).toBeCloseTo(1, 12);
    expect(east.y).toBeCloseTo(0, 12);
    expect(east.z).toBeCloseTo(0, 12);

    const north = eciToScene({ x: 0, y: 0, z: R });
    expect(north.x).toBeCloseTo(0, 12);
    expect(north.y).toBeCloseTo(1, 12);
    expect(north.z).toBeCloseTo(0, 12);

    const yAxis = eciToScene({ x: 0, y: R, z: 0 });
    expect(yAxis.x).toBeCloseTo(0, 12);
    expect(yAxis.y).toBeCloseTo(0, 12);
    expect(yAxis.z).toBeCloseTo(-1, 12);
  });

  it("is a right-handed rotation (preserves length and handedness)", () => {
    const eci = { x: 3_000_000, y: 4_000_000, z: 5_000_000 };
    const scene = eciToScene(eci);
    const expectedLength = Math.hypot(eci.x, eci.y, eci.z) / R;
    expect(Math.hypot(scene.x, scene.y, scene.z)).toBeCloseTo(expectedLength, 12);

    // Cross product of mapped +X and mapped +Y ECI axes must equal mapped +Z.
    const mappedX = eciToScene({ x: R, y: 0, z: 0 });
    const mappedY = eciToScene({ x: 0, y: R, z: 0 });
    const mappedZ = eciToScene({ x: 0, y: 0, z: R });
    const cross = {
      x: mappedX.y * mappedY.z - mappedX.z * mappedY.y,
      y: mappedX.z * mappedY.x - mappedX.x * mappedY.z,
      z: mappedX.x * mappedY.y - mappedX.y * mappedY.x,
    };
    expect(cross.x).toBeCloseTo(mappedZ.x, 12);
    expect(cross.y).toBeCloseTo(mappedZ.y, 12);
    expect(cross.z).toBeCloseTo(mappedZ.z, 12);
  });

  it("scales to a custom scene Earth radius", () => {
    const scene = eciToScene({ x: R, y: 0, z: 0 }, 2);
    expect(scene.x).toBeCloseTo(2, 12);
    expect(() => eciToScene({ x: R, y: 0, z: 0 }, 0)).toThrow(RangeError);
  });

  it("matches the Earth mesh rotation used by the renderer (GMST about scene +Y)", () => {
    // Earth.tsx rotates the Earth-fixed group about scene +Y by GMST. A point at
    // longitude 0 (local +X) must land on the same scene position as the
    // geodetic -> ECEF -> ECI -> scene transform chain.
    const times = [J2000_UNIX_SECONDS, DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS, 1_800_000_000, 2_000_000_000];

    for (const unixSeconds of times) {
      const gmst = gmstRadFromUnixSeconds(unixSeconds);

      const greenwichScene = eciToScene(
        geodeticToEci({ latitudeRad: 0, longitudeRad: 0, altitudeMeters: 0 }, unixSeconds),
      );
      expect(greenwichScene.x).toBeCloseTo(SCENE_EARTH_RADIUS * Math.cos(gmst), 12);
      expect(greenwichScene.y).toBeCloseTo(0, 12);
      expect(greenwichScene.z).toBeCloseTo(-SCENE_EARTH_RADIUS * Math.sin(gmst), 12);

      // A point at 90 degrees east is local -Z on the sphere; rotating it about
      // +Y by GMST gives (-sin(gmst), 0, -cos(gmst)).
      const east90Scene = eciToScene(
        geodeticToEci({ latitudeRad: 0, longitudeRad: Math.PI / 2, altitudeMeters: 0 }, unixSeconds),
      );
      expect(east90Scene.x).toBeCloseTo(-SCENE_EARTH_RADIUS * Math.sin(gmst), 12);
      expect(east90Scene.y).toBeCloseTo(0, 12);
      expect(east90Scene.z).toBeCloseTo(-SCENE_EARTH_RADIUS * Math.cos(gmst), 12);
    }
  });
});
