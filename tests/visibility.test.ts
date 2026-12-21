import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  EARTH_MEAN_RADIUS_METERS,
  EARTH_SIDEREAL_DAY_SECONDS,
} from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters } from "@/lib/simulation/shared/units";
import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import { groundStationLocalUpEci } from "@/lib/simulation/space/groundStations";
import {
  evaluateSatelliteGroundVisibility,
  evaluateSatelliteSatelliteVisibility,
  isLineOfSightBlockedByEarth,
  minimumDistanceToEarthCenterMeters,
} from "@/lib/simulation/space/visibility";
import type { GroundStation, Satellite, Vec3 } from "@/types/space";

const EPOCH = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
const R = EARTH_MEAN_RADIUS_METERS;

function makeStation(overrides: Partial<Parameters<typeof createConfiguredGroundStation>[1]> = {}): GroundStation {
  return createConfiguredGroundStation("gs-test", {
    name: "Test Station",
    latitudeRad: 0,
    longitudeRad: 0,
    altitudeMeters: 0,
    minimumElevationRad: degToRad(10),
    communicationRangeMeters: kmToMeters(2_600),
    communicationCapacityMbps: 800,
    ...overrides,
  });
}

function makeSatelliteAt(
  id: string,
  positionEciMeters: Vec3,
  overrides: Partial<Satellite> = {},
): Satellite {
  const radius = Math.hypot(positionEciMeters.x, positionEciMeters.y, positionEciMeters.z);
  return {
    id,
    name: `SAT-${id}`,
    category: "communication",
    orbit: {
      semiMajorAxisMeters: radius,
      eccentricity: 0,
      inclinationRad: 0,
      raanRad: 0,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: 0,
      epochUnixSeconds: 0,
    },
    communicationRangeMeters: kmToMeters(5_000),
    communicationCapacityMbps: 1_000,
    powerCapacityWh: 5_000,
    powerConsumptionRateWatts: 240,
    powerGenerationRateWatts: 150,
    operationalPowerThresholdWh: 500,
    status: "operational",
    currentPowerWh: 5_000,
    positionEciMeters,
    velocityEciMetersPerSecond: { x: 0, y: 0, z: 0 },
    ...overrides,
  };
}

/**
 * Place a satellite at radius `satelliteRadius` and central angle `centralAngle`
 * from an equatorial station, in the equatorial plane. Uses the station's local
 * outward vector and the eastward tangent at the evaluation time.
 */
function pointAtCentralAngle(
  station: GroundStation,
  satelliteRadiusMeters: number,
  centralAngleRad: number,
  unixSeconds: number,
): Vec3 {
  const up = groundStationLocalUpEci(station, unixSeconds);
  const east = { x: -up.y, y: up.x, z: 0 };
  return {
    x:
      satelliteRadiusMeters *
      (Math.cos(centralAngleRad) * up.x + Math.sin(centralAngleRad) * east.x),
    y:
      satelliteRadiusMeters *
      (Math.cos(centralAngleRad) * up.y + Math.sin(centralAngleRad) * east.y),
    z: 0,
  };
}

/**
 * Central angle from station sub-point that gives a requested elevation angle
 * for a spherical Earth: gamma = acos(R cos(e) / r) - e.
 */
function centralAngleForElevation(
  stationRadiusMeters: number,
  satelliteRadiusMeters: number,
  elevationRad: number,
): number {
  return (
    Math.acos((stationRadiusMeters * Math.cos(elevationRad)) / satelliteRadiusMeters) - elevationRad
  );
}

