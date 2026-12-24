/**
 * SGP4 propagation isolated behind one interface.
 *
 * Implementation: `satellite.js` 6.0.2 (maintained JavaScript/TypeScript port
 * of Vallado's SGP4/SDP4). This module is the only place the application calls
 * satellite.js for propagation.
 *
 * - OMM JSON records use `json2satrec` (with epoch microsecond precision).
 * - TLE records use `twoline2satrec`.
 * - Output is TEME position (km) and velocity (km/s). Conversion to CONFLUX
 *   frames happens in `CoordinateTransform.ts`.
 * - Propagation is calculated, never a direct tracking measurement.
 */

import { json2satrec, sgp4, twoline2satrec, SatRecError, type OMMJsonObject, type SatRec } from "satellite.js";
import type { GpElements } from "@/types/realWorld";
import type { Vec3 } from "@/types/space";
import { FRESHNESS_THRESHOLDS } from "@/lib/real-world/provenance/DataFreshness";

export type SGP4ErrorCode =
  | "invalid-elements"
  | "expired-elements"
  | "invalid-time"
  | "satrec-initialization"
  | "propagation-error";

export class SGP4PropagationError extends Error {
  readonly code: SGP4ErrorCode;
  readonly noradCatalogId: number | null;
  readonly detail: string | null;

  constructor(code: SGP4ErrorCode, message: string, options: { noradCatalogId?: number; detail?: string } = {}) {
    super(message);
    this.name = "SGP4PropagationError";
    this.code = code;
    this.noradCatalogId = options.noradCatalogId ?? null;
    this.detail = options.detail ?? null;
  }
}

export interface SGP4State {
  positionTemeKm: Vec3;
  velocityTemeKmPerSecond: Vec3;
  frame: "TEME";
  model: "SGP4";
  minutesSinceEpoch: number;
}

export interface SGP4PropagationOptions {
  /** Skip the 30-day expiry check. Used only by reference-vector tests. */
  skipExpiryCheck?: boolean;
}

export const SGP4_IMPLEMENTATION = {
  library: "satellite.js",
  version: "6.0.2",
  algorithm: "SGP4/SDP4 (Vallado)",
  referenceFrame: "TEME",
  gravityModel: "WGS-84 constants inside satellite.js",
  validity:
    "Use near the element epoch. CONFLUX warns after 7 days and rejects records older than 30 days for normal propagation; earlier times within the SGP4 model are supported.",
} as const;

const MAX_CACHE_ENTRIES = 512;

function toFiniteNumber(value: number | null | undefined, label: string, norad: number): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    throw new SGP4PropagationError("invalid-elements", `Invalid or missing ${label} for NORAD ${norad}.`, {
      noradCatalogId: norad,
    });
  }
  return value;
}

/** Build the OMM object expected by satellite.js from typed elements. */
export function toOmmJsonObject(elements: GpElements): OMMJsonObject {
  const norad = elements.noradCatalogId;
  return {
    OBJECT_NAME: elements.objectName,
    OBJECT_ID: elements.internationalDesignator ?? "",
    EPOCH: elements.epochIso,
    MEAN_MOTION: toFiniteNumber(elements.meanMotionRevPerDay, "MEAN_MOTION", norad),
    ECCENTRICITY: toFiniteNumber(elements.eccentricity, "ECCENTRICITY", norad),
    INCLINATION: toFiniteNumber(elements.inclinationDeg, "INCLINATION", norad),
    RA_OF_ASC_NODE: toFiniteNumber(elements.raanDeg, "RA_OF_ASC_NODE", norad),
    ARG_OF_PERICENTER: toFiniteNumber(elements.argumentOfPeriapsisDeg, "ARG_OF_PERICENTER", norad),
    MEAN_ANOMALY: toFiniteNumber(elements.meanAnomalyDeg, "MEAN_ANOMALY", norad),
    EPHEMERIS_TYPE: 0,
    NORAD_CAT_ID: norad,
    ELEMENT_SET_NO: elements.elementSetNumber ?? 0,
    REV_AT_EPOCH: elements.revolutionAtEpoch ?? 0,
    BSTAR: elements.bstar ?? 0,
    MEAN_MOTION_DOT: elements.meanMotionDot ?? 0,
    MEAN_MOTION_DDOT: elements.meanMotionDdot ?? 0,
  };
}

