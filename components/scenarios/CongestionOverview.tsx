"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Orbit } from "lucide-react";
import {
  CONGESTED_ORBIT_DEFAULT_OPTIONS,
  CONGESTED_ORBIT_SCENARIO_ID,
} from "@/lib/scenarios/advancedScenarios";
import {
  assessOrbitalCongestion,
  DEFAULT_ORBITAL_CONGESTION_CONFIG,
  validateOrbitalCongestionConfig,
} from "@/lib/simulation/environment/orbitalCongestion";
import { cn } from "@/lib/utils/cn";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { CongestionStatus, OrbitalCongestionThresholds } from "@/types/environment";
import { Collapsible } from "@/components/ui/Collapsible";
import { ExplanationButton } from "@/components/education/ExplanationButton";

const INPUT_CLASS =
  "h-7 w-full min-w-0 rounded border border-line bg-void/60 px-1.5 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none";

const STATUS_STYLES: Record<CongestionStatus, string> = {
  low: "border-signal/30 bg-signal/10 text-signal",
  moderate: "border-warn/35 bg-warn/10 text-warn",
  high: "border-danger/35 bg-danger/10 text-danger",
};

function ThresholdField({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: string;
  step: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[9px] text-ink-faint">
      {label}
      <input
        type="number"
        min={0}
        step={step}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={INPUT_CLASS}
      />
    </label>
  );
}

/**
 * Orbital congestion indicators and user-defined thresholds. Uses the shared
 * pure congestion module. These indicators are density-based approximations,
 * explicitly not collision probability or conjunction predictions.
 */
