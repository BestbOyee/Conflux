"use client";

import { useMemo, useState } from "react";
import { Copy, MapPin, Plus, Radar, Satellite, Trash2 } from "lucide-react";
import {
  DESIGN_ORBIT_PRESETS,
  DESIGN_SATELLITE_CATEGORIES,
  addDesignGroundStation,
  addDesignSatellite,
  calculateDesignCost,
  classifyDesignComponents,
  duplicateDesignGroundStation,
  duplicateDesignSatellite,
  orbitDisplayValues,
  removeDesignGroundStation,
  removeDesignSatellite,
  totalConfiguredCapacityMbps,
  updateDesignGroundStation,
  updateDesignSatellite,
  validateDesignBeforeEvaluation,
} from "@/lib/simulation/design/designConfig";
import { degToRad, radToDeg } from "@/lib/simulation/shared/units";
import { useDesignStore } from "@/store/designStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import type { EngineeringDesign } from "@/types/design";
import type { SatelliteCategory } from "@/types/space";
import type { DesignSceneSelection } from "./DesignScene";
import { GeographicPicker } from "./GeographicPicker";
import { Badge, NumberField, SectionCard, SelectField, TextField, formatCost, formatNumber } from "./ui";
import { useApplyEdit } from "./useDesignEditing";

interface InfrastructureStageProps {
  design: EngineeringDesign;
  baselineDesign: EngineeringDesign;
  selected: DesignSceneSelection | null;
  onSelect: (selection: DesignSceneSelection | null) => void;
  onConfigureOrbit: (satelliteId: string) => void;
  placementMode: boolean;
  onStartGlobePlacement: () => void;
  onCancelGlobePlacement: () => void;
}

function changeBadge(change: "existing" | "added" | "modified"): React.ReactNode {
  if (change === "added") return <Badge tone="good">Added</Badge>;
  if (change === "modified") return <Badge tone="warn">Modified</Badge>;
  return <Badge>Existing</Badge>;
}