function describeSatRecError(code: SatRecError | number): string {
  switch (code) {
    case SatRecError.MeanEccentricityOutOfRange:
      return "mean eccentricity is out of range";
    case SatRecError.MeanMotionBelowZero:
      return "mean motion has fallen below zero";
    case SatRecError.PerturbedEccentricityOutOfRange:
      return "perturbed eccentricity is out of range";
    case SatRecError.SemiLatusRectumBelowZero:
      return "orbit semi-latus rectum has fallen below zero";
    case SatRecError.Decayed:
      return "object has decayed (propagated position is below the Earth's surface)";
    case SatRecError.None:
      return "none";
    default:
      return `SGP4 error code ${String(code)}`;
  }
}

function validateElementsForSatrec(elements: GpElements): void {
  const norad = elements.noradCatalogId;
  if (!Number.isInteger(norad) || norad <= 0) {
    throw new SGP4PropagationError("invalid-elements", "NORAD catalog id must be a positive integer.", {
      noradCatalogId: norad,
    });
  }
  if (elements.ephemerisType !== null && elements.ephemerisType !== 0) {
    throw new SGP4PropagationError(
      "invalid-elements",
      `NORAD ${norad} uses ephemeris type ${elements.ephemerisType}; only SGP4 (type 0) can be propagated.`,
      { noradCatalogId: norad },
    );
  }
  if (!Number.isFinite(elements.epochUnixSeconds)) {
    throw new SGP4PropagationError("invalid-elements", `NORAD ${norad} has an invalid epoch.`, {
      noradCatalogId: norad,
    });
  }
  toFiniteNumber(elements.meanMotionRevPerDay, "mean motion", norad);
  if (elements.meanMotionRevPerDay <= 0) {
    throw new SGP4PropagationError("invalid-elements", `NORAD ${norad} mean motion must be positive.`, {
      noradCatalogId: norad,
    });
  }
  const eccentricity = toFiniteNumber(elements.eccentricity, "eccentricity", norad);
  if (eccentricity < 0 || eccentricity >= 1) {
    throw new SGP4PropagationError("invalid-elements", `NORAD ${norad} eccentricity must be in [0, 1).`, {
      noradCatalogId: norad,
    });
  }
  const inclination = toFiniteNumber(elements.inclinationDeg, "inclination", norad);
  if (inclination < 0 || inclination > 180) {
    throw new SGP4PropagationError("invalid-elements", `NORAD ${norad} inclination must be in [0, 180] degrees.`, {
      noradCatalogId: norad,
    });
  }
}

export class SGP4Propagator {
  private readonly satrecCache = new Map<string, SatRec>();

  private cacheKey(elements: GpElements): string {
    const tlePart =
      elements.sourceFormat === "tle" && elements.tleLine1 !== undefined && elements.tleLine2 !== undefined
        ? `${elements.tleLine1}|${elements.tleLine2}`
        : "";
    return [
      elements.noradCatalogId,
      elements.epochIso,
      elements.meanMotionRevPerDay,
      elements.eccentricity,
      elements.inclinationDeg,
      elements.raanDeg,
      elements.argumentOfPeriapsisDeg,
      elements.meanAnomalyDeg,
      elements.bstar ?? 0,
      elements.meanMotionDot ?? 0,
      elements.meanMotionDdot ?? 0,
      tlePart,
    ].join("|");
  }

  private getSatRec(elements: GpElements): SatRec {
    validateElementsForSatrec(elements);
    const key = this.cacheKey(elements);
    const cached = this.satrecCache.get(key);
    if (cached !== undefined) return cached;

    let satrec: SatRec;
    try {
      if (elements.sourceFormat === "tle" && elements.tleLine1 !== undefined && elements.tleLine2 !== undefined) {
        satrec = twoline2satrec(elements.tleLine1, elements.tleLine2);
      } else {
        satrec = json2satrec(toOmmJsonObject(elements), "i");
      }
    } catch (error) {
      throw new SGP4PropagationError(
        "satrec-initialization",
        `SGP4 could not initialize NORAD ${elements.noradCatalogId}: ${error instanceof Error ? error.message : "unknown error"}.`,
        { noradCatalogId: elements.noradCatalogId },
      );
    }
    if (elements.sourceFormat === "tle" && satrec.error !== SatRecError.None) {
      throw new SGP4PropagationError(
        "satrec-initialization",
        `SGP4 rejected TLE for NORAD ${elements.noradCatalogId}: ${describeSatRecError(satrec.error)}.`,
        { noradCatalogId: elements.noradCatalogId, detail: describeSatRecError(satrec.error) },
      );
    }
    if (this.satrecCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.satrecCache.keys().next().value;
      if (oldestKey !== undefined) this.satrecCache.delete(oldestKey);
    }
    this.satrecCache.set(key, satrec);
    return satrec;
  }

