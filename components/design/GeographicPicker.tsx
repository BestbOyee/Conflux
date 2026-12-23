"use client";

import { Crosshair, MapPin } from "lucide-react";
import { regionLabelFromCoordinates } from "@/lib/simulation/design/designConfig";
import { NumberField } from "./ui";

interface GeographicPickerProps {
  latitudeDeg: number;
  longitudeDeg: number;
  onChange: (latitudeDeg: number, longitudeDeg: number) => void;
  disabled?: boolean;
  name?: string;
}

/**
 * Interactive 2D geographic placement control. Maps equirectangular pixels
 * directly to latitude [-90, 90] and longitude [-180, 180]; the same geodetic
 * coordinates feed the existing simulation's geodetic -> ECEF/ECI converters.
 */
export function GeographicPicker({
  latitudeDeg,
  longitudeDeg,
  onChange,
  disabled = false,
  name,
}: GeographicPickerProps) {
  const region = regionLabelFromCoordinates(latitudeDeg, longitudeDeg);
  const leftPercent = ((longitudeDeg + 180) / 360) * 100;
  const topPercent = ((90 - latitudeDeg) / 180) * 100;
  const idPrefix = (name ?? "station").toLowerCase().replace(/[^a-z0-9]+/g, "-");

  return (
    <div className="space-y-2" data-explain-id="design-geographic-picker">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink-muted">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
          Geographic placement
          <span className="font-normal text-ink-faint">click the map to move</span>
        </div>
        {region !== undefined ? <span className="text-[9px] text-ink-faint">Region: {region}</span> : null}
      </div>
      <div
        role="application"
        aria-label={`World map for choosing ${name ?? "ground station"} latitude and longitude. Current position ${latitudeDeg.toFixed(2)} degrees latitude, ${longitudeDeg.toFixed(2)} degrees longitude.`}
        className={`relative aspect-[2/1] w-full overflow-hidden rounded-md border border-line bg-void ${
          disabled ? "cursor-not-allowed opacity-60" : "cursor-crosshair"
        }`}
        onClick={(event) => {
          if (disabled) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
          const longitude = -180 + x * 360;
          const latitude = 90 - y * 180;
          onChange(
            Math.round(latitude * 100) / 100,
            Math.round(longitude * 100) / 100,
          );
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center opacity-55"
          style={{ backgroundImage: "url('/assets/earth/earth-day-2048.jpg')" }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.16) 1px, transparent 1px)",
            backgroundSize: "25% 33.333%",
          }}
        />
        <div aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-white/20" />
        <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px bg-white/20" />
        <div
          aria-hidden="true"
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${leftPercent}%`, top: `${topPercent}%` }}
        >
          <span className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/60 bg-accent/10" />
          <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
          <span className="absolute left-3.5 top-[-10px] whitespace-nowrap rounded border border-accent/30 bg-abyss/85 px-1 py-0.5 font-mono text-[8px] text-accent-strong">
            {latitudeDeg.toFixed(1)}°, {longitudeDeg.toFixed(1)}°
          </span>
        </div>
        <div aria-hidden="true" className="absolute left-1.5 top-1 text-[8px] text-ink-faint">90°N</div>
        <div aria-hidden="true" className="absolute bottom-1 left-1.5 text-[8px] text-ink-faint">90°S</div>
        <div aria-hidden="true" className="absolute bottom-1 right-1.5 inline-flex items-center gap-1 text-[8px] text-ink-faint">
          <Crosshair className="h-2.5 w-2.5" /> 180°E
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          id={`${idPrefix}-latitude`}
          label="Latitude"
          unit="deg (−90 to 90)"
          value={latitudeDeg}
          min={-90}
          max={90}
          step={0.5}
          disabled={disabled}
          onCommit={(value) => {
            onChange(value, longitudeDeg);
            return null;
          }}
        />
        <NumberField
          id={`${idPrefix}-longitude`}
          label="Longitude"
          unit="deg (−180 to 180)"
          value={longitudeDeg}
          min={-180}
          max={180}
          step={0.5}
          disabled={disabled}
          onCommit={(value) => {
            onChange(latitudeDeg, value);
            return null;
          }}
        />
      </div>
      <p className="text-[9px] leading-snug text-ink-faint">
        Coordinates are spherical geodetic latitude/longitude in degrees. They convert to the same simulation
        coordinate system used by the active Earth view. Positive latitude is north, positive longitude is east.
      </p>
    </div>
  );
}
