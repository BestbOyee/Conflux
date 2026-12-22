"use client";

import { useState, type FormEvent } from "react";
import {
  EARTH_MEAN_RADIUS_METERS,
  DEFAULT_SATELLITE_OPERATIONAL_POWER_THRESHOLD_WH,
  DEFAULT_SATELLITE_POWER_CONSUMPTION_WATTS,
  DEFAULT_SATELLITE_POWER_GENERATION_WATTS,
  MAX_SATELLITE_ALTITUDE_METERS,
  MIN_SATELLITE_ALTITUDE_METERS,
} from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters, radToDeg } from "@/lib/simulation/shared/units";
import { createConfiguredCircularOrbit, orbitalRadiusToAltitudeMeters } from "@/lib/simulation/space/orbitalMechanics";
import { createConfiguredSatellite, type SatelliteConfiguration } from "@/lib/simulation/space/satellites";
import { useSimulationStore } from "@/store/simulationStore";
import type { OrbitalElements, Satellite, SatelliteCategory } from "@/types/space";

const SATELLITE_CATEGORIES: readonly { value: SatelliteCategory; label: string }[] = [
  { value: "communication", label: "Communication" },
  { value: "navigation", label: "Navigation" },
  { value: "earth-observation", label: "Earth observation" },
  { value: "weather", label: "Weather" },
  { value: "scientific-research", label: "Scientific research" },
];

interface SatelliteFields {
  name: string;
  category: SatelliteCategory;
  altitudeKm: string;
  inclinationDeg: string;
  raanDeg: string;
  meanAnomalyDeg: string;
  capacityMbps: string;
  rangeKm: string;
  batteryWh: string;
  consumptionW: string;
  generationW: string;
  thresholdWh: string;
}

type SatelliteFieldKey = keyof SatelliteFields;

interface FieldDefinition {
  key: Exclude<SatelliteFieldKey, "category">;
  label: string;
  unit: string;
  kind?: "text";
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  wide?: boolean;
}

const MIN_ALTITUDE_KM = MIN_SATELLITE_ALTITUDE_METERS / 1_000;
const MAX_ALTITUDE_KM = MAX_SATELLITE_ALTITUDE_METERS / 1_000;

const FIELD_DEFINITIONS: readonly FieldDefinition[] = [
  { key: "name", label: "Name", unit: "", kind: "text", placeholder: "Satellite name", wide: true },
  { key: "altitudeKm", label: "Altitude", unit: "km", min: MIN_ALTITUDE_KM, max: MAX_ALTITUDE_KM, step: 1 },
  { key: "inclinationDeg", label: "Inclination", unit: "deg", min: 0, max: 180, step: 0.1 },
  { key: "raanDeg", label: "RAAN", unit: "deg", min: 0, max: 360, step: 0.1 },
  { key: "meanAnomalyDeg", label: "Mean anomaly", unit: "deg", min: 0, max: 360, step: 0.1 },
  { key: "capacityMbps", label: "Capacity", unit: "Mbps", min: 1, step: 10 },
  { key: "rangeKm", label: "Max range", unit: "km", min: 1, step: 10 },
  { key: "batteryWh", label: "Battery capacity", unit: "Wh", min: 1, step: 10 },
  { key: "consumptionW", label: "Consumption", unit: "W", min: 1, step: 10 },
  { key: "generationW", label: "Generation", unit: "W", min: 0, step: 10 },
  { key: "thresholdWh", label: "Power threshold", unit: "Wh", min: 0, step: 10 },
];

const DEFAULT_FIELDS: SatelliteFields = {
  name: "New Satellite",
  category: "communication",
  altitudeKm: "550",
  inclinationDeg: "53",
  raanDeg: "0",
  meanAnomalyDeg: "0",
  capacityMbps: "600",
  rangeKm: "2500",
  batteryWh: "1200",
  consumptionW: String(DEFAULT_SATELLITE_POWER_CONSUMPTION_WATTS),
  generationW: String(DEFAULT_SATELLITE_POWER_GENERATION_WATTS),
  thresholdWh: String(DEFAULT_SATELLITE_OPERATIONAL_POWER_THRESHOLD_WH),
};

