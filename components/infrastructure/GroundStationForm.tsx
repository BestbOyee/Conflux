"use client";

import { useState, type FormEvent } from "react";
import {
  MAX_GROUND_STATION_CAPACITY_MBPS,
  MAX_GROUND_STATION_RANGE_METERS,
  MIN_GROUND_STATION_RANGE_METERS,
} from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters, radToDeg } from "@/lib/simulation/shared/units";
import {
  createConfiguredGroundStation,
  type GroundStationConfiguration,
} from "@/lib/simulation/space/groundStations";
import type { GroundStation } from "@/types/space";

interface StationFields {
  name: string;
  region: string;
  country: string;
  latitudeDeg: string;
  longitudeDeg: string;
  elevationM: string;
  minElevationDeg: string;
  rangeKm: string;
  capacityMbps: string;
}

type StationFieldKey = keyof StationFields;

interface FieldDefinition {
  key: StationFieldKey;
  label: string;
  unit: string;
  kind?: "text";
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  wide?: boolean;
}

const FIELD_DEFINITIONS: readonly FieldDefinition[] = [
  { key: "name", label: "Name", unit: "", kind: "text", placeholder: "Station name", wide: true },
  { key: "region", label: "Region", unit: "", kind: "text", placeholder: "Optional", wide: true },
  { key: "country", label: "Country", unit: "", kind: "text", placeholder: "Optional", wide: true },
  { key: "latitudeDeg", label: "Latitude", unit: "deg", min: -90, max: 90, step: 0.0001 },
  { key: "longitudeDeg", label: "Longitude", unit: "deg", min: -180, max: 180, step: 0.0001 },
  { key: "elevationM", label: "Elevation", unit: "m", min: -1_000, max: 10_000, step: 1 },
  { key: "minElevationDeg", label: "Min elevation", unit: "deg", min: 0, max: 90, step: 0.1 },
  {
    key: "rangeKm",
    label: "Max range",
    unit: "km",
    min: MIN_GROUND_STATION_RANGE_METERS / 1_000,
    max: MAX_GROUND_STATION_RANGE_METERS / 1_000,
    step: 10,
  },
  {
    key: "capacityMbps",
    label: "Capacity",
    unit: "Mbps",
    min: 1,
    max: MAX_GROUND_STATION_CAPACITY_MBPS,
    step: 10,
  },
];

const DEFAULT_FIELDS: StationFields = {
  name: "New Station",
  region: "",
  country: "",
  latitudeDeg: "0",
  longitudeDeg: "0",
  elevationM: "0",
  minElevationDeg: "10",
  rangeKm: "2600",
  capacityMbps: "800",
};

function fieldsFromStation(station: GroundStation): StationFields {
  return {
    name: station.name,
    region: station.region ?? "",
    country: station.country ?? "",
    latitudeDeg: radToDeg(station.latitudeRad).toFixed(4),
    longitudeDeg: radToDeg(station.longitudeRad).toFixed(4),
    elevationM: station.altitudeMeters.toFixed(0),
    minElevationDeg: radToDeg(station.minimumElevationRad).toFixed(1),
    rangeKm: (station.communicationRangeMeters / 1_000).toFixed(0),
    capacityMbps: station.communicationCapacityMbps.toFixed(0),
  };
}

function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function configurationFromFields(fields: StationFields, previewId: string): GroundStationConfiguration | string {
  const latitudeDeg = parseNumber(fields.latitudeDeg);
  const longitudeDeg = parseNumber(fields.longitudeDeg);
  const elevationM = parseNumber(fields.elevationM);
  const minElevationDeg = parseNumber(fields.minElevationDeg);
  const rangeKm = parseNumber(fields.rangeKm);
  const capacityMbps = parseNumber(fields.capacityMbps);

  if (
    latitudeDeg === null ||
    longitudeDeg === null ||
    elevationM === null ||
    minElevationDeg === null ||
    rangeKm === null ||
    capacityMbps === null
  ) {
    return "Enter a finite number in every numeric field.";
  }

  try {
    const station = createConfiguredGroundStation(previewId, {
      name: fields.name,
      latitudeRad: degToRad(latitudeDeg),
      longitudeRad: degToRad(longitudeDeg),
      altitudeMeters: elevationM,
      minimumElevationRad: degToRad(minElevationDeg),
      communicationRangeMeters: kmToMeters(rangeKm),
      communicationCapacityMbps: capacityMbps,
      region: fields.region,
      country: fields.country,
    });
    return {
      name: station.name,
      latitudeRad: station.latitudeRad,
      longitudeRad: station.longitudeRad,
      altitudeMeters: station.altitudeMeters,
      minimumElevationRad: station.minimumElevationRad,
      communicationRangeMeters: station.communicationRangeMeters,
      communicationCapacityMbps: station.communicationCapacityMbps,
      region: station.region,
      country: station.country,
    };
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid ground-station parameters.";
  }
}

interface GroundStationFormProps {
  /** Existing station for edit mode; omit to add a new station. */
  station?: GroundStation;
  submitLabel: string;
  onCancel?: () => void;
  /** Return null on success, or an error message to display. */
  onSubmit: (configuration: GroundStationConfiguration) => string | null;
}

/**
 * Shared validated form for adding or editing one ground station.
 *
 * Inputs use display units (degrees, meters, kilometers, Mbps) and are
 * converted to SI at the boundary with the shared unit helpers. The pure
 * `createConfiguredGroundStation` builder validates every value; invalid input
 * shows inline and is never clamped or dispatched.
 */
export function GroundStationForm({
  station,
  submitLabel,
  onCancel,
  onSubmit,
}: GroundStationFormProps) {
  const [fields, setFields] = useState<StationFields>(() =>
    station === undefined ? DEFAULT_FIELDS : fieldsFromStation(station),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const previewId = station?.id ?? "gs-preview";

  const handleChange = (key: StationFieldKey, value: string): void => {
    setFields((previous) => ({ ...previous, [key]: value }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const configuration = configurationFromFields(fields, previewId);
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
    if (station !== undefined) {
      setFields(fieldsFromStation({ ...station, ...configuration }));
    } else {
      setFields(DEFAULT_FIELDS);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="mt-2">
      <div className="grid grid-cols-2 gap-2">
        {FIELD_DEFINITIONS.map((field) => (
          <label
            key={field.key}
            className={field.wide === true ? "col-span-2 flex flex-col gap-1" : "flex flex-col gap-1"}
          >
            <span className="flex items-baseline justify-between gap-1 text-[9px] font-medium uppercase tracking-[0.1em] text-ink-faint">
              {field.label}
              {field.unit.length > 0 ? (
                <span className="font-mono normal-case tracking-normal text-ink-faint/80">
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
          {submitLabel}
        </button>
        {onCancel !== undefined ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-8 cursor-pointer items-center justify-center rounded-md border border-line px-2.5 text-[11px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
          >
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
        Latitude ±90°, longitude ±180°, elevation -1,000 to 10,000 m, minimum elevation 0–90°,
        range 1–200,000 km, capacity up to 1,000,000 Mbps. Changes dispatch one typed
        ground-station event.
      </p>
    </form>
  );
}