export function InfrastructureStage({
  design,
  baselineDesign,
  selected,
  onSelect,
  onConfigureOrbit,
  placementMode,
  onStartGlobePlacement,
  onCancelGlobePlacement,
}: InfrastructureStageProps) {
  const applyEdit = useApplyEdit();
  const notify = useFeedbackStore((state) => state.notify);
  const classification = useMemo(
    () => classifyDesignComponents(design, baselineDesign),
    [design, baselineDesign],
  );
  const satChanges = new Map(
    classification.satellites.map((entry) => [entry.definition.id, entry.change]),
  );
  const stationChanges = new Map(
    classification.groundStations.map((entry) => [entry.station.id, entry.change]),
  );
  const cost = calculateDesignCost(design);
  const capacity = totalConfiguredCapacityMbps(design);
  const validation = validateDesignBeforeEvaluation(design);
  const remaining = design.budget.totalBudget - cost.totalCost;

  const selectedSatellite =
    selected?.kind === "satellite"
      ? design.satellites.find((satellite) => satellite.id === selected.id) ?? null
      : null;
  const selectedStation =
    selected?.kind === "ground-station"
      ? design.groundStations.find((station) => station.id === selected.id) ?? null
      : null;

  const [newSatelliteCategory, setNewSatelliteCategory] = useState<SatelliteCategory>("communication");
  const [newSatellitePreset, setNewSatellitePreset] = useState(DESIGN_ORBIT_PRESETS[1]?.id ?? DESIGN_ORBIT_PRESETS[0]!.id);
  const [newStationLat, setNewStationLat] = useState(15);
  const [newStationLon, setNewStationLon] = useState(20);
  const [newStationName, setNewStationName] = useState("");

  const handleAddSatellite = (): void => {
    const current = useDesignStore.getState().currentDesign;
    if (current === null) return;
    try {
      const result = addDesignSatellite(current, {
        category: newSatelliteCategory,
        presetId: newSatellitePreset,
      });
      useDesignStore.getState().updateCurrentDesign(() => result.design);
      onSelect({ kind: "satellite", id: result.satellite.id });
      notify({
        kind: "success",
        message: `Added ${result.satellite.name}.`,
        detail: "The new satellite is a draft change and is marked Added in the preview until saved.",
      });
    } catch (error) {
      notify({
        kind: "error",
        message: "Could not add satellite.",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleDuplicateSatellite = (satelliteId: string): void => {
    const current = useDesignStore.getState().currentDesign;
    if (current === null) return;
    try {
      const result = duplicateDesignSatellite(current, satelliteId);
      useDesignStore.getState().updateCurrentDesign(() => result.design);
      onSelect({ kind: "satellite", id: result.satellite.id });
      notify({ kind: "success", message: `Duplicated as ${result.satellite.name}.` });
    } catch (error) {
      notify({ kind: "error", message: "Could not duplicate satellite.", detail: error instanceof Error ? error.message : String(error) });
    }
  };

  const handleRemoveSatellite = (satelliteId: string): void => {
    const error = applyEdit((current) => removeDesignSatellite(current, satelliteId));
    if (error !== null) {
      notify({ kind: "error", message: "Could not remove satellite.", detail: error });
      return;
    }
    if (selected?.kind === "satellite" && selected.id === satelliteId) onSelect(null);
  };

  const handleAddStation = (latitudeDeg: number, longitudeDeg: number): void => {
    const current = useDesignStore.getState().currentDesign;
    if (current === null) return;
    try {
      const result = addDesignGroundStation(current, {
        latitudeDeg,
        longitudeDeg,
        name: newStationName.trim() || undefined,
      });
      useDesignStore.getState().updateCurrentDesign(() => result.design);
      onSelect({ kind: "ground-station", id: result.station.id });
      setNewStationName("");
      notify({
        kind: "success",
        message: `Added ${result.station.name} at ${latitudeDeg.toFixed(2)}°, ${longitudeDeg.toFixed(2)}°.`,
      });
    } catch (error) {
      notify({ kind: "error", message: "Could not add ground station.", detail: error instanceof Error ? error.message : String(error) });
    }
  };

  const handleDuplicateStation = (stationId: string): void => {
    const current = useDesignStore.getState().currentDesign;
    if (current === null) return;
    try {
      const result = duplicateDesignGroundStation(current, stationId);
      useDesignStore.getState().updateCurrentDesign(() => result.design);
      onSelect({ kind: "ground-station", id: result.station.id });
      notify({ kind: "success", message: `Duplicated as ${result.station.name}.` });
    } catch (error) {
      notify({ kind: "error", message: "Could not duplicate station.", detail: error instanceof Error ? error.message : String(error) });
    }
  };

  const handleRemoveStation = (stationId: string): void => {
    const error = applyEdit((current) => removeDesignGroundStation(current, stationId));
    if (error !== null) {
      notify({ kind: "error", message: "Could not remove ground station.", detail: error });
      return;
    }
    if (selected?.kind === "ground-station" && selected.id === stationId) onSelect(null);
  };

  return (
    <div className="space-y-3">
      <SectionCard title="Resource summary" description="Live totals from the current draft. Exceeding a budget or count limit is shown as a constraint violation; values are never silently reduced.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
            <div className="text-[9px] uppercase tracking-wide text-ink-faint">Estimated cost</div>
            <div className="mt-0.5 font-mono text-[13px] font-semibold text-ink">{formatCost(cost.totalCost)}</div>
            <div className="text-[9px] text-ink-faint">Sat {formatNumber(cost.satelliteCost)} · GS {formatNumber(cost.groundStationCost)} · Upg {formatNumber(cost.capacityUpgradeCost)}</div>
          </div>
          <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
            <div className="text-[9px] uppercase tracking-wide text-ink-faint">Remaining budget</div>
            <div className={`mt-0.5 font-mono text-[13px] font-semibold ${remaining < 0 ? "text-danger" : "text-ink"}`}>
              {formatCost(remaining)}
            </div>
            <div className="text-[9px] text-ink-faint">Budget {formatCost(design.budget.totalBudget)}</div>
          </div>
          <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
            <div className="text-[9px] uppercase tracking-wide text-ink-faint">Satellites</div>
            <div className="mt-0.5 font-mono text-[13px] font-semibold text-ink">
              {design.satellites.length} / {design.budget.maxSatellites}
            </div>
            <div className="text-[9px] text-ink-faint">Maximum allowed</div>
          </div>
          <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
            <div className="text-[9px] uppercase tracking-wide text-ink-faint">Ground stations</div>
            <div className="mt-0.5 font-mono text-[13px] font-semibold text-ink">
              {design.groundStations.length} / {design.budget.maxGroundStations}
            </div>
            <div className="text-[9px] text-ink-faint">Maximum allowed</div>
          </div>
          <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
            <div className="text-[9px] uppercase tracking-wide text-ink-faint">Configured capacity</div>
            <div className="mt-0.5 font-mono text-[13px] font-semibold text-ink">{formatNumber(capacity.total, 0)} Mbps</div>
            <div className="text-[9px] text-ink-faint">Sat {formatNumber(capacity.satellite, 0)} · GS {formatNumber(capacity.station, 0)}</div>
          </div>
          <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
            <div className="text-[9px] uppercase tracking-wide text-ink-faint">Configuration checks</div>
            <div className={`mt-0.5 text-[12px] font-semibold ${validation.valid ? "text-signal" : "text-warn"}`}>
              {validation.valid ? "No blocking issues" : `${validation.violations.length} issue(s)`}
            </div>
            <div className="text-[9px] text-ink-faint">Full evaluation checks run before evaluation</div>
          </div>
        </div>
        {validation.violations.length > 0 ? (
          <ul className="mt-2 list-inside list-disc space-y-0.5 rounded border border-warn/30 bg-warn/[0.06] px-2.5 py-2 text-[10px] text-warn">
            {validation.violations.map((violation) => (
              <li key={violation}>{violation}</li>
            ))}
          </ul>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Satellites"
        description="Build the constellation from existing satellite categories and circular orbital configurations. Select a satellite to edit its operational properties or open its orbit configuration."
        explainId="design-satellite-inventory"
        actions={
          <div className="flex flex-wrap items-end gap-1.5">
            <div className="w-[128px]">
              <SelectField
                label="Category"
                value={newSatelliteCategory}
                options={DESIGN_SATELLITE_CATEGORIES}
                onChange={(value) => setNewSatelliteCategory(value as SatelliteCategory)}
              />
            </div>
            <div className="w-[154px]">
              <SelectField
                label="Orbit preset"
                value={newSatellitePreset}
                options={DESIGN_ORBIT_PRESETS.map((preset) => ({ value: preset.id, label: preset.label }))}
                onChange={setNewSatellitePreset}
              />
            </div>
            <button type="button" onClick={handleAddSatellite} className="cf-btn cf-btn-primary h-8 text-[10px]">
              <Plus aria-hidden="true" className="h-3.5 w-3.5" /> Add satellite
            </button>
          </div>
        }
      >
        {design.satellites.length === 0 ? (
          <div className="rounded-md border border-dashed border-line px-3 py-5 text-center text-[11px] text-ink-muted">
            No satellites yet. Add one above or start from the baseline library.
          </div>
        ) : (
          <div className="cf-scroll-region grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
            {design.satellites.map((satellite) => {
              const change = satChanges.get(satellite.id) ?? "existing";
              const orbit = orbitDisplayValues(satellite.orbit);
              const isSelected = selected?.kind === "satellite" && selected.id === satellite.id;
              return (
                <div
                  key={satellite.id}
                  className={`flex items-start gap-2 rounded-md border px-2 py-1.5 transition-colors ${
                    isSelected ? "border-accent/50 bg-accent/[0.07]" : "border-line/70 bg-panel-inset/60 hover:border-line-strong"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect({ kind: "satellite", id: satellite.id })}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Satellite aria-hidden="true" className="h-3 w-3 shrink-0 text-accent" />
                      <span className="truncate text-[11px] font-medium text-ink">{satellite.name}</span>
                      {changeBadge(change)}
                    </div>
                    <div className="mt-0.5 truncate text-[9px] text-ink-faint">
                      {satellite.category} · {formatNumber(orbit.altitudeKm, 0)} km · {formatNumber(orbit.inclinationDeg, 1)}° · RAAN {formatNumber(orbit.raanDeg, 1)}° · {formatNumber(satellite.communicationCapacityMbps, 0)} Mbps
                    </div>
                  </button>
                  <div className="flex shrink-0 gap-0.5">
                    <button
                      type="button"
                      title="Duplicate satellite"
                      aria-label={`Duplicate ${satellite.name}`}
                      onClick={() => handleDuplicateSatellite(satellite.id)}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-white/[0.06] hover:text-ink"
                    >
                      <Copy aria-hidden="true" className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Remove satellite"
                      aria-label={`Remove ${satellite.name}`}
                      onClick={() => handleRemoveSatellite(satellite.id)}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 aria-hidden="true" className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedSatellite !== null ? (
          <div className="mt-3 rounded-md border border-accent/25 bg-panel-inset p-2.5" data-explain-id="design-satellite-editor">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-ink">Selected satellite · {selectedSatellite.name}</div>
              <button
                type="button"
                onClick={() => onConfigureOrbit(selectedSatellite.id)}
                className="cf-btn h-7 text-[10px]"
              >
                Configure orbit →
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <TextField
                label="Satellite name"
                value={selectedSatellite.name}
                onChange={(value) => {
                  const error = applyEdit((current) => updateDesignSatellite(current, selectedSatellite.id, { name: value }));
                  if (error !== null) notify({ kind: "error", message: "Invalid satellite name.", detail: error });
                }}
              />
              <SelectField
                label="Category"
                value={selectedSatellite.category}
                options={DESIGN_SATELLITE_CATEGORIES}
                onChange={(value) => {
                  const error = applyEdit((current) =>
                    updateDesignSatellite(current, selectedSatellite.id, { category: value as SatelliteCategory }),
                  );
                  if (error !== null) notify({ kind: "error", message: "Could not change category.", detail: error });
                }}
              />
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <NumberField
                label="Communication capacity"
                unit="Mbps"
                value={selectedSatellite.communicationCapacityMbps}
                min={1}
                max={1_000_000}
                step={100}
                help="Maximum data rate this satellite can carry on one link; shared by all links attached to it."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignSatellite(current, selectedSatellite.id, { communicationCapacityMbps: value }),
                  )
                }
              />
              <NumberField
                label="Communication range"
                unit="km"
                value={Math.round((selectedSatellite.communicationRangeMeters / 1000) * 100) / 100}
                min={1}
                max={200_000}
                step={100}
                help="Maximum modeled line-of-sight link distance. Links also need clearance above the minimum elevation and a clear path."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignSatellite(current, selectedSatellite.id, {
                      communicationRangeMeters: value * 1000,
                    }),
                  )
                }
              />
              <NumberField
                label="Battery capacity"
                unit="Wh"
                value={selectedSatellite.powerCapacityWh}
                min={1}
                max={1_000_000}
                step={100}
                help="Stored energy capacity in the simplified power model."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignSatellite(current, selectedSatellite.id, { powerCapacityWh: value }),
                  )
                }
              />
              <NumberField
                label="Power consumption"
                unit="W"
                value={selectedSatellite.powerConsumptionRateWatts}
                min={1}
                max={100_000}
                step={10}
                help="Continuous load used to deplete battery energy in the simplified power model."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignSatellite(current, selectedSatellite.id, { powerConsumptionRateWatts: value }),
                  )
                }
              />
              <NumberField
                label="Power generation"
                unit="W"
                value={selectedSatellite.powerGenerationRateWatts}
                min={0}
                max={100_000}
                step={10}
                help="Charging rate used by the simplified power model."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignSatellite(current, selectedSatellite.id, { powerGenerationRateWatts: value }),
                  )
                }
              />
              <NumberField
                label="Operational power threshold"
                unit="Wh"
                value={selectedSatellite.operationalPowerThresholdWh}
                min={0}
                max={1_000_000}
                step={50}
                help="Reserve below which the model may treat the satellite as power-limited."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignSatellite(current, selectedSatellite.id, { operationalPowerThresholdWh: value }),
                  )
                }
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[9px] text-ink-faint">
              <span>
                Orbit: {formatNumber(orbitDisplayValues(selectedSatellite.orbit).altitudeKm, 0)} km ·{" "}
                {formatNumber(orbitDisplayValues(selectedSatellite.orbit).inclinationDeg, 1)}° inclination · epoch UTC{" "}
                {new Date(selectedSatellite.orbit.epochUnixSeconds * 1000).toISOString().slice(0, 16).replace("T", " ")}
              </span>
              <span>ID: {selectedSatellite.id}</span>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-[10px] text-ink-faint">Select a satellite above to edit its name, category, capacity, range, and power properties. Orbital parameters are in Stage 3.</p>
        )}
      </SectionCard>

      <SectionCard
        title="Ground stations"
        description="Place stations on the 3D globe or with the interactive geographic picker. Coordinates convert through the same geodetic → ECEF → ECI transforms used by the simulation."
        explainId="design-ground-station-inventory"
        actions={
          <button
            type="button"
            onClick={placementMode ? onCancelGlobePlacement : onStartGlobePlacement}
            className={placementMode ? "cf-btn cf-btn-primary h-8 text-[10px]" : "cf-btn h-8 text-[10px]"}
            data-explain-id="design-globe-placement"
          >
            <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
            {placementMode ? "Placing — click globe (cancel)" : "Place on 3D globe"}
          </button>
        }
      >
        {placementMode ? (
          <div className="mb-2 rounded-md border border-accent/35 bg-accent/[0.08] px-2.5 py-2 text-[10px] text-accent-strong">
            Click anywhere on the globe in the 3D preview to add a ground station at that surface location.
            The click is converted from scene coordinates to latitude/longitude using the current preview epoch.
          </div>
        ) : null}

        <div className="rounded-md border border-line/70 bg-panel-inset p-2.5">
          <div className="mb-1.5 text-[10px] font-semibold text-ink">Add a ground station with the geographic picker</div>
          <div className="grid gap-2 lg:grid-cols-[1fr_1.15fr]">
            <div className="space-y-2">
              <TextField
                label="New station name (optional)"
                value={newStationName}
                onChange={setNewStationName}
                placeholder="Auto-named from existing stations"
              />
              <div className="rounded border border-line/60 px-2 py-1.5 text-[9px] leading-snug text-ink-faint">
                New stations use the lab defaults: 800 Mbps capacity, 10° minimum elevation, 2,600 km range, operational status. Edit them after adding.
              </div>
              <button type="button" onClick={() => handleAddStation(newStationLat, newStationLon)} className="cf-btn cf-btn-primary h-8 w-full text-[10px]">
                <Plus aria-hidden="true" className="h-3.5 w-3.5" /> Add station at selected coordinates
              </button>
            </div>
            <GeographicPicker
              latitudeDeg={newStationLat}
              longitudeDeg={newStationLon}
              onChange={(lat, lon) => {
                setNewStationLat(lat);
                setNewStationLon(lon);
              }}
              name="new-station"
            />
          </div>
        </div>

        {design.groundStations.length === 0 ? (
          <div className="mt-2 rounded-md border border-dashed border-line px-3 py-4 text-center text-[11px] text-ink-muted">
            No ground stations yet. Satellites can still orbit, but no satellite-ground links or ground-network coverage exist without a station.
          </div>
        ) : (
          <div className="cf-scroll-region mt-2 grid max-h-56 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
            {design.groundStations.map((station) => {
              const change = stationChanges.get(station.id) ?? "existing";
              const isSelected = selected?.kind === "ground-station" && selected.id === station.id;
              return (
                <div
                  key={station.id}
                  className={`flex items-start gap-2 rounded-md border px-2 py-1.5 transition-colors ${
                    isSelected ? "border-accent/50 bg-accent/[0.07]" : "border-line/70 bg-panel-inset/60 hover:border-line-strong"
                  }`}
                >
                  <button type="button" onClick={() => onSelect({ kind: "ground-station", id: station.id })} className="min-w-0 flex-1 text-left">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Radar aria-hidden="true" className="h-3 w-3 shrink-0 text-accent" />
                      <span className="truncate text-[11px] font-medium text-ink">{station.name}</span>
                      {changeBadge(change)}
                      <Badge tone={station.status === "operational" ? "good" : station.status === "degraded" ? "warn" : "bad"}>
                        {station.status}
                      </Badge>
                    </div>
                    <div className="mt-0.5 truncate text-[9px] text-ink-faint">
                      {formatNumber(radToDeg(station.latitudeRad), 2)}°, {formatNumber(radToDeg(station.longitudeRad), 2)}° ·{" "}
                      elev ≥ {formatNumber(radToDeg(station.minimumElevationRad), 1)}° · {formatNumber(station.communicationCapacityMbps, 0)} Mbps
                    </div>
                  </button>
                  <div className="flex shrink-0 gap-0.5">
                    <button
                      type="button"
                      title="Duplicate ground station"
                      aria-label={`Duplicate ${station.name}`}
                      onClick={() => handleDuplicateStation(station.id)}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-white/[0.06] hover:text-ink"
                    >
                      <Copy aria-hidden="true" className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Remove ground station"
                      aria-label={`Remove ${station.name}`}
                      onClick={() => handleRemoveStation(station.id)}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 aria-hidden="true" className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedStation !== null ? (
          <div className="mt-3 rounded-md border border-accent/25 bg-panel-inset p-2.5" data-explain-id="design-ground-station-editor">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-ink">Selected ground station · {selectedStation.name}</div>
              <Badge tone="info">Earth-fixed coordinates</Badge>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <TextField
                label="Station name"
                value={selectedStation.name}
                onChange={(value) => {
                  const error = applyEdit((current) =>
                    updateDesignGroundStation(current, selectedStation.id, { name: value }),
                  );
                  if (error !== null) notify({ kind: "error", message: "Invalid station name.", detail: error });
                }}
              />
              <SelectField
                label="Operational status"
                value={selectedStation.status}
                options={[
                  { value: "operational", label: "Operational" },
                  { value: "degraded", label: "Degraded" },
                  { value: "offline", label: "Offline" },
                ]}
                onChange={(value) => {
                  const error = applyEdit((current) =>
                    updateDesignGroundStation(current, selectedStation.id, {
                      status: value as "operational" | "degraded" | "offline",
                    }),
                  );
                  if (error !== null) notify({ kind: "error", message: "Could not change status.", detail: error });
                }}
                help="Offline stations do not form new links but stay in the design and can be restored."
              />
              <NumberField
                label="Communication capacity"
                unit="Mbps"
                value={selectedStation.communicationCapacityMbps}
                min={1}
                max={1_000_000}
                step={100}
                help="Maximum data rate on one station link."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignGroundStation(current, selectedStation.id, { communicationCapacityMbps: value }),
                  )
                }
              />
              <NumberField
                label="Minimum elevation"
                unit="deg (0–90)"
                value={Math.round(radToDeg(selectedStation.minimumElevationRad) * 100) / 100}
                min={0}
                max={90}
                step={1}
                help="The satellite must be at least this high above the local horizon for a link."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignGroundStation(current, selectedStation.id, { minimumElevationRad: degToRad(value) }),
                  )
                }
              />
              <NumberField
                label="Communication range"
                unit="km"
                value={Math.round((selectedStation.communicationRangeMeters / 1000) * 100) / 100}
                min={1}
                max={200_000}
                step={100}
                help="Maximum modeled link distance from this station."
                onCommit={(value) =>
                  applyEdit((current) =>
                    updateDesignGroundStation(current, selectedStation.id, { communicationRangeMeters: value * 1000 }),
                  )
                }
              />
            </div>
            <div className="mt-3">
              <GeographicPicker
                latitudeDeg={radToDeg(selectedStation.latitudeRad)}
                longitudeDeg={radToDeg(selectedStation.longitudeRad)}
                onChange={(lat, lon) => {
                  const error = applyEdit((current) =>
                    updateDesignGroundStation(current, selectedStation.id, {
                      latitudeRad: degToRad(lat),
                      longitudeRad: degToRad(lon),
                    }),
                  );
                  if (error !== null) notify({ kind: "error", message: "Invalid station location.", detail: error });
                }}
                name={selectedStation.name}
              />
            </div>
          </div>
        ) : (
          <p className="mt-2 text-[10px] text-ink-faint">Select a station to rename it, change its status/capacity/elevation, or move it with the geographic picker.</p>
        )}
      </SectionCard>
    </div>
  );
}