function fieldsFromSatellite(satellite: Satellite): SatelliteFields {
  return {
    name: satellite.name,
    category: satellite.category,
    altitudeKm: (orbitalRadiusToAltitudeMeters(satellite.orbit.semiMajorAxisMeters) / 1_000).toFixed(1),
    inclinationDeg: radToDeg(satellite.orbit.inclinationRad).toFixed(1),
    raanDeg: radToDeg(satellite.orbit.raanRad).toFixed(1),
    meanAnomalyDeg: radToDeg(satellite.orbit.meanAnomalyAtEpochRad).toFixed(1),
    capacityMbps: satellite.communicationCapacityMbps.toFixed(0),
    rangeKm: (satellite.communicationRangeMeters / 1_000).toFixed(0),
    batteryWh: satellite.powerCapacityWh.toFixed(0),
    consumptionW: satellite.powerConsumptionRateWatts.toFixed(0),
    generationW: satellite.powerGenerationRateWatts.toFixed(0),
    thresholdWh: satellite.operationalPowerThresholdWh.toFixed(0),
  };
}

function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function configurationFromFields(
  fields: SatelliteFields,
  referenceOrbit: OrbitalElements,
): SatelliteConfiguration | string {
  const altitudeKm = parseNumber(fields.altitudeKm);
  const inclinationDeg = parseNumber(fields.inclinationDeg);
  const raanDeg = parseNumber(fields.raanDeg);
  const meanAnomalyDeg = parseNumber(fields.meanAnomalyDeg);
  const capacityMbps = parseNumber(fields.capacityMbps);
  const rangeKm = parseNumber(fields.rangeKm);
  const batteryWh = parseNumber(fields.batteryWh);
  const consumptionW = parseNumber(fields.consumptionW);
  const generationW = parseNumber(fields.generationW);
  const thresholdWh = parseNumber(fields.thresholdWh);

  if (
    altitudeKm === null ||
    inclinationDeg === null ||
    raanDeg === null ||
    meanAnomalyDeg === null ||
    capacityMbps === null ||
    rangeKm === null ||
    batteryWh === null ||
    consumptionW === null ||
    generationW === null ||
    thresholdWh === null
  ) {
    return "Enter a finite number in every numeric field.";
  }

  try {
    const orbit = createConfiguredCircularOrbit(referenceOrbit, {
      altitudeMeters: kmToMeters(altitudeKm),
      inclinationRad: degToRad(inclinationDeg),
      raanRad: degToRad(raanDeg),
      meanAnomalyAtEpochRad: degToRad(meanAnomalyDeg),
    });
    const definition = createConfiguredSatellite("sat-preview", {
      name: fields.name,
      category: fields.category,
      orbit,
      communicationRangeMeters: kmToMeters(rangeKm),
      communicationCapacityMbps: capacityMbps,
      powerCapacityWh: batteryWh,
      powerConsumptionRateWatts: consumptionW,
      powerGenerationRateWatts: generationW,
      operationalPowerThresholdWh: thresholdWh,
    });
    return {
      name: definition.name,
      category: definition.category,
      orbit: definition.orbit,
      communicationRangeMeters: definition.communicationRangeMeters,
      communicationCapacityMbps: definition.communicationCapacityMbps,
      powerCapacityWh: definition.powerCapacityWh,
      powerConsumptionRateWatts: definition.powerConsumptionRateWatts,
      powerGenerationRateWatts: definition.powerGenerationRateWatts,
      operationalPowerThresholdWh: definition.operationalPowerThresholdWh,
    };
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid satellite parameters.";
  }
}

interface SatelliteFormProps {
  /** Existing satellite for edit mode; omit to add a new satellite. */
  satellite?: Satellite;
  submitLabel: string;
  onCancel?: () => void;
  /** Return null on success, or an error message to display. */
  onSubmit: (configuration: SatelliteConfiguration) => string | null;
}