export function CongestionOverview() {
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const loadScenario = useSimulationStore((state) => state.loadScenario);
  const layerVisible = useInterfaceStore((state) => state.layerVisibility.congestedOrbitalRegions);
  const toggleLayer = useInterfaceStore((state) => state.toggleLayer);
  const thresholdsOverride = useInterfaceStore((state) => state.congestionThresholds);
  const setCongestionThresholds = useInterfaceStore((state) => state.setCongestionThresholds);
  const resetCongestionThresholds = useInterfaceStore((state) => state.resetCongestionThresholds);
  const notify = useFeedbackStore((state) => state.notify);

  const baseConfig = activeScenario.advancedScenario?.congestion ?? DEFAULT_ORBITAL_CONGESTION_CONFIG;
  const effectiveConfig = useMemo(
    () => ({ ...baseConfig, ...(thresholdsOverride ?? {}) }),
    [baseConfig, thresholdsOverride],
  );
  const assessment = useMemo(
    () => assessOrbitalCongestion(satellites, effectiveConfig),
    [satellites, effectiveConfig],
  );

  const [densityWarning, setDensityWarning] = useState(
    String((thresholdsOverride ?? baseConfig).densityWarningPerBillionKm3),
  );
  const [densityHigh, setDensityHigh] = useState(
    String((thresholdsOverride ?? baseConfig).densityHighPerBillionKm3),
  );
  const [planeWarning, setPlaneWarning] = useState(
    String((thresholdsOverride ?? baseConfig).planeWarningSatellites),
  );
  const [planeHigh, setPlaneHigh] = useState(
    String((thresholdsOverride ?? baseConfig).planeHighSatellites),
  );
  const [thresholdError, setThresholdError] = useState<string | null>(null);

  const [planeCount, setPlaneCount] = useState(String(CONGESTED_ORBIT_DEFAULT_OPTIONS.planeCount));
  const [satellitesPerPlane, setSatellitesPerPlane] = useState(
    String(CONGESTED_ORBIT_DEFAULT_OPTIONS.satellitesPerPlane),
  );
  const [clusterSatellites, setClusterSatellites] = useState(
    String(CONGESTED_ORBIT_DEFAULT_OPTIONS.clusterSatellites),
  );
  const [populationError, setPopulationError] = useState<string | null>(null);

  const isCongestedOrbitScenario = activeScenario.id === CONGESTED_ORBIT_SCENARIO_ID;

  const applyThresholds = (): void => {
    const next: OrbitalCongestionThresholds = {
      densityWarningPerBillionKm3: Number(densityWarning),
      densityHighPerBillionKm3: Number(densityHigh),
      planeWarningSatellites: Number(planeWarning),
      planeHighSatellites: Number(planeHigh),
    };
    try {
      validateOrbitalCongestionConfig({ ...baseConfig, ...next });
    } catch (caught) {
      setThresholdError(caught instanceof Error ? caught.message : String(caught));
      return;
    }
    setThresholdError(null);
    setCongestionThresholds(next);
    notify({
      kind: "info",
      message: "Congestion thresholds updated.",
      detail: "Indicators recalculated from the live constellation. Simulation state is unchanged.",
    });
  };

  const resetThresholds = (): void => {
    resetCongestionThresholds();
    setDensityWarning(String(baseConfig.densityWarningPerBillionKm3));
    setDensityHigh(String(baseConfig.densityHighPerBillionKm3));
    setPlaneWarning(String(baseConfig.planeWarningSatellites));
    setPlaneHigh(String(baseConfig.planeHighSatellites));
    setThresholdError(null);
    notify({ kind: "info", message: "Congestion thresholds reset to scenario defaults." });
  };

  const applyPopulation = (): void => {
    setPopulationError(null);
    const options = {
      planeCount: Number(planeCount),
      satellitesPerPlane: Number(satellitesPerPlane),
      clusterSatellites: Number(clusterSatellites),
    };
    try {
      loadScenario(CONGESTED_ORBIT_SCENARIO_ID, { congestedOrbit: options });
      notify({
        kind: "info",
        message: "Constellation restarted with new orbital population.",
        detail: "Clock reset to T+00:00:00 and scenario events cleared.",
      });
    } catch (caught) {
      setPopulationError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  return (
    <div className="space-y-2.5" data-explain-id="scenario-congestion">
      <div className="flex items-start gap-2 rounded-md border border-line/70 bg-void/30 px-2.5 py-2">
        <Orbit aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
        <div className="min-w-0">
          <div className="text-[10px] font-medium text-ink">Orbital congestion indicators</div>
          <p className="mt-0.5 text-[9px] leading-relaxed text-ink-faint">
            {assessment.limitations} Not collision probability.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded border border-line/70 px-1.5 py-1.5">
          <div className="text-[9px] text-ink-faint">Satellites</div>
          <div className="mt-0.5 font-mono text-[11px] text-ink">{assessment.totalSatellitesAssessed}</div>
        </div>
        <div className="rounded border border-line/70 px-1.5 py-1.5">
          <div className="text-[9px] text-ink-faint">Highest density</div>
          <div className="mt-0.5 font-mono text-[11px] text-ink">
            {assessment.highestDensityPerBillionKm3.toFixed(3)}
          </div>
        </div>
        <div className="rounded border border-line/70 px-1.5 py-1.5">
          <div className="text-[9px] text-ink-faint">Flagged regions</div>
          <div className={cn(
            "mt-0.5 font-mono text-[11px]",
            assessment.congestedRegionIds.length === 0 ? "text-ink" : "text-warn",
          )}>
            {assessment.congestedRegionIds.length}
          </div>
        </div>
      </div>

      <div className="space-y-1">
        {assessment.regions.map((region) => {
          const flagged = assessment.congestedRegionIds.includes(region.id);
          return (
            <div
              key={region.id}
              className={cn(
                "rounded border px-2 py-1.5",
                flagged ? "border-warn/30 bg-warn/[0.04]" : "border-line/60 bg-panel/25",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-ink-muted">{region.label}</span>
                <span className={cn("rounded border px-1 py-0.5 font-mono text-[8px] uppercase", STATUS_STYLES[region.status])}>
                  {region.status}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-2 font-mono text-[9px] text-ink-faint">
                <span>sats {region.satelliteCount}</span>
                <span>{region.densityPerBillionKm3.toFixed(3)}/bn km³</span>
                <span>plane {region.busiestPlaneSatelliteCount}</span>
              </div>
            </div>
          );
        })}
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-[10px] text-ink-muted">
        <input
          type="checkbox"
          checked={layerVisible}
          onChange={() => toggleLayer("congestedOrbitalRegions")}
          className="h-3.5 w-3.5 accent-sky-400"
        />
        Show orbital region shells in 3D
      </label>

      <Collapsible
        title="Congestion thresholds"
        description="User-defined density and plane limits"
        className="rounded-md border border-line/70 bg-void/30 px-2.5 py-2"
      >
        <div className="grid grid-cols-2 gap-1.5">
          <ThresholdField
            label="Density warning (/bn km³)"
            value={densityWarning}
            step="0.01"
            onChange={setDensityWarning}
          />
          <ThresholdField
            label="Density high (/bn km³)"
            value={densityHigh}
            step="0.01"
            onChange={setDensityHigh}
          />
          <ThresholdField
            label="Plane warning (sats)"
            value={planeWarning}
            step="1"
            onChange={setPlaneWarning}
          />
          <ThresholdField
            label="Plane high (sats)"
            value={planeHigh}
            step="1"
            onChange={setPlaneHigh}
          />
        </div>
        {thresholdError !== null ? (
          <p role="alert" className="mt-1.5 text-[9px] leading-snug text-danger">{thresholdError}</p>
        ) : null}
        <div className="mt-2 flex gap-1.5">
          <button type="button" onClick={applyThresholds} className="cf-btn cf-btn-primary h-7 flex-1 text-[10px]">
            Apply thresholds
          </button>
          <button type="button" onClick={resetThresholds} className="cf-btn h-7 flex-1 text-[10px]">
            Reset
          </button>
        </div>
        <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
          Threshold changes update indicators and 3D shells only; they do not change the
          simulation. Scenario objectives use the scenario definition thresholds.
        </p>
      </Collapsible>

      {isCongestedOrbitScenario ? (
        <Collapsible
          title="Orbital population"
          description="Restart the scenario with a different constellation"
          className="rounded-md border border-line/70 bg-void/30 px-2.5 py-2"
        >
          <div className="grid grid-cols-3 gap-1.5">
            <ThresholdField label="Planes" value={planeCount} step="1" onChange={setPlaneCount} />
            <ThresholdField
              label="Sats / plane"
              value={satellitesPerPlane}
              step="1"
              onChange={setSatellitesPerPlane}
            />
            <ThresholdField
              label="Cluster sats"
              value={clusterSatellites}
              step="1"
              onChange={setClusterSatellites}
            />
          </div>
          {populationError !== null ? (
            <p role="alert" className="mt-1.5 text-[9px] leading-snug text-danger">{populationError}</p>
          ) : null}
          <button
            type="button"
            onClick={applyPopulation}
            className="cf-btn mt-2 h-7 w-full text-[10px]"
          >
            Apply & restart scenario
          </button>
          <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
            Bounds: 1–6 planes, 1–12 satellites per plane, 0–60 cluster satellites. Restarting
            resets the clock and clears events.
          </p>
        </Collapsible>
      ) : null}

      <div className="flex items-center gap-1.5 text-[9px] text-ink-faint">
        <AlertTriangle aria-hidden="true" className="h-3 w-3 text-warn" />
        <span>Density indicator only. Not collision probability.</span>
        <ExplanationButton explanationId="orbital-congestion" />
      </div>
    </div>
  );
}
