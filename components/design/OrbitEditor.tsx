"use client";

import { Orbit } from "lucide-react";
import {
  DESIGN_ORBIT_PRESETS,
  applyOrbitPresetToSatellite,
  createDesignSatelliteOrbitFromFields,
  orbitDisplayValues,
  updateDesignSatellite,
} from "@/lib/simulation/design/designConfig";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import {
  computeCircularOrbitSpeedMetersPerSecond,
  computeOrbitalPeriodSeconds,
} from "@/lib/simulation/space/orbitalMechanics";
import type { SatelliteDefinition } from "@/types/space";
import { NumberField, SectionCard, SelectField, formatNumber } from "./ui";
import { useApplyEdit } from "./useDesignEditing";
import { useState } from "react";

interface OrbitEditorProps {
  satellite: SatelliteDefinition;
}

const PARAMETER_HELP: Record<string, string> = {
  altitudeKm:
    "Height above the spherical Earth surface. Higher orbits have longer periods and see wider areas but add path latency.",
  semiMajorAxisKm:
    "Distance from Earth's center to the orbit. Semi-major axis = altitude + 6,371 km in this spherical model.",
  inclinationDeg:
    "Tilt of the orbital plane from the equator. 0° stays near the equator; 90° passes over both poles; 98° is sun-synchronous-like.",
  raanDeg:
    "Right ascension of the ascending node: where the orbit crosses the equator going north, measured around the equator. Spreads satellites into different planes.",
  meanAnomalyDeg:
    "Where the satellite sits along its orbit at the design epoch. Spacing satellites in mean anomaly separates them within the same plane.",
};

export function OrbitEditor({ satellite }: OrbitEditorProps) {
  const applyEdit = useApplyEdit();
  const values = orbitDisplayValues(satellite.orbit);
  const [presetId, setPresetId] = useState(DESIGN_ORBIT_PRESETS[1]?.id ?? DESIGN_ORBIT_PRESETS[0]!.id);

  const updateOrbitFields = (patch: Partial<{ altitudeKm: number; inclinationDeg: number; raanDeg: number; meanAnomalyDeg: number }>): string | null => {
    return applyEdit((design) => {
      const current = design.satellites.find((entry) => entry.id === satellite.id);
      if (current === undefined) throw new RangeError("Satellite no longer exists in this draft.");
      const currentValues = orbitDisplayValues(current.orbit);
      const orbit = createDesignSatelliteOrbitFromFields(current.orbit, {
        altitudeKm: patch.altitudeKm ?? currentValues.altitudeKm,
        inclinationDeg: patch.inclinationDeg ?? currentValues.inclinationDeg,
        raanDeg: patch.raanDeg ?? currentValues.raanDeg,
        meanAnomalyDeg: patch.meanAnomalyDeg ?? currentValues.meanAnomalyDeg,
      });
      return updateDesignSatellite(design, satellite.id, { orbit });
    });
  };

  const periodSeconds = computeOrbitalPeriodSeconds(satellite.orbit.semiMajorAxisMeters);
  const speed = computeCircularOrbitSpeedMetersPerSecond(satellite.orbit.semiMajorAxisMeters);

  return (
    <SectionCard
      title={`Orbital configuration · ${satellite.name}`}
      description="Values are validated by the shared circular-orbit model and propagated by the actual orbital mechanics engine. Presets are starting points; every field remains editable."
      explainId="design-orbit-editor"
      actions={
        <span className="inline-flex items-center gap-1 text-[9px] text-ink-faint">
          <Orbit aria-hidden="true" className="h-3 w-3 text-accent" /> circular orbit
        </span>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <SelectField
          label="Orbit preset"
          value={presetId}
          options={DESIGN_ORBIT_PRESETS.map((preset) => ({
            value: preset.id,
            label: preset.label,
          }))}
          onChange={(value) => {
            setPresetId(value);
            const preset = DESIGN_ORBIT_PRESETS.find((entry) => entry.id === value);
            const error = applyEdit((design) => applyOrbitPresetToSatellite(design, satellite.id, value));
            if (error === null && preset !== undefined) {
              // Preset description is shown in the help text below.
            }
          }}
          help={DESIGN_ORBIT_PRESETS.find((entry) => entry.id === presetId)?.description}
        />
        <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2 text-[10px] text-ink-muted">
          <div className="text-[9px] uppercase tracking-wide text-ink-faint">Calculated behavior</div>
          <div className="mt-1 font-mono text-[10px] text-ink">
            Period {formatNumber(periodSeconds / 60, 1)} min · Speed {formatNumber(speed / 1000, 2)} km/s
          </div>
          <div className="mt-0.5 text-[9px] text-ink-faint">
            Two-body circular propagation at this altitude; epoch orientation uses the design epoch UTC.
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <NumberField
          label="Altitude"
          unit="km (160–100,000)"
          value={Math.round(values.altitudeKm * 100) / 100}
          min={160}
          max={100000}
          step={10}
          help={PARAMETER_HELP.altitudeKm}
          onCommit={(value) => updateOrbitFields({ altitudeKm: value })}
        />
        <NumberField
          label="Semi-major axis"
          unit="km (from Earth center)"
          value={Math.round(values.semiMajorAxisKm * 100) / 100}
          min={160 + EARTH_MEAN_RADIUS_METERS / 1000}
          max={100000 + EARTH_MEAN_RADIUS_METERS / 1000}
          step={10}
          help={PARAMETER_HELP.semiMajorAxisKm}
          onCommit={(value) => {
            const altitudeKm = value - EARTH_MEAN_RADIUS_METERS / 1000;
            return updateOrbitFields({ altitudeKm });
          }}
        />
        <NumberField
          label="Inclination"
          unit="deg (0–180)"
          value={Math.round(values.inclinationDeg * 100) / 100}
          min={0}
          max={180}
          step={0.5}
          help={PARAMETER_HELP.inclinationDeg}
          onCommit={(value) => updateOrbitFields({ inclinationDeg: value })}
        />
        <NumberField
          label="RAAN"
          unit="deg (0–360)"
          value={Math.round(values.raanDeg * 100) / 100}
          min={0}
          max={360}
          step={1}
          help={PARAMETER_HELP.raanDeg}
          onCommit={(value) => updateOrbitFields({ raanDeg: value })}
        />
        <NumberField
          label="Initial orbital anomaly"
          unit="deg (0–360)"
          value={Math.round(values.meanAnomalyDeg * 100) / 100}
          min={0}
          max={360}
          step={1}
          help={PARAMETER_HELP.meanAnomalyDeg}
          onCommit={(value) => updateOrbitFields({ meanAnomalyDeg: value })}
        />
        <NumberField
          label="Eccentricity (unsupported)"
          unit="e = 0"
          value={0}
          min={0}
          max={0}
          step={0}
          disabled
          help="Not supported by the current engine: propagation models circular orbits only (eccentricity must be 0)."
          onCommit={() => "Eccentric orbits are not supported; eccentricity must remain 0."}
        />
      </div>
      <div className="mt-2 rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[9px] leading-relaxed text-ink-faint">
        <strong className="font-medium text-ink-muted">Argument of periapsis (not used):</strong> defined for elliptical
        orbits; because CONFLUX models circular orbits only, it is fixed at 0° and does not affect propagation.
        Elliptical orbit support is a documented model limitation, not a validation error in your design.
      </div>
    </SectionCard>
  );
}