/**
 * Shared validated form for adding or editing one satellite. Orbit and
 * non-orbit values are validated by the same pure helpers the engine events
 * use; invalid input is shown inline and never dispatched.
 */
export function SatelliteForm({
  satellite,
  submitLabel,
  onCancel,
  onSubmit,
}: SatelliteFormProps) {
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const [fields, setFields] = useState<SatelliteFields>(() =>
    satellite === undefined ? DEFAULT_FIELDS : fieldsFromSatellite(satellite),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const referenceOrbit: OrbitalElements =
    satellite?.orbit ?? {
      semiMajorAxisMeters: kmToMeters(Number(DEFAULT_FIELDS.altitudeKm)) + EARTH_MEAN_RADIUS_METERS,
      eccentricity: 0,
      inclinationRad: degToRad(53),
      raanRad: 0,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: 0,
      epochUnixSeconds,
    };

  const handleChange = (key: SatelliteFieldKey, value: string): void => {
    setFields((previous) => ({ ...previous, [key]: value }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const configuration = configurationFromFields(fields, referenceOrbit);
    if (typeof configuration === "string") {
      setErrorMessage(configuration);
      return;
    }
    const error = onSubmit(configuration);
    if (error !== null) {
      setErrorMessage(error);
      return;
    }
    setErrorMessage(null);
    if (satellite === undefined) {
      setFields(DEFAULT_FIELDS);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="mt-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-2 flex flex-col gap-1">
          <span className="text-[9px] font-medium uppercase tracking-[0.1em] text-ink-faint">Name</span>
          <input
            type="text"
            value={fields.name}
            placeholder="Satellite name"
            onChange={(event) => handleChange("name", event.target.value)}
            className="cf-input w-full font-sans"
          />
        </label>
        <label className="col-span-2 flex flex-col gap-1">
          <span className="text-[9px] font-medium uppercase tracking-[0.1em] text-ink-faint">Category</span>
          <select
            value={fields.category}
            onChange={(event) => handleChange("category", event.target.value)}
            className="cf-input w-full cursor-pointer font-sans"
          >
            {SATELLITE_CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </label>
        {FIELD_DEFINITIONS.map((field) => (
          <label key={field.key} className="flex min-w-0 flex-col gap-1">
            <span className="flex items-baseline justify-between gap-1 text-[9px] font-medium uppercase tracking-[0.1em] text-ink-faint">
              <span className="truncate">{field.label}</span>
              {field.unit.length > 0 ? (
                <span className="shrink-0 font-mono normal-case tracking-normal text-ink-faint/80">
                  {field.unit}
                </span>
              ) : null}
            </span>
            <input
              type={field.kind === "text" ? "text" : "number"}
              inputMode={field.kind === "text" ? undefined : "decimal"}
              min={field.min}
              max={field.max}
              step={field.step}
              placeholder={field.placeholder}
              value={fields[field.key]}
              onChange={(event) => handleChange(field.key, event.target.value)}
              className="cf-input w-full font-mono tabular-nums"
            />
          </label>
        ))}
      </div>

      <div className="mt-2.5 flex items-center gap-1.5">
        <button type="submit" className="cf-btn cf-btn-primary h-8 flex-1 font-medium">
          {submitLabel}
        </button>
        {onCancel !== undefined ? (
          <button type="button" onClick={onCancel} className="cf-btn h-8">
            Cancel
          </button>
        ) : null}
      </div>

      {errorMessage !== null ? (
        <p role="alert" className="mt-2 text-[10px] leading-relaxed text-danger">
          {errorMessage}
        </p>
      ) : null}

      <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
        Circular orbit, altitude {MIN_ALTITUDE_KM.toLocaleString("en-US")}–
        {MAX_ALTITUDE_KM.toLocaleString("en-US")} km. Power threshold must stay below battery
        capacity. All changes dispatch typed events and rebuild the live network.
      </p>
    </form>
  );
}
