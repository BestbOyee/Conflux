"use client";

import { useState, type FormEvent } from "react";
import {
  MAX_SATELLITE_ALTITUDE_METERS,
  MIN_SATELLITE_ALTITUDE_METERS,
} from "@/lib/simulation/shared/constants";
import {
  degToRad,
  kmToMeters,
  normalizeAngleRad,
  radToDeg,
} from "@/lib/simulation/shared/units";
import {
  createConfiguredCircularOrbit,
  orbitalRadiusToAltitudeMeters,
} from "@/lib/simulation/space/orbitalMechanics";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OrbitalElements, Satellite } from "@/types/space";

interface OrbitFields {
  altitudeKm: string;
  inclinationDeg: string;
  raanDeg: string;
  meanAnomalyDeg: string;
}

type OrbitFieldKey = keyof OrbitFields;

interface OrbitFieldDefinition {
  key: OrbitFieldKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}

const MIN_ALTITUDE_KM = MIN_SATELLITE_ALTITUDE_METERS / 1_000;
const MAX_ALTITUDE_KM = MAX_SATELLITE_ALTITUDE_METERS / 1_000;

const FIELD_DEFINITIONS: readonly OrbitFieldDefinition[] = [
  { key: "altitudeKm", label: "Altitude", unit: "km", min: MIN_ALTITUDE_KM, max: MAX_ALTITUDE_KM, step: 1 },
  { key: "inclinationDeg", label: "Inclination", unit: "deg", min: 0, max: 180, step: 0.1 },
  { key: "raanDeg", label: "RAAN", unit: "deg", min: 0, max: 360, step: 0.1 },
  {
    key: "meanAnomalyDeg",
    label: "Mean anomaly",
    unit: "deg",
    min: 0,
    max: 360,
    step: 0.1,
  },
];

function orbitToFields(orbit: OrbitalElements): OrbitFields {
  return {
    altitudeKm: (orbitalRadiusToAltitudeMeters(orbit.semiMajorAxisMeters) / 1_000).toFixed(1),
    inclinationDeg: radToDeg(orbit.inclinationRad).toFixed(1),
    raanDeg: radToDeg(normalizeAngleRad(orbit.raanRad)).toFixed(1),
    meanAnomalyDeg: radToDeg(normalizeAngleRad(orbit.meanAnomalyAtEpochRad)).toFixed(1),
  };
}

function signatureOf(satelliteId: string, orbit: OrbitalElements): string {
  return [
    satelliteId,
    orbit.semiMajorAxisMeters,
    orbit.eccentricity,
    orbit.inclinationRad,
    orbit.raanRad,
    orbit.argumentOfPeriapsisRad,
    orbit.meanAnomalyAtEpochRad,
    orbit.epochUnixSeconds,
  ].join("|");
}

function parseField(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

interface OrbitEditorProps {
  satellite: Satellite;
}

/**
 * Orbital configuration controls for the selected satellite.
 *
 * Inputs use display units (km, degrees) and are converted to SI with the
 * shared unit helpers. The pure `createConfiguredCircularOrbit` builder
 * validates the values; an accepted change is dispatched as one typed
 * `ORBIT_MODIFIED` event, so the engine recalculates the orbit and the scene
 * redraws the satellite and its track from the new elements.
 */
export function OrbitEditor({ satellite }: OrbitEditorProps) {
  const modifyOrbit = useSimulationStore((state) => state.modifyOrbit);
  const notify = useFeedbackStore((state) => state.notify);
  const { orbit } = satellite;
  const currentSignature = signatureOf(satellite.id, orbit);

  const [fields, setFields] = useState<OrbitFields>(() => orbitToFields(orbit));
  const [syncedSignature, setSyncedSignature] = useState(currentSignature);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Resync the form when another satellite is selected, when an orbit edit is
  // accepted, or when Reset restores the initial orbit.
  if (syncedSignature !== currentSignature) {
    setSyncedSignature(currentSignature);
    setFields(orbitToFields(orbit));
    setErrorMessage(null);
  }

  const handleChange = (key: OrbitFieldKey, value: string): void => {
    setFields((previous) => ({ ...previous, [key]: value }));
  };

  const handleRevert = (): void => {
    setFields(orbitToFields(orbit));
    setErrorMessage(null);
  };

  const handleApply = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const altitudeKm = parseField(fields.altitudeKm);
    const inclinationDeg = parseField(fields.inclinationDeg);
    const raanDeg = parseField(fields.raanDeg);
    const meanAnomalyDeg = parseField(fields.meanAnomalyDeg);
    if (altitudeKm === null || inclinationDeg === null || raanDeg === null || meanAnomalyDeg === null) {
      setErrorMessage("Enter a finite number in every field.");
      return;
    }

    let nextOrbit: OrbitalElements;
    try {
      nextOrbit = createConfiguredCircularOrbit(orbit, {
        altitudeMeters: kmToMeters(altitudeKm),
        inclinationRad: degToRad(inclinationDeg),
        raanRad: degToRad(raanDeg),
        meanAnomalyAtEpochRad: degToRad(meanAnomalyDeg),
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Invalid orbital parameters.");
      return;
    }

    const outcome = modifyOrbit(satellite.id, nextOrbit);
    if (!outcome.accepted) {
      setErrorMessage(`Event rejected: ${outcome.reason}`);
      return;
    }
    setErrorMessage(null);
    setFields(orbitToFields(nextOrbit));
    notify({ kind: "success", message: `${satellite.name} orbit updated.`, detail: "Position and links recalculated." });
  };

  return (
    <div className="border-t border-line/70 pt-2.5">
      <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
        Orbit configuration
      </h4>
      <form noValidate onSubmit={handleApply} className="mt-2">
        <div className="grid grid-cols-2 gap-2">
          {FIELD_DEFINITIONS.map((field) => (
            <label key={field.key} className="flex flex-col gap-1">
              <span className="flex items-baseline justify-between gap-1 text-[9px] font-medium uppercase tracking-[0.1em] text-ink-faint">
                {field.label}
                <span className="font-mono normal-case tracking-normal text-ink-faint/80">
                  {field.unit}
                </span>
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={field.min}
                max={field.max}
                step={field.step}
                value={fields[field.key]}
                onChange={(event) => handleChange(field.key, event.target.value)}
                className="h-7 w-full rounded border border-line bg-void/50 px-2 font-mono text-[11px] leading-none tabular-nums text-ink focus:border-accent/60 focus:outline-none"
              />
            </label>
          ))}
        </div>

        <div className="mt-2.5 flex items-center gap-1.5">
          <button
            type="submit"
            className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-md border border-accent/35 bg-accent/10 text-[11px] font-medium text-accent-strong transition-colors hover:bg-accent/15"
          >
            Apply orbit
          </button>
          <button
            type="button"
            onClick={handleRevert}
            className="inline-flex h-8 cursor-pointer items-center justify-center rounded-md border border-line px-2.5 text-[11px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            Revert
          </button>
        </div>

        {errorMessage !== null ? (
          <p role="alert" className="mt-2 text-[10px] leading-relaxed text-danger">
            {errorMessage}
          </p>
        ) : null}

        <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
          Sends one ORBIT_MODIFIED event at the current time. Circular orbits only; mean anomaly is
          at the orbit epoch. Altitude {MIN_ALTITUDE_KM.toLocaleString("en-US")}–
          {MAX_ALTITUDE_KM.toLocaleString("en-US")} km.
        </p>
      </form>
    </div>
  );
}
