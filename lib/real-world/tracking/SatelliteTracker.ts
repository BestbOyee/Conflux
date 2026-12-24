/**
 * Tracking helpers for selected real satellites. Positions are calculated from
 * the latest available orbital elements at the requested time; CONFLUX does
 * not receive live tracking measurements unless a source provides them.
 */

import type {
  LookAngles,
  ObserverLocation,
  PropagatedSatelliteState,
  RealSatelliteRecord,
  SatelliteCatalog,
} from "@/types/realWorld";
import type { Vec3 } from "@/types/space";
import {
  SGP4PropagationError,
  getDefaultPropagator,
  type SGP4Propagator,
} from "@/lib/real-world/propagation/SGP4Propagator";
import {
  describePropagationError,
  propagateSatelliteRecord,
  propagatedStateToScenePosition,
} from "@/lib/real-world/propagation/PropagationService";
import { lookAnglesForPropagatedState } from "./ObserverGeometry";

export interface TrackedSatelliteFrame {
  record: RealSatelliteRecord;
  unixSeconds: number;
  state: PropagatedSatelliteState | null;
  scenePosition: Vec3 | null;
  lookAngles: LookAngles | null;
  error: string | null;
  label: "CALCULATED";
}

export interface TrajectoryPoint {
  unixSeconds: number;
  scenePosition: Vec3;
  positionEciMeters: Vec3;
}

export interface TrajectoryResult {
  points: TrajectoryPoint[];
  periodSeconds: number;
  label: "CALCULATED";
  note: string;
}

export class SatelliteTracker {
  private readonly propagator: SGP4Propagator;

  constructor(propagator: SGP4Propagator = getDefaultPropagator()) {
    this.propagator = propagator;
  }

  /** Track a catalog record at a Unix time, optionally with observer look angles. */
  track(
    record: RealSatelliteRecord,
    unixSeconds: number,
    observer: ObserverLocation | null = null,
  ): TrackedSatelliteFrame {
    try {
      const state = propagateSatelliteRecord(record, unixSeconds, { propagator: this.propagator });
      return {
        record,
        unixSeconds,
        state,
        scenePosition: propagatedStateToScenePosition(state),
        lookAngles: observer === null ? null : lookAnglesForPropagatedState(state, observer),
        error: null,
        label: "CALCULATED",
      };
    } catch (error) {
      const code = error instanceof SGP4PropagationError ? error.code : "propagation-error";
      const message = error instanceof Error ? error.message : "Unknown propagation error.";
      return {
        record,
        unixSeconds,
        state: null,
        scenePosition: null,
        lookAngles: null,
        error: describePropagationError(code, message),
        label: "CALCULATED",
      };
    }
  }

  findByNorad(catalog: SatelliteCatalog | null, noradCatalogId: number): RealSatelliteRecord | null {
    if (catalog === null) return null;
    return catalog.records.find((record) => record.noradCatalogId === noradCatalogId) ?? null;
  }

  /**
   * Sample one orbital period of trajectory points around a reference time
   * for the 3D scene. Samples are cached by the caller; this function does not
   * cache. If the requested period extends past the 30-day validity limit
   * points stop at the first propagation error and the note explains it.
   */
  trajectory(
    record: RealSatelliteRecord,
    referenceUnixSeconds: number,
    options: { points?: number; sceneEarthRadius?: number } = {},
  ): TrajectoryResult {
    const pointCount = Math.max(16, Math.min(720, Math.floor(options.points ?? 180)));
    const periodSeconds = record.derived.orbitalPeriodSeconds;
    const startTime = referenceUnixSeconds - periodSeconds / 2;
    const points: TrajectoryPoint[] = [];
    let note = `Calculated from SGP4 over one orbital period (${(periodSeconds / 60).toFixed(1)} minutes) centered on the requested time.`;
    for (let index = 0; index <= pointCount; index += 1) {
      const unixSeconds = startTime + (periodSeconds * index) / pointCount;
      try {
        const state = propagateSatelliteRecord(record, unixSeconds, { propagator: this.propagator });
        points.push({
          unixSeconds,
          scenePosition: propagatedStateToScenePosition(state, options.sceneEarthRadius),
          positionEciMeters: state.positionEciMeters,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Propagation error.";
        note += ` Trajectory stopped early at ${new Date(unixSeconds * 1_000).toISOString()}: ${message}`;
        break;
      }
    }
    return {
      points,
      periodSeconds,
      label: "CALCULATED",
      note,
    };
  }

  /** Scene position history at fairly coarse spacing (for position comparison). */
  positionSeries(
    record: RealSatelliteRecord,
    startUnixSeconds: number,
    endUnixSeconds: number,
    samples: number,
  ): Array<{ unixSeconds: number; state: PropagatedSatelliteState | null; error: string | null }> {
    const count = Math.max(2, Math.min(240, Math.floor(samples)));
    const results: Array<{ unixSeconds: number; state: PropagatedSatelliteState | null; error: string | null }> = [];
    for (let index = 0; index < count; index += 1) {
      const unixSeconds = startUnixSeconds + ((endUnixSeconds - startUnixSeconds) * index) / (count - 1);
      try {
        results.push({
          unixSeconds,
          state: propagateSatelliteRecord(record, unixSeconds, { propagator: this.propagator }),
          error: null,
        });
      } catch (error) {
        results.push({
          unixSeconds,
          state: null,
          error: error instanceof Error ? error.message : "Propagation error.",
        });
      }
    }
    return results;
  }
}