describe("satellite-to-ground visibility", () => {
  const station = makeStation();
  const satelliteRadius = R + kmToMeters(500);

  it("is visible overhead with a clear line of sight and correct geometry", () => {
    const satellite = makeSatelliteAt(
      "overhead",
      pointAtCentralAngle(station, satelliteRadius, 0, EPOCH),
    );
    const visibility = evaluateSatelliteGroundVisibility(satellite, station, EPOCH);

    expect(visibility.status).toBe("visible");
    expect(visibility.visible).toBe(true);
    expect(visibility.reason).toBeNull();
    expect(visibility.earthObstructed).toBe(false);
    expect(visibility.elevationRad).toBeCloseTo(Math.PI / 2, 6);
    expect(visibility.distanceMeters).toBeCloseTo(kmToMeters(500), 3);
  });

  it("reports a satellite below the horizon and flags Earth obstruction", () => {
    const horizonAngle = Math.acos(R / satelliteRadius);
    const satellite = makeSatelliteAt(
      "below-horizon",
      pointAtCentralAngle(station, satelliteRadius, horizonAngle + degToRad(2), EPOCH),
    );
    const visibility = evaluateSatelliteGroundVisibility(satellite, station, EPOCH);

    expect(visibility.status).toBe("below-horizon");
    expect(visibility.visible).toBe(false);
    expect(visibility.elevationRad).toBeLessThan(0);
    expect(visibility.earthObstructed).toBe(true);
    expect(visibility.reason).toMatch(/horizon/);
  });

  it("distinguishes below-minimum-elevation from below-horizon and out-of-range", () => {
    const lowElevationAngle = centralAngleForElevation(R, satelliteRadius, degToRad(5));
    const satellite = makeSatelliteAt(
      "low",
      pointAtCentralAngle(station, satelliteRadius, lowElevationAngle, EPOCH),
    );
    const visibility = evaluateSatelliteGroundVisibility(satellite, station, EPOCH);

    expect(visibility.status).toBe("below-minimum-elevation");
    expect(visibility.visible).toBe(false);
    expect(visibility.elevationRad).toBeCloseTo(degToRad(5), 4);
    expect(visibility.earthObstructed).toBe(false);
    expect(visibility.distanceMeters).toBeLessThan(station.communicationRangeMeters);
    expect(visibility.reason).toMatch(/minimum elevation/);
  });

  it("flips visibility across the minimum-elevation boundary", () => {
    const boundary = degToRad(10);
    const angleInside = centralAngleForElevation(R, satelliteRadius, boundary + degToRad(0.05));
    const angleOutside = centralAngleForElevation(R, satelliteRadius, boundary - degToRad(0.05));

    const inside = evaluateSatelliteGroundVisibility(
      makeSatelliteAt("inside", pointAtCentralAngle(station, satelliteRadius, angleInside, EPOCH)),
      station,
      EPOCH,
    );
    const outside = evaluateSatelliteGroundVisibility(
      makeSatelliteAt("outside", pointAtCentralAngle(station, satelliteRadius, angleOutside, EPOCH)),
      station,
      EPOCH,
    );

    expect(inside.status).toBe("visible");
    expect(inside.visible).toBe(true);
    expect(outside.status).toBe("below-minimum-elevation");
    expect(outside.visible).toBe(false);
  });

  it("treats the geometric horizon boundary correctly", () => {
    const horizonStation = makeStation({ minimumElevationRad: 0, communicationRangeMeters: kmToMeters(10_000) });
    const horizonAngle = Math.acos(R / satelliteRadius);
    const justAbove = evaluateSatelliteGroundVisibility(
      makeSatelliteAt(
        "above",
        pointAtCentralAngle(horizonStation, satelliteRadius, horizonAngle - degToRad(0.02), EPOCH),
      ),
      horizonStation,
      EPOCH,
    );
    const justBelow = evaluateSatelliteGroundVisibility(
      makeSatelliteAt(
        "below",
        pointAtCentralAngle(horizonStation, satelliteRadius, horizonAngle + degToRad(0.02), EPOCH),
      ),
      horizonStation,
      EPOCH,
    );

    expect(justAbove.status).toBe("visible");
    expect(justAbove.visible).toBe(true);
    expect(justAbove.elevationRad).toBeGreaterThan(0);
    expect(justBelow.status).toBe("below-horizon");
    expect(justBelow.visible).toBe(false);
    expect(justBelow.elevationRad).toBeLessThan(0);
  });

  it("rejects a geometrically visible satellite that is beyond station range", () => {
    const shortRangeStation = makeStation({ communicationRangeMeters: kmToMeters(100) });
    const satellite = makeSatelliteAt(
      "far",
      pointAtCentralAngle(shortRangeStation, satelliteRadius, 0, EPOCH),
    );
    const visibility = evaluateSatelliteGroundVisibility(satellite, shortRangeStation, EPOCH);

    expect(visibility.status).toBe("out-of-range");
    expect(visibility.visible).toBe(false);
    expect(visibility.elevationRad).toBeCloseTo(Math.PI / 2, 6);
    expect(visibility.earthObstructed).toBe(false);
    expect(visibility.distanceMeters).toBeCloseTo(kmToMeters(500), 3);
  });

  it("applies the smaller of station and satellite range limits", () => {
    const satellite = makeSatelliteAt(
      "short-sat-range",
      pointAtCentralAngle(station, satelliteRadius, 0, EPOCH),
      { communicationRangeMeters: kmToMeters(100) },
    );
    const visibility = evaluateSatelliteGroundVisibility(satellite, station, EPOCH);
    expect(visibility.status).toBe("out-of-range");
    expect(visibility.visible).toBe(false);
  });

  it("returns offline statuses when the station or satellite is disabled", () => {
    const satellite = makeSatelliteAt(
      "overhead",
      pointAtCentralAngle(station, satelliteRadius, 0, EPOCH),
    );
    const offlineStation = { ...station, status: "offline" as const };
    const stationVisibility = evaluateSatelliteGroundVisibility(satellite, offlineStation, EPOCH);
    expect(stationVisibility.status).toBe("ground-station-offline");
    expect(stationVisibility.visible).toBe(false);
    expect(stationVisibility.reason).toMatch(/offline/);

    const offlineSatellite = { ...satellite, status: "offline" as const };
    const satelliteVisibility = evaluateSatelliteGroundVisibility(offlineSatellite, station, EPOCH);
    expect(satelliteVisibility.status).toBe("satellite-offline");
    expect(satelliteVisibility.visible).toBe(false);
    expect(satelliteVisibility.reason).toMatch(/offline/);
  });

  it("accounts for station elevation and protects against invalid positions", () => {
    const elevatedStation = makeStation({ altitudeMeters: 5_000 });
    const satellite = makeSatelliteAt(
      "elevated",
      pointAtCentralAngle(elevatedStation, R + 5_000 + kmToMeters(500), 0, EPOCH),
    );
    const visibility = evaluateSatelliteGroundVisibility(satellite, elevatedStation, EPOCH);
    expect(visibility.status).toBe("visible");
    expect(visibility.distanceMeters).toBeCloseTo(kmToMeters(500), 2);

    const invalid = evaluateSatelliteGroundVisibility(
      makeSatelliteAt("invalid", { x: Number.NaN, y: 0, z: 0 }),
      station,
      EPOCH,
    );
    expect(invalid.status).toBe("invalid-position");
    expect(invalid.visible).toBe(false);
  });

  it("changes visibility when Earth rotation carries the station under a fixed satellite", () => {
    const fixedSatellite = makeSatelliteAt(
      "fixed",
      pointAtCentralAngle(station, satelliteRadius, 0, EPOCH),
    );
    const visibleAtEpoch = evaluateSatelliteGroundVisibility(fixedSatellite, station, EPOCH);
    expect(visibleAtEpoch.status).toBe("visible");

    const later = EPOCH + EARTH_SIDEREAL_DAY_SECONDS / 2;
    const hiddenLater = evaluateSatelliteGroundVisibility(fixedSatellite, station, later);
    expect(hiddenLater.visible).toBe(false);
    expect(hiddenLater.status).toBe("below-horizon");
    expect(hiddenLater.earthObstructed).toBe(true);
  });
});

