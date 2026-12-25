/**
 * Materialize real catalog records into an isolated CONFLUX simulation using
 * the existing engine data model.
 *
 * Equivalent circular orbit conversion (CALCULATED approximation):
 * - semi-major axis a from sourced mean motion (Kepler's third law)
 * - inclination i and RAAN Ω from sourced elements
 * - eccentricity is collapsed to 0; argument of periapsis is folded into the
 *   mean argument of latitude u = ω + M, then advanced from the element epoch
 *   to the twin start epoch with the circular two-body mean motion
 * - no J2 precession, drag, or periodic perturbations are reproduced by the
 *   simplified engine; only the starting geometry comes from the real elements
 *
 * All capability, power, station and availability values are ASSUMED inputs.
 */

import { EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 } from "@/lib/simulation/shared/constants";
import { normalizeAngleRad } from "@/lib/simulation/shared/units";
import { createConfiguredSatellite } from "@/lib/simulation/space/satellites";
import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import { equivalentCircularOrbit } from "@/lib/real-world/catalog/SatelliteRecord";
import type {
  DigitalTwinAssumptions,
  DigitalTwinConfig,
  DigitalTwinGroundStationInput,
  DigitalTwinMaterializedSatellite,
  RealSatelliteRecord,
} from "@/types/realWorld";
import type { GroundStation, OrbitalElements, SatelliteCategory, SatelliteDefinition } from "@/types/space";
import { validateDigitalTwinAssumptions } from "./AssumptionRegistry";

const DEG_TO_RAD = Math.PI / 180;

function categoryForEngine(category: RealSatelliteRecord["category"]): SatelliteCategory {
  switch (category) {
    case "space-station":
      return "scientific-research";
    case "communication":
    case "navigation":
    case "earth-observation":
    case "weather":
    case "scientific-research":
      return category;
    // Debris, rocket bodies, inactive satellites and other objects are not
    // operational mission categories; the twin uses a neutral mission label.
    case "cataloged-debris":
    case "rocket-body":
    case "inactive-satellite":
    case "other-object":
    default:
      return "scientific-research";
  }
}

function twinSatelliteId(record: RealSatelliteRecord): string {
  return `twin-${record.noradCatalogId}`;
}

export interface DigitalTwinPlan {
  satellites: SatelliteDefinition[];
  groundStations: GroundStation[];
  materializedSatellites: DigitalTwinMaterializedSatellite[];
  siblingNotes: string[];
}

export function buildTwinOrbitalElements(
  record: RealSatelliteRecord,
  twinEpochUnixSeconds: number,
): { orbit: OrbitalElements; circularOrbit: DigitalTwinMaterializedSatellite["circularOrbit"] } {
  const circular = equivalentCircularOrbit(record.elements);
  const meanMotionRadPerSecond = Math.sqrt(
    EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 / circular.semiMajorAxisMeters ** 3,
  );
  const elapsedSeconds = twinEpochUnixSeconds - record.elements.epochUnixSeconds;
  const meanArgumentOfLatitude = normalizeAngleRad(
    circular.meanAnomalyAtEpochRad +
      circular.argumentOfPeriapsisRad +
      meanMotionRadPerSecond * elapsedSeconds,
  );
  const orbit: OrbitalElements = {
    semiMajorAxisMeters: circular.semiMajorAxisMeters,
    eccentricity: 0,
    inclinationRad: circular.inclinationRad,
    raanRad: normalizeAngleRad(circular.raanRad),
    argumentOfPeriapsisRad: 0,
    meanAnomalyAtEpochRad: meanArgumentOfLatitude,
    epochUnixSeconds: twinEpochUnixSeconds,
  };
  return {
    orbit,
    circularOrbit: {
      semiMajorAxisMeters: circular.semiMajorAxisMeters,
      inclinationRad: circular.inclinationRad,
      raanRad: normalizeAngleRad(circular.raanRad),
      meanAnomalyAtEpochRad: meanArgumentOfLatitude,
      epochUnixSeconds: twinEpochUnixSeconds,
    },
  };
}

