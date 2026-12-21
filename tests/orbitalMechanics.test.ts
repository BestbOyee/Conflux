import { describe, expect, it } from "vitest";
import {
  altitudeToOrbitalRadiusMeters,
  assertCircularOrbit,
  computeCircularOrbitSpeedMetersPerSecond,
  computeMeanMotionRadPerSecond,
  computeOrbitalPeriodSeconds,
  createConfiguredCircularOrbit,
  getCircularOrbitPlaneKey,
  isCircularOrbit,
  orbitalRadiusToAltitudeMeters,
  propagateCircularOrbit,
  propagateOrbit,
  sampleCircularOrbitEci,
  type OrbitState,
} from "@/lib/simulation/space/orbitalMechanics";
import {
  EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2,
  EARTH_MEAN_RADIUS_METERS,
  MAX_SATELLITE_ALTITUDE_METERS,
  MIN_SATELLITE_ALTITUDE_METERS,
} from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters } from "@/lib/simulation/shared/units";
import type { OrbitalElements, Vec3 } from "@/types/space";

const MU = EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2;
const DEMO_RADIUS = EARTH_MEAN_RADIUS_METERS + kmToMeters(1_200);
const EPOCH = 1_767_225_600;

function circularOrbit(overrides: Partial<OrbitalElements> = {}): OrbitalElements {
  return {
    semiMajorAxisMeters: DEMO_RADIUS,
    eccentricity: 0,
    inclinationRad: degToRad(53),
    raanRad: degToRad(15),
    argumentOfPeriapsisRad: 0,
    meanAnomalyAtEpochRad: 0,
    epochUnixSeconds: EPOCH,
    ...overrides,
  };
}

function speedOf(state: OrbitState): number {
  return Math.hypot(
    state.velocityEciMetersPerSecond.x,
    state.velocityEciMetersPerSecond.y,
    state.velocityEciMetersPerSecond.z,
  );
}