describe("Earth obstruction geometry", () => {
  it("blocks the segment when the closest approach is inside the Earth", () => {
    const radius = R + kmToMeters(500);
    const nearSide = { x: radius, y: 0, z: 0 };
    const farSide = { x: -radius, y: 0, z: 0 };
    expect(minimumDistanceToEarthCenterMeters(nearSide, farSide)).toBeCloseTo(0, 6);
    expect(isLineOfSightBlockedByEarth(nearSide, farSide)).toBe(true);
  });

  it("does not block two points with a clear path on the same side", () => {
    const radius = R + kmToMeters(500);
    const a = { x: radius, y: 0, z: 0 };
    const b = { x: radius * Math.cos(degToRad(5)), y: radius * Math.sin(degToRad(5)), z: 0 };
    expect(minimumDistanceToEarthCenterMeters(a, b)).toBeGreaterThan(R);
    expect(isLineOfSightBlockedByEarth(a, b)).toBe(false);
  });

  it("treats a tangential segment at the surface as clear", () => {
    const atSurface = { x: R, y: 0, z: 0 };
    const tangent = { x: R, y: 500_000, z: 0 };
    expect(minimumDistanceToEarthCenterMeters(atSurface, tangent)).toBeCloseTo(R, 6);
    expect(isLineOfSightBlockedByEarth(atSurface, tangent)).toBe(false);
  });
});