  /**
   * Propagate to a time expressed as minutes since the element epoch. Used by
   * reference-vector tests and internally by `propagateAtUnixSeconds`.
   */
  propagateAtMinutesSinceEpoch(
    elements: GpElements,
    minutesSinceEpoch: number,
    options: SGP4PropagationOptions = {},
  ): SGP4State {
    if (!Number.isFinite(minutesSinceEpoch)) {
      throw new SGP4PropagationError("invalid-time", "Requested propagation time is not finite.", {
        noradCatalogId: elements.noradCatalogId,
      });
    }
    if (!options.skipExpiryCheck) {
      const ageSeconds = minutesSinceEpoch * 60;
      if (ageSeconds > FRESHNESS_THRESHOLDS.maxPropagationAgeSeconds) {
        const days = (ageSeconds / 86_400).toFixed(1);
        throw new SGP4PropagationError(
          "expired-elements",
          `NORAD ${elements.noradCatalogId} elements are ${days} days from epoch, beyond the ${FRESHNESS_THRESHOLDS.maxPropagationAgeSeconds / 86_400}-day propagation limit.`,
          { noradCatalogId: elements.noradCatalogId },
        );
      }
    }
    const satrec = this.getSatRec(elements);
    let result: ReturnType<typeof sgp4>;
    try {
      result = sgp4(satrec, minutesSinceEpoch);
    } catch (error) {
      throw new SGP4PropagationError(
        "propagation-error",
        `SGP4 propagation failed for NORAD ${elements.noradCatalogId}: ${error instanceof Error ? error.message : "unknown error"}.`,
        { noradCatalogId: elements.noradCatalogId },
      );
    }
    if (satrec.error !== SatRecError.None) {
      const detail = describeSatRecError(satrec.error);
      throw new SGP4PropagationError(
        "propagation-error",
        `SGP4 propagation error for NORAD ${elements.noradCatalogId}: ${detail}.`,
        { noradCatalogId: elements.noradCatalogId, detail },
      );
    }
    if (result === null || !result.position || !result.velocity) {
      throw new SGP4PropagationError(
        "propagation-error",
        `SGP4 returned no state for NORAD ${elements.noradCatalogId}.`,
        { noradCatalogId: elements.noradCatalogId },
      );
    }
    const position = result.position as { x: number; y: number; z: number };
    const velocity = result.velocity as { x: number; y: number; z: number };
    const positionTemeKm: Vec3 = { x: position.x, y: position.y, z: position.z };
    const velocityTemeKmPerSecond: Vec3 = { x: velocity.x, y: velocity.y, z: velocity.z };
    if (
      !Number.isFinite(positionTemeKm.x) ||
      !Number.isFinite(positionTemeKm.y) ||
      !Number.isFinite(positionTemeKm.z) ||
      !Number.isFinite(velocityTemeKmPerSecond.x) ||
      !Number.isFinite(velocityTemeKmPerSecond.y) ||
      !Number.isFinite(velocityTemeKmPerSecond.z)
    ) {
      throw new SGP4PropagationError(
        "propagation-error",
        `SGP4 returned a non-finite state for NORAD ${elements.noradCatalogId}.`,
        { noradCatalogId: elements.noradCatalogId },
      );
    }
    return {
      positionTemeKm,
      velocityTemeKmPerSecond,
      frame: "TEME",
      model: "SGP4",
      minutesSinceEpoch,
    };
  }

  /** Propagate an element set to a Unix time (seconds, UTC). */
  propagateAtUnixSeconds(
    elements: GpElements,
    unixSeconds: number,
    options: SGP4PropagationOptions = {},
  ): SGP4State {
    if (!Number.isFinite(unixSeconds)) {
      throw new SGP4PropagationError("invalid-time", "Requested propagation time is not finite.", {
        noradCatalogId: elements.noradCatalogId,
      });
    }
    const minutesSinceEpoch = (unixSeconds - elements.epochUnixSeconds) / 60;
    return this.propagateAtMinutesSinceEpoch(elements, minutesSinceEpoch, options);
  }

  clearCache(): void {
    this.satrecCache.clear();
  }

  get cacheSize(): number {
    return this.satrecCache.size;
  }
}

let sharedPropagator: SGP4Propagator | null = null;

export function getDefaultPropagator(): SGP4Propagator {
  if (sharedPropagator === null) sharedPropagator = new SGP4Propagator();
  return sharedPropagator;
}