function radiusOf(position: Vec3): number {
  return Math.hypot(position.x, position.y, position.z);
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

describe("circular orbit derived quantities", () => {
  it("computes the demonstration orbit period, mean motion, and speed", () => {
    // r = 6,371 km + 1,200 km = 7,571 km.
    expect(computeOrbitalPeriodSeconds(DEMO_RADIUS)).toBeCloseTo(6556.0288, 3);
    expect(computeOrbitalPeriodSeconds(DEMO_RADIUS) / 60).toBeCloseTo(109.267, 2);
    expect(computeMeanMotionRadPerSecond(DEMO_RADIUS)).toBeCloseTo(9.583828e-4, 9);
    expect(computeCircularOrbitSpeedMetersPerSecond(DEMO_RADIUS)).toBeCloseTo(7255.9163, 3);
  });

  it("satisfies v = sqrt(mu / r) and T = 2*pi / n identically", () => {
    for (const radius of [EARTH_MEAN_RADIUS_METERS + 400_000, DEMO_RADIUS, 42_164_000_000]) {
      const n = computeMeanMotionRadPerSecond(radius);
      const expectedPeriod = (2 * Math.PI) / n;
      expect(computeOrbitalPeriodSeconds(radius)).toBeCloseTo(expectedPeriod, 6);
      expect(computeCircularOrbitSpeedMetersPerSecond(radius)).toBeCloseTo(Math.sqrt(MU / radius), 9);
    }
  });

  it("gives a geostationary-radius period close to one sidereal day", () => {
    const geostationaryRadius = 42_164_000;
    expect(computeOrbitalPeriodSeconds(geostationaryRadius)).toBeCloseTo(86_164, -1);
    expect(Math.abs(computeOrbitalPeriodSeconds(geostationaryRadius) - 86_163.57)).toBeLessThan(0.1);
  });

  it("rejects non-positive and non-finite radii", () => {
    expect(() => computeOrbitalPeriodSeconds(0)).toThrow(RangeError);
    expect(() => computeOrbitalPeriodSeconds(-1)).toThrow(RangeError);
    expect(() => computeOrbitalPeriodSeconds(Number.NaN)).toThrow(RangeError);
    expect(() => computeMeanMotionRadPerSecond(0)).toThrow(RangeError);
    expect(() => computeCircularOrbitSpeedMetersPerSecond(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("identifies circular orbits and rejects elliptical elements in the Phase 2 model", () => {
    expect(isCircularOrbit(circularOrbit())).toBe(true);
    expect(isCircularOrbit(circularOrbit({ eccentricity: 0.01 }))).toBe(false);
    expect(() => assertCircularOrbit(circularOrbit())).not.toThrow();
    expect(() => assertCircularOrbit(circularOrbit({ eccentricity: 0.01 }))).toThrow(RangeError);
    expect(() => assertCircularOrbit(circularOrbit({ eccentricity: 0.01 }))).toThrow(/Elliptical orbit propagation/);
  });
});

describe("circular orbit propagation", () => {
  it("places an equatorial satellite at (a, 0, 0) with velocity along +Y at its epoch", () => {
    const state = propagateCircularOrbit(
      circularOrbit({ inclinationRad: 0, raanRad: 0, meanAnomalyAtEpochRad: 0 }),
      EPOCH,
    );
    expect(state.positionEciMeters.x).toBeCloseTo(DEMO_RADIUS, 6);
    expect(state.positionEciMeters.y).toBeCloseTo(0, 6);
    expect(state.positionEciMeters.z).toBeCloseTo(0, 6);
    expect(state.velocityEciMetersPerSecond.x).toBeCloseTo(0, 9);
    expect(state.velocityEciMetersPerSecond.y).toBeCloseTo(Math.sqrt(MU / DEMO_RADIUS), 9);
    expect(state.velocityEciMetersPerSecond.z).toBeCloseTo(0, 9);
  });

  it("rotates the orbit plane by RAAN about +Z", () => {
    const raan = degToRad(60);
    const state = propagateCircularOrbit(
      circularOrbit({ inclinationRad: 0, raanRad: raan }),
      EPOCH,
    );
    expect(state.positionEciMeters.x).toBeCloseTo(DEMO_RADIUS * Math.cos(raan), 6);
    expect(state.positionEciMeters.y).toBeCloseTo(DEMO_RADIUS * Math.sin(raan), 6);
    expect(state.positionEciMeters.z).toBeCloseTo(0, 6);
  });

  it("inclines the orbit by inclination about +X", () => {
    const polar = circularOrbit({ inclinationRad: Math.PI / 2, raanRad: 0, meanAnomalyAtEpochRad: 0 });
    const atNode = propagateCircularOrbit(polar, EPOCH);
    expect(atNode.positionEciMeters.x).toBeCloseTo(DEMO_RADIUS, 6);
    expect(atNode.positionEciMeters.z).toBeCloseTo(0, 6);

    // A quarter period later the satellite is over the north pole.
    const quarterPeriod = computeOrbitalPeriodSeconds(DEMO_RADIUS) / 4;
    const overPole = propagateCircularOrbit(polar, EPOCH + quarterPeriod);
    // Floating-point rounding in n and T leaves sub-millimeter residuals.
    expect(Math.abs(overPole.positionEciMeters.x)).toBeLessThan(0.01);
    expect(Math.abs(overPole.positionEciMeters.y)).toBeLessThan(0.01);
    expect(overPole.positionEciMeters.z).toBeCloseTo(DEMO_RADIUS, 2);
    expect(
      Math.abs(overPole.velocityEciMetersPerSecond.x + Math.sqrt(MU / DEMO_RADIUS)),
    ).toBeLessThan(1e-5);
    expect(Math.abs(overPole.velocityEciMetersPerSecond.y)).toBeLessThan(1e-5);
    expect(Math.abs(overPole.velocityEciMetersPerSecond.z)).toBeLessThan(1e-5);
  });

  it("adds argument of periapsis and mean anomaly into the argument of latitude", () => {
    const base = circularOrbit({ inclinationRad: 0, raanRad: 0, argumentOfPeriapsisRad: 0 });
    const shifted = circularOrbit({
      inclinationRad: 0,
      raanRad: 0,
      argumentOfPeriapsisRad: degToRad(30),
      meanAnomalyAtEpochRad: degToRad(60),
    });
    const shiftedAtEpoch = propagateCircularOrbit(shifted, EPOCH);
    const baseQuarter = propagateCircularOrbit(
      base,
      EPOCH + computeOrbitalPeriodSeconds(DEMO_RADIUS) / 4,
    );
    // shifted has u = 30 deg + 60 deg = 90 deg at epoch, equal to the base
    // equatorial orbit a quarter period after its epoch.
    expect(Math.abs(shiftedAtEpoch.positionEciMeters.x - baseQuarter.positionEciMeters.x)).toBeLessThan(0.01);
    expect(shiftedAtEpoch.positionEciMeters.y).toBeCloseTo(baseQuarter.positionEciMeters.y, 2);
    expect(shiftedAtEpoch.positionEciMeters.z).toBeCloseTo(baseQuarter.positionEciMeters.z, 2);
  });

  it("preserves radius, speed, and orthogonality at all times", () => {
    const orbit = circularOrbit();
    const period = computeOrbitalPeriodSeconds(DEMO_RADIUS);
    const expectedSpeed = Math.sqrt(MU / DEMO_RADIUS);

    for (let i = 0; i < 13; i += 1) {
      const fraction = i / 13;
      const state = propagateOrbit(orbit, EPOCH + fraction * period * 3.7);
      expect(radiusOf(state.positionEciMeters)).toBeCloseTo(DEMO_RADIUS, 5);
      expect(speedOf(state)).toBeCloseTo(expectedSpeed, 8);
      expect(dot(state.positionEciMeters, state.velocityEciMetersPerSecond)).toBeCloseTo(0, 2);
    }
  });

  it("is periodic with the computed orbital period", () => {
    const orbit = circularOrbit();
    const period = computeOrbitalPeriodSeconds(DEMO_RADIUS);
    const start = propagateOrbit(orbit, EPOCH);
    const afterOne = propagateOrbit(orbit, EPOCH + period);
    const afterFive = propagateOrbit(orbit, EPOCH + 5 * period);

    for (const later of [afterOne, afterFive]) {
      // Sub-centimeter position and sub-millimeter-per-second residuals come
      // only from floating-point rounding in n and T (no integration drift).
      expect(Math.abs(later.positionEciMeters.x - start.positionEciMeters.x)).toBeLessThan(0.05);
      expect(Math.abs(later.positionEciMeters.y - start.positionEciMeters.y)).toBeLessThan(0.05);
      expect(Math.abs(later.positionEciMeters.z - start.positionEciMeters.z)).toBeLessThan(0.05);
      expect(Math.abs(later.velocityEciMetersPerSecond.x - start.velocityEciMetersPerSecond.x)).toBeLessThan(1e-5);
      expect(Math.abs(later.velocityEciMetersPerSecond.y - start.velocityEciMetersPerSecond.y)).toBeLessThan(1e-5);
      expect(Math.abs(later.velocityEciMetersPerSecond.z - start.velocityEciMetersPerSecond.z)).toBeLessThan(1e-5);
    }
  });

  it("depends only on absolute target time, not on how it was reached", () => {
    const orbit = circularOrbit();
    const target = EPOCH + 12_345;
    const direct = propagateOrbit(orbit, target);

    // Stepping the orbit forward in small increments and propagating at the
    // final time must give the identical analytic result.
    let cursor = EPOCH;
    let latest = direct;
    for (let i = 0; i < 123; i += 1) {
      cursor = Math.min(target, cursor + 100);
      latest = propagateOrbit(orbit, cursor);
    }
    latest = propagateOrbit(orbit, target);
    expect(latest).toEqual(direct);
  });

  it("rejects elliptical orbits and invalid inputs", () => {
    expect(() => propagateOrbit(circularOrbit({ eccentricity: 0.05 }), EPOCH)).toThrow(RangeError);
    expect(() => propagateCircularOrbit(circularOrbit({ eccentricity: 0.05 }), EPOCH)).toThrow(RangeError);
    expect(() => propagateOrbit(circularOrbit({ semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS }), EPOCH)).toThrow(
      RangeError,
    );
    expect(() => propagateOrbit(circularOrbit(), Number.NaN)).toThrow(RangeError);
  });
});

describe("orbital path sampling and plane keys", () => {
  it("samples a closed circular path from the propagation model", () => {
    const orbit = circularOrbit({ meanAnomalyAtEpochRad: 0.4 });
    const points = sampleCircularOrbitEci(orbit, 64);
    expect(points).toHaveLength(64);

    const epochPosition = propagateOrbit(orbit, EPOCH).positionEciMeters;
    expect(points[0]?.x).toBeCloseTo(epochPosition.x, 6);
    expect(points[0]?.y).toBeCloseTo(epochPosition.y, 6);
    expect(points[0]?.z).toBeCloseTo(epochPosition.z, 6);

    for (const point of points) {
      expect(radiusOf(point)).toBeCloseTo(DEMO_RADIUS, 5);
    }

    // Uniform spacing in time means equal angular spacing around the ring.
    const adjacent = points.map((point, index) => {
      const next = points[(index + 1) % points.length];
      if (next === undefined) {
        throw new Error("sample point missing");
      }
      return dot(point, next) / (DEMO_RADIUS * DEMO_RADIUS);
    });
    for (const cosine of adjacent) {
      expect(cosine).toBeCloseTo(Math.cos((2 * Math.PI) / 64), 9);
    }
  });

  it("rejects small or non-integer sample counts", () => {
    expect(() => sampleCircularOrbitEci(circularOrbit(), 2)).toThrow(RangeError);
    expect(() => sampleCircularOrbitEci(circularOrbit(), 10.5)).toThrow(RangeError);
  });

  it("shares a plane key for equal geometry regardless of phase", () => {
    const a = circularOrbit({ meanAnomalyAtEpochRad: 0 });
    const b = circularOrbit({ meanAnomalyAtEpochRad: 2.1, argumentOfPeriapsisRad: 0.3 });
    // Angle normalisation: negative RAAN equivalent to +2*pi.
    const c = circularOrbit({ raanRad: degToRad(15) - 2 * Math.PI });
    expect(getCircularOrbitPlaneKey(a)).toBe(getCircularOrbitPlaneKey(b));
    expect(getCircularOrbitPlaneKey(a)).toBe(getCircularOrbitPlaneKey(c));

    expect(getCircularOrbitPlaneKey(a)).not.toBe(
      getCircularOrbitPlaneKey(circularOrbit({ raanRad: degToRad(75) })),
    );
    expect(getCircularOrbitPlaneKey(a)).not.toBe(
      getCircularOrbitPlaneKey(circularOrbit({ inclinationRad: degToRad(54) })),
    );
    expect(getCircularOrbitPlaneKey(a)).not.toBe(
      getCircularOrbitPlaneKey(circularOrbit({ semiMajorAxisMeters: DEMO_RADIUS + 1 })),
    );
    expect(() => getCircularOrbitPlaneKey(circularOrbit({ eccentricity: 0.2 }))).toThrow(RangeError);
  });

  it("is deterministic for identical inputs", () => {
    const first = propagateOrbit(circularOrbit(), EPOCH + 777);
    const second = propagateOrbit(circularOrbit(), EPOCH + 777);
    expect(second).toEqual(first);
  });
});

describe("altitude conversion and orbit configuration", () => {
  it("converts altitude above the surface into orbital radius from Earth's center", () => {
    expect(altitudeToOrbitalRadiusMeters(kmToMeters(1_200))).toBe(7_571_000);
    expect(orbitalRadiusToAltitudeMeters(7_571_000)).toBe(1_200_000);
    expect(altitudeToOrbitalRadiusMeters(400_000)).toBe(EARTH_MEAN_RADIUS_METERS + 400_000);

    for (const altitudeMeters of [160_000, 550_000, 35_786_000, 100_000_000]) {
      expect(orbitalRadiusToAltitudeMeters(altitudeToOrbitalRadiusMeters(altitudeMeters))).toBeCloseTo(
        altitudeMeters,
        6,
      );
    }

    expect(() => altitudeToOrbitalRadiusMeters(0)).toThrow(RangeError);
    expect(() => altitudeToOrbitalRadiusMeters(-1)).toThrow(RangeError);
    expect(() => altitudeToOrbitalRadiusMeters(Number.NaN)).toThrow(RangeError);
    expect(() => orbitalRadiusToAltitudeMeters(EARTH_MEAN_RADIUS_METERS)).toThrow(RangeError);
    expect(() => orbitalRadiusToAltitudeMeters(EARTH_MEAN_RADIUS_METERS - 1)).toThrow(RangeError);
    expect(() => orbitalRadiusToAltitudeMeters(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("builds a validated circular orbit from edited altitude, inclination, RAAN, and phase", () => {
    const reference = circularOrbit({ argumentOfPeriapsisRad: 0.2 });
    const orbit = createConfiguredCircularOrbit(reference, {
      altitudeMeters: kmToMeters(700),
      inclinationRad: degToRad(98),
      raanRad: degToRad(-30),
      meanAnomalyAtEpochRad: degToRad(390),
    });

    expect(orbit.semiMajorAxisMeters).toBe(EARTH_MEAN_RADIUS_METERS + 700_000);
    expect(orbit.eccentricity).toBe(0);
    expect(orbit.inclinationRad).toBeCloseTo(degToRad(98), 12);
    expect(orbit.raanRad).toBeCloseTo(degToRad(330), 12);
    expect(orbit.meanAnomalyAtEpochRad).toBeCloseTo(degToRad(30), 12);
    expect(orbit.argumentOfPeriapsisRad).toBe(0.2);
    expect(orbit.epochUnixSeconds).toBe(EPOCH);

    // The new orbit has a shorter period and a different radius at a later time.
    expect(computeOrbitalPeriodSeconds(orbit.semiMajorAxisMeters)).toBeLessThan(
      computeOrbitalPeriodSeconds(reference.semiMajorAxisMeters),
    );
    const propagated = propagateOrbit(orbit, EPOCH + 100);
    expect(radiusOf(propagated.positionEciMeters)).toBeCloseTo(EARTH_MEAN_RADIUS_METERS + 700_000, 6);
    expect(propagated.positionEciMeters).not.toEqual(
      propagateOrbit(reference, EPOCH + 100).positionEciMeters,
    );
  });

  it("moves the epoch position around the same ring when only the phase changes", () => {
    const reference = circularOrbit({ meanAnomalyAtEpochRad: 0 });
    const rotated = createConfiguredCircularOrbit(reference, {
      altitudeMeters: orbitalRadiusToAltitudeMeters(reference.semiMajorAxisMeters),
      inclinationRad: reference.inclinationRad,
      raanRad: reference.raanRad,
      meanAnomalyAtEpochRad: Math.PI / 2,
    });
    const start = propagateOrbit(reference, EPOCH).positionEciMeters;
    const quarterTurn = propagateOrbit(rotated, EPOCH).positionEciMeters;
    expect(radiusOf(quarterTurn)).toBeCloseTo(DEMO_RADIUS, 6);
    expect(radiusOf(start)).toBeCloseTo(DEMO_RADIUS, 6);
    expect(dot(start, quarterTurn)).toBeLessThan(1);
    // A quarter phase advance equals a quarter orbital period of propagation.
    const quarterPeriod = computeOrbitalPeriodSeconds(DEMO_RADIUS) / 4;
    const propagatedQuarter = propagateOrbit(reference, EPOCH + quarterPeriod).positionEciMeters;
    expect(propagatedQuarter.x).toBeCloseTo(quarterTurn.x, 0);
    expect(propagatedQuarter.y).toBeCloseTo(quarterTurn.y, 0);
    expect(propagatedQuarter.z).toBeCloseTo(quarterTurn.z, 0);
  });

  it("rejects out-of-range orbit configuration values and keeps boundaries valid", () => {
    const reference = circularOrbit();
    const base = {
      altitudeMeters: kmToMeters(1_200),
      inclinationRad: degToRad(53),
      raanRad: degToRad(15),
      meanAnomalyAtEpochRad: 0,
    };

    expect(() =>
      createConfiguredCircularOrbit(reference, {
        ...base,
        altitudeMeters: MIN_SATELLITE_ALTITUDE_METERS - 1,
      }),
    ).toThrow(/Altitude/);
    expect(() =>
      createConfiguredCircularOrbit(reference, {
        ...base,
        altitudeMeters: MAX_SATELLITE_ALTITUDE_METERS + 1,
      }),
    ).toThrow(/Altitude/);
    expect(() =>
      createConfiguredCircularOrbit(reference, { ...base, inclinationRad: degToRad(-0.1) }),
    ).toThrow(/Inclination/);
    expect(() =>
      createConfiguredCircularOrbit(reference, { ...base, inclinationRad: degToRad(180.1) }),
    ).toThrow(/Inclination/);
    expect(() =>
      createConfiguredCircularOrbit(reference, { ...base, raanRad: Number.NaN }),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredCircularOrbit(reference, {
        ...base,
        meanAnomalyAtEpochRad: Number.POSITIVE_INFINITY,
      }),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredCircularOrbit(circularOrbit({ eccentricity: 0.1 }), base),
    ).toThrow(/Elliptical/);

    expect(() =>
      createConfiguredCircularOrbit(reference, {
        ...base,
        altitudeMeters: MIN_SATELLITE_ALTITUDE_METERS,
        inclinationRad: 0,
      }),
    ).not.toThrow();
    expect(() =>
      createConfiguredCircularOrbit(reference, {
        ...base,
        altitudeMeters: MAX_SATELLITE_ALTITUDE_METERS,
        inclinationRad: Math.PI,
      }),
    ).not.toThrow();
  });
});