describe("satellite-to-satellite visibility", () => {
  const radius = R + kmToMeters(500);

  function satOnRadius(id: string, angleDeg: number, overrides: Partial<Satellite> = {}): Satellite {
    const angle = degToRad(angleDeg);
    return makeSatelliteAt(
      id,
      { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z: 0 },
      overrides,
    );
  }

  it("allows a link with clear line of sight and sufficient range", () => {
    const first = satOnRadius("a", 0);
    const second = satOnRadius("b", 5);
    const visibility = evaluateSatelliteSatelliteVisibility(first, second);

    expect(visibility.status).toBe("visible");
    expect(visibility.visible).toBe(true);
    expect(visibility.earthObstructed).toBe(false);
    expect(visibility.elevationRad).toBeNull();
    expect(visibility.distanceMeters).toBeGreaterThan(0);
    expect(visibility.distanceMeters).toBeLessThan(first.communicationRangeMeters);
  });

  it("rejects an Earth-obstructed path even when range is sufficient", () => {
    const first = satOnRadius("a", 0, { communicationRangeMeters: kmToMeters(20_000) });
    const second = satOnRadius("b", 180, { communicationRangeMeters: kmToMeters(20_000) });
    const visibility = evaluateSatelliteSatelliteVisibility(first, second);

    expect(visibility.status).toBe("earth-obstructed");
    expect(visibility.visible).toBe(false);
    expect(visibility.earthObstructed).toBe(true);
    expect(visibility.distanceMeters).toBeCloseTo(2 * radius, 3);
  });

  it("rejects a path beyond the smaller satellite range", () => {
    const first = satOnRadius("a", 0, { communicationRangeMeters: kmToMeters(100) });
    const second = satOnRadius("b", 5, { communicationRangeMeters: kmToMeters(5_000) });
    const distance = evaluateSatelliteSatelliteVisibility(first, second).distanceMeters;
    expect(distance).toBeGreaterThan(kmToMeters(100));

    const visibility = evaluateSatelliteSatelliteVisibility(first, second);
    expect(visibility.status).toBe("out-of-range");
    expect(visibility.visible).toBe(false);
    expect(visibility.earthObstructed).toBe(false);
  });

  it("rejects a link when either satellite is offline", () => {
    const first = satOnRadius("a", 0);
    const second = satOnRadius("b", 5, { status: "offline" });
    const visibility = evaluateSatelliteSatelliteVisibility(first, second);

    expect(visibility.status).toBe("satellite-offline");
    expect(visibility.visible).toBe(false);
    expect(visibility.reason).toMatch(/offline/);
  });

  it("rejects invalid satellite positions", () => {
    const first = satOnRadius("a", 0);
    const invalid = makeSatelliteAt("bad", { x: Number.POSITIVE_INFINITY, y: 0, z: 0 });
    expect(evaluateSatelliteSatelliteVisibility(first, invalid).status).toBe("invalid-position");
  });
});