export function buildGroundStationDefinition(
  input: DigitalTwinGroundStationInput,
  assumptions: DigitalTwinAssumptions,
): GroundStation {
  if (input.id.trim().length === 0) throw new RangeError("Ground station id must be non-empty.");
  if (input.name.trim().length === 0) throw new RangeError("Ground station name must be non-empty.");
  if (!Number.isFinite(input.latitudeDeg) || input.latitudeDeg < -90 || input.latitudeDeg > 90) {
    throw new RangeError(`Ground station "${input.name}" latitude must be in [-90, 90] degrees.`);
  }
  if (!Number.isFinite(input.longitudeDeg) || input.longitudeDeg < -360 || input.longitudeDeg > 360) {
    throw new RangeError(`Ground station "${input.name}" longitude must be finite.`);
  }
  if (!Number.isFinite(input.altitudeMeters) || input.altitudeMeters < -500 || input.altitudeMeters > 100_000) {
    throw new RangeError(`Ground station "${input.name}" altitude is out of range.`);
  }
  return createConfiguredGroundStation(input.id, {
    name: input.name,
    latitudeRad: input.latitudeDeg * DEG_TO_RAD,
    longitudeRad: input.longitudeDeg * DEG_TO_RAD,
    altitudeMeters: input.altitudeMeters,
    minimumElevationRad: assumptions.stationMinimumElevationDeg * DEG_TO_RAD,
    communicationRangeMeters: assumptions.stationRangeKm * 1_000,
    communicationCapacityMbps: assumptions.stationCapacityMbps,
  });
}

export function planDigitalTwin(
  config: DigitalTwinConfig,
  recordsById: ReadonlyMap<string, RealSatelliteRecord>,
): DigitalTwinPlan {
  const assumptionIssues = validateDigitalTwinAssumptions(config.assumptions);
  if (assumptionIssues.length > 0) {
    throw new RangeError(assumptionIssues.join(" "));
  }
  if (!Number.isFinite(config.epochUnixSeconds)) {
    throw new RangeError("Digital Twin epoch must be a finite Unix time.");
  }
  const uniqueIds = [...new Set(config.realSatelliteIds)];
  if (uniqueIds.length === 0) {
    throw new RangeError("Select at least one real satellite for Digital Twin Mode.");
  }
  const missingIds = uniqueIds.filter((id) => !recordsById.has(id));
  if (missingIds.length > 0) {
    throw new RangeError(`Unknown real satellite id(s): ${missingIds.join(", ")}.`);
  }

  const assumptions = config.assumptions;
  const satellites: SatelliteDefinition[] = [];
  const materializedSatellites: DigitalTwinMaterializedSatellite[] = [];
  const siblingNotes: string[] = [];

  for (const realId of uniqueIds) {
    const record = recordsById.get(realId)!;
    const { orbit, circularOrbit } = buildTwinOrbitalElements(record, config.epochUnixSeconds);
    const engineCategory = categoryForEngine(record.category);
    const satellite = createConfiguredSatellite(twinSatelliteId(record), {
      name: `${record.name} [twin]`,
      category: engineCategory,
      orbit,
      communicationRangeMeters: assumptions.communicationRangeKm * 1_000,
      communicationCapacityMbps: assumptions.communicationCapacityMbps,
      powerCapacityWh: assumptions.powerCapacityWh,
      powerConsumptionRateWatts: assumptions.powerConsumptionWatts,
      powerGenerationRateWatts: assumptions.powerGenerationWatts,
      operationalPowerThresholdWh: assumptions.operationalPowerThresholdWh,
    });
    satellites.push(satellite);
    const notes = [
      `Equivalent circular orbit (ASSUMED approximation): semi-major axis ${(circularOrbit.semiMajorAxisMeters / 1_000).toFixed(1)} km, inclination ${record.elements.inclinationDeg.toFixed(2)}°, RAAN ${(circularOrbit.raanRad * 180 / Math.PI).toFixed(2)}°. Eccentricity collapsed to 0; J2 precession and drag are not modeled by the simplified engine.`,
      "Position in Digital Twin uses CONFLUX circular propagation, not SGP4. Use the Real-World tracker for SGP4 positions.",
    ];
    if (record.category === "space-station") {
      notes.push("Engine satellite category 'space-station' mapped to 'scientific-research' because the existing simulation category list has no space-station category.");
    }
    if (record.elements.eccentricity > 0.05) {
      notes.push(`Source eccentricity ${record.elements.eccentricity.toFixed(4)} is not reproduced by the circular Digital Twin orbit; this approximation is larger for eccentric orbits.`);
    }
    materializedSatellites.push({
      id: satellite.id,
      noradCatalogId: record.noradCatalogId,
      name: record.name,
      sourceRecordId: record.id,
      category: record.category,
      circularOrbit,
      assumptions: {
        communicationCapacityMbps: "ASSUMED",
        communicationRangeMeters: "ASSUMED",
        powerCapacityWh: "ASSUMED",
      },
      notes,
    });
    siblingNotes.push(...notes);
  }

  const groundStations = config.groundStations.map((station) =>
    buildGroundStationDefinition(station, assumptions),
  );
  if (new Set(groundStations.map((station) => station.id)).size !== groundStations.length) {
    throw new RangeError("Digital Twin ground station ids must be unique.");
  }

  return { satellites, groundStations, materializedSatellites, siblingNotes };
}
