"use client";

import { useMemo, useState } from "react";
import { Calculator, Save, Trash2 } from "lucide-react";
import type { ManeuverType } from "@/types/sustainability";
import { useSustainabilityStore } from "@/store/sustainabilityStore";
import { cn } from "@/lib/utils/cn";
import { categoryLabel } from "@/lib/sustainability/catalog/ObjectClassification";
import { MANEUVER_TYPE_OPTIONS, maneuverTypeLabel } from "@/lib/sustainability/avoidance/ManeuverPlanner";
import { objectOrbitalParameters } from "@/lib/sustainability/propagation/ObjectPropagation";
import { Collapsible } from "@/components/ui/Collapsible";
import {
  BadgeChip,
  ConceptLinkButton,
  DataRow,
  EmptyNote,
  InlineNotice,
  NumberField,
  SectionCard,
  SelectField,
  TechnicalExplanationLevels,
  ToggleRow,
  formatKm,
  formatNumber,
  formatUtc,
  formatUtcShort,
  smallButtonClass,
} from "./ui";

function formatSigned(value: number, digits = 2, unit = ""): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}${unit ? ` ${unit}` : ""}`;
}

function elementsTableRow(
  label: string,
  before: number | null,
  after: number | null,
  formatter: (value: number) => string,
  changeFormatter: (value: number) => string,
) {
  return (
    <tr key={label} className="border-b border-line/50">
      <td className="py-1 pr-2 text-ink-faint">{label}</td>
      <td className="py-1 pr-2 text-right font-mono text-ink-muted">{before === null ? "—" : formatter(before)}</td>
      <td className="py-1 pr-2 text-right font-mono text-ink-muted">{after === null ? "—" : formatter(after)}</td>
      <td className="py-1 text-right font-mono text-ink">
        {before === null || after === null ? "—" : changeFormatter(after - before)}
      </td>
    </tr>
  );
}

export function AvoidancePanel() {
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const screeningResult = useSustainabilityStore((state) => state.screeningResult);
  const selectedConjunctionId = useSustainabilityStore((state) => state.selectedConjunctionId);
  const selectConjunction = useSustainabilityStore((state) => state.selectConjunction);
  const setActiveTab = useSustainabilityStore((state) => state.setActiveTab);
  const maneuverConfig = useSustainabilityStore((state) => state.maneuverConfig);
  const maneuverEvaluation = useSustainabilityStore((state) => state.maneuverEvaluation);
  const maneuverStatus = useSustainabilityStore((state) => state.maneuverStatus);
  const maneuverError = useSustainabilityStore((state) => state.maneuverError);
  const savedProposals = useSustainabilityStore((state) => state.savedManeuverProposals);
  const selectedSavedId = useSustainabilityStore((state) => state.selectedSavedProposalId);
  const prepareManeuverForConjunction = useSustainabilityStore((state) => state.prepareManeuverForConjunction);
  const setManeuverTarget = useSustainabilityStore((state) => state.setManeuverTarget);
  const updateManeuverConfig = useSustainabilityStore((state) => state.updateManeuverConfig);
  const evaluateManeuverForSelected = useSustainabilityStore((state) => state.evaluateManeuverForSelected);
  const saveManeuverProposal = useSustainabilityStore((state) => state.saveManeuverProposal);
  const discardManeuverProposal = useSustainabilityStore((state) => state.discardManeuverProposal);
  const selectSavedProposal = useSustainabilityStore((state) => state.selectSavedProposal);
  const deleteSavedProposal = useSustainabilityStore((state) => state.deleteSavedProposal);

  const allObjects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const selectedConjunction = useMemo(
    () =>
      screeningResult !== null && selectedConjunctionId !== null
        ? screeningResult.conjunctions.find((record) => record.id === selectedConjunctionId) ?? null
        : null,
    [screeningResult, selectedConjunctionId],
  );
  const budgetKey = `${maneuverConfig?.conjunctionId ?? "none"}:${maneuverConfig?.targetObjectId ?? "none"}`;
  const [budgetOverride, setBudgetOverride] = useState<{ key: string; enabled: boolean } | null>(null);
  const budgetEnabled =
    budgetOverride !== null && budgetOverride.key === budgetKey
      ? budgetOverride.enabled
      : maneuverConfig?.operationalDeltaVBudgetMps !== null;

  const targetObject = useMemo(
    () =>
      maneuverConfig === null
        ? null
        : allObjects.find((object) => object.id === maneuverConfig.targetObjectId) ?? null,
    [maneuverConfig, allObjects],
  );
  const otherObject = useMemo(() => {
    if (selectedConjunction === null || maneuverConfig === null) return null;
    const otherId =
      selectedConjunction.first.objectId === maneuverConfig.targetObjectId
        ? selectedConjunction.second.objectId
        : selectedConjunction.first.objectId;
    return allObjects.find((object) => object.id === otherId) ?? null;
  }, [selectedConjunction, maneuverConfig, allObjects]);

  const conjunctionOptions =
    screeningResult !== null
      ? screeningResult.conjunctions.map((record, index) => ({
          value: record.id,
          label: `#${index + 1} · ${record.first.name} ↔ ${record.second.name} · ${formatNumber(record.minimumSeparationMeters / 1_000, 2)} km`,
        }))
      : [];

  const leadMinutes =
    selectedConjunction !== null && maneuverConfig !== null
      ? Math.max(0, (selectedConjunction.closestApproachUnixSeconds - maneuverConfig.maneuverTimeUnixSeconds) / 60)
      : 30;
  const targetParameters = targetObject !== null ? objectOrbitalParameters(targetObject) : null;
  const evaluationReady = maneuverEvaluation !== null && maneuverEvaluation.status === "evaluated";
  const comparison = evaluationReady ? maneuverEvaluation : null;

  return (
    <div className="space-y-2.5">
      <InlineNotice tone="info">
        <span className="font-medium text-ink">Isolated simulation and educational planning tool.</span> This laboratory never
        commands a real spacecraft, modifies a real catalog record or changes a saved design. Maneuvers are
        <span className="text-ink"> simplified impulsive RTN or small element adjustments</span>, propagated with a documented two-body
        model after the burn; they are not flight-certified maneuver planning.
      </InlineNotice>

      <SectionCard title="1 · Choose conjunction & target object" subtitle="The conjunction comes from your screening results. You may modify either object in the isolated simulation.">
        {screeningResult === null || screeningResult.conjunctions.length === 0 ? (
          <div className="space-y-2">
            <EmptyNote>
              No conjunction is available. Run a conjunction screening in the Conjunctions tab and select a reported close
              approach first. The Avoidance Laboratory only evaluates a reported conjunction.
            </EmptyNote>
            <button type="button" onClick={() => setActiveTab("conjunctions")} className={smallButtonClass()}>
              Go to Conjunctions →
            </button>
          </div>
        ) : (
          <>
            <SelectField
              label="Selected conjunction"
              value={selectedConjunctionId ?? ""}
              onChange={(value) => {
                selectConjunction(value === "" ? null : value);
                if (value !== "") prepareManeuverForConjunction(value);
              }}
              options={conjunctionOptions}
            />
            {selectedConjunction !== null ? (
              <div className="mt-2 rounded border border-line bg-void/25 p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <BadgeChip tone="calc">GEOMETRIC CONJUNCTION</BadgeChip>
                  <span className="text-[10px] text-ink-muted">
                    {selectedConjunction.first.name} ↔ {selectedConjunction.second.name}
                  </span>
                  <span className="font-mono text-[10px] text-sky-200">
                    {formatNumber(selectedConjunction.minimumSeparationMeters / 1_000, 2)} km at CA
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-[9px] text-ink-faint">Object to modify (in simulation only):</span>
                  {[selectedConjunction.first, selectedConjunction.second].map((object) => {
                    const active = maneuverConfig?.targetObjectId === object.objectId;
                    return (
                      <button
                        key={object.objectId}
                        type="button"
                        onClick={() => {
                          if (maneuverConfig === null) {
                            prepareManeuverForConjunction(selectedConjunction.id, object.objectId);
                          } else {
                            setManeuverTarget(object.objectId);
                          }
                        }}
                        className={smallButtonClass(active)}
                        aria-pressed={active}
                      >
                        {object.name} · {categoryLabel(object.objectCategory)}
                        {object.origin === "hypothetical" ? " · SIM" : ""}
                      </button>
                    );
                  })}
                </div>
                {maneuverConfig === null ? (
                  <div className="mt-1.5">
                    <button
                      type="button"
                      onClick={() => prepareManeuverForConjunction(selectedConjunction.id)}
                      className={smallButtonClass(true)}
                    >
                      Prepare default maneuver configuration
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-1.5 text-[9px] text-ink-faint">Select a conjunction above to prepare a maneuver.</p>
            )}
          </>
        )}
      </SectionCard>

      {maneuverConfig !== null && selectedConjunction !== null ? (
        <>
          <SectionCard
            title="2 · Configure hypothetical maneuver"
            subtitle="Impulsive changes are applied to the propagated state at the maneuver time. All parameters stay in the isolated simulation."
            right={<BadgeChip tone="sim">SIMULATED</BadgeChip>}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <SelectField
                label="Maneuver model"
                value={maneuverConfig.maneuverType}
                onChange={(value) => updateManeuverConfig({ maneuverType: value as ManeuverType })}
                options={MANEUVER_TYPE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
              />
              <NumberField
                label="Lead time before closest approach"
                value={leadMinutes}
                onCommit={(minutes) =>
                  updateManeuverConfig({
                    maneuverTimeUnixSeconds: Math.max(
                      selectedConjunction.screeningStartUnixSeconds,
                      Math.min(
                        selectedConjunction.closestApproachUnixSeconds,
                        selectedConjunction.closestApproachUnixSeconds - minutes * 60,
                      ),
                    ),
                  })
                }
                min={0}
                max={Math.max(1, (selectedConjunction.closestApproachUnixSeconds - selectedConjunction.screeningStartUnixSeconds) / 60)}
                step={1}
                unit="min"
                hint={`Maneuver at ${formatUtc(maneuverConfig.maneuverTimeUnixSeconds)} · CA at ${formatUtc(selectedConjunction.closestApproachUnixSeconds)}`}
              />
            </div>
            <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
              {MANEUVER_TYPE_OPTIONS.find((option) => option.value === maneuverConfig.maneuverType)?.description}
            </p>

            {maneuverConfig.maneuverType === "along-track" ||
            maneuverConfig.maneuverType === "combined-rtn" ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <NumberField
                  label="Along-track Δv"
                  value={maneuverConfig.deltaVAlongTrackMps}
                  onCommit={(value) => updateManeuverConfig({ deltaVAlongTrackMps: value })}
                  min={-1000}
                  max={1000}
                  step={0.1}
                  unit="m/s"
                  hint="Positive accelerates along the velocity direction (raises semi-major axis and period); negative slows it."
                />
              </div>
            ) : null}
            {maneuverConfig.maneuverType === "radial" || maneuverConfig.maneuverType === "combined-rtn" ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <NumberField
                  label="Radial Δv"
                  value={maneuverConfig.deltaVRadialMps}
                  onCommit={(value) => updateManeuverConfig({ deltaVRadialMps: value })}
                  min={-1000}
                  max={1000}
                  step={0.1}
                  unit="m/s"
                  hint="Positive pushes outward from Earth; rotates the orbit and changes eccentricity."
                />
              </div>
            ) : null}
            {maneuverConfig.maneuverType === "cross-track" || maneuverConfig.maneuverType === "combined-rtn" ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <NumberField
                  label="Cross-track Δv"
                  value={maneuverConfig.deltaVCrossTrackMps}
                  onCommit={(value) => updateManeuverConfig({ deltaVCrossTrackMps: value })}
                  min={-1000}
                  max={1000}
                  step={0.1}
                  unit="m/s"
                  hint="Normal to the orbital plane; changes inclination and RAAN geometry."
                />
              </div>
            ) : null}
            {maneuverConfig.maneuverType === "element-adjustment" ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <NumberField
                  label="Δ semi-major axis"
                  value={maneuverConfig.deltaSemiMajorAxisKm}
                  onCommit={(value) => updateManeuverConfig({ deltaSemiMajorAxisKm: value })}
                  min={-100}
                  max={100}
                  step={0.5}
                  unit="km"
                />
                <NumberField
                  label="Δ eccentricity"
                  value={maneuverConfig.deltaEccentricity}
                  onCommit={(value) => updateManeuverConfig({ deltaEccentricity: value })}
                  min={-0.2}
                  max={0.2}
                  step={0.001}
                />
                <NumberField
                  label="Δ inclination"
                  value={maneuverConfig.deltaInclinationDeg}
                  onCommit={(value) => updateManeuverConfig({ deltaInclinationDeg: value })}
                  min={-5}
                  max={5}
                  step={0.01}
                  unit="deg"
                />
              </div>
            ) : null}

            <div className="mt-2 rounded border border-line/70 bg-void/25 p-2">
              <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                Resource & mission assumptions · ASSUMED
              </div>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                <NumberField
                  label="Assumed wet mass"
                  value={maneuverConfig.assumedWetMassKg}
                  onCommit={(value) => updateManeuverConfig({ assumedWetMassKg: value })}
                  min={1}
                  max={100000}
                  step={10}
                  unit="kg"
                />
                <NumberField
                  label="Assumed specific impulse"
                  value={maneuverConfig.assumedSpecificImpulseSeconds}
                  onCommit={(value) => updateManeuverConfig({ assumedSpecificImpulseSeconds: value })}
                  min={50}
                  max={10000}
                  step={10}
                  unit="s"
                />
                {budgetEnabled ? (
                  <NumberField
                    label="Operational Δv budget"
                    value={maneuverConfig.operationalDeltaVBudgetMps ?? 50}
                    onCommit={(value) => updateManeuverConfig({ operationalDeltaVBudgetMps: value })}
                    min={0}
                    max={1000}
                    step={1}
                    unit="m/s"
                    hint="Optional mission constraint; not a real operations command."
                  />
                ) : null}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <ToggleRow
                  checked={budgetEnabled}
                  onChange={(checked) => {
                    setBudgetOverride({ key: budgetKey, enabled: checked });
                    updateManeuverConfig({ operationalDeltaVBudgetMps: checked ? 50 : null });
                  }}
                  label="Check an operational Δv budget"
                  hint="Shows remaining budget and flags maneuvers above it (user-supplied constraint)."
                />
              </div>
              <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
                Propellant estimate uses the rocket equation with the ASSUMED user-supplied wet mass and specific impulse. Real
                spacecraft mass, propulsion performance and operational constraints are not known.
              </p>
            </div>

            {targetObject !== null ? (
              <div className="mt-2 rounded border border-line/70 bg-void/25 p-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                  Target object · {maneuverConfig.targetObjectId}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-medium text-ink">{targetObject.name}</span>
                  <BadgeChip tone={targetObject.origin === "real-catalog" ? "real" : "sim"}>
                    {targetObject.origin === "real-catalog" ? "REAL CATALOG (unchanged)" : "HYPOTHETICAL · SIMULATED"}
                  </BadgeChip>
                  <span className="text-[9px] text-ink-faint">
                    other object: {otherObject?.name ?? selectedConjunction.first.objectId === targetObject.id ? selectedConjunction.second.name : selectedConjunction.first.name}
                  </span>
                </div>
                <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
                  <dl>
                    <DataRow label="Mean altitude" value={targetParameters !== null ? formatKm(targetParameters.meanAltitudeKm * 1_000) : "Unavailable"} badge="CALCULATED" />
                    <DataRow label="Inclination" value={targetParameters !== null ? `${targetParameters.inclinationDeg.toFixed(2)}°` : "Unavailable"} />
                    <DataRow label="Eccentricity" value={targetParameters !== null ? targetParameters.eccentricity.toFixed(5) : "Unavailable"} />
                  </dl>
                  <dl>
                    <DataRow label="Orbital period" value={targetParameters !== null ? `${(targetParameters.orbitalPeriodSeconds / 60).toFixed(2)} min` : "Unavailable"} />
                    <DataRow label="Maneuver time" value={formatUtc(maneuverConfig.maneuverTimeUnixSeconds)} badge="CALCULATED" />
                    <DataRow label="Original CA" value={`${formatNumber(selectedConjunction.minimumSeparationMeters / 1_000, 2)} km at ${formatUtcShort(selectedConjunction.closestApproachUnixSeconds)}`} />
                  </dl>
                </div>
              </div>
            ) : null}

            {maneuverError !== null ? (
              <p className="mt-1.5 rounded border border-danger/40 bg-danger/[0.06] px-2 py-1 text-[9px] leading-relaxed text-danger">{maneuverError}</p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={maneuverStatus === "evaluating"}
                onClick={() => void evaluateManeuverForSelected()}
                className={smallButtonClass(true)}
              >
                <Calculator aria-hidden="true" className="h-3 w-3" />
                {maneuverStatus === "evaluating" ? "Evaluating…" : "Evaluate maneuver (isolated)"}
              </button>
              <button
                type="button"
                disabled={!evaluationReady}
                onClick={() => saveManeuverProposal()}
                className={smallButtonClass()}
              >
                <Save aria-hidden="true" className="h-3 w-3" />
                Save proposal
              </button>
              <button type="button" onClick={() => discardManeuverProposal()} className={smallButtonClass()}>
                Discard proposal
              </button>
            </div>
            <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
              Evaluating propagates both objects over the same post-maneuver comparison interval (maneuver time → screening end).
              Changing any input clears the previous evaluation so stale results are not shown as current.
            </p>
          </SectionCard>

          {maneuverEvaluation !== null ? (
            <SectionCard
              title="3 · Trajectory comparison & consequences"
              subtitle="Original and modified trajectories are propagated over the same comparison interval; the catalog record is never changed."
              right={<BadgeChip tone="sim">SIMULATED · catalogModified: false</BadgeChip>}
            >
              {maneuverEvaluation.status === "rejected" ? (
                <div className="rounded border border-danger/40 bg-danger/[0.06] p-2 text-[10px] leading-relaxed text-danger">
                  <span className="font-semibold">Maneuver rejected safely.</span> {maneuverEvaluation.rejectionReason ?? "Unsupported maneuver configuration."}
                  {maneuverEvaluation.validation.errors.length > 0 ? (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {maneuverEvaluation.validation.errors.map((error, index) => (
                        <li key={index}>{error}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              {comparison !== null ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    <div className="rounded border border-line bg-void/30 px-2 py-1.5">
                      <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Original CA (screening)</div>
                      <div className="mt-0.5 font-mono text-[12px] text-ink-muted">
                        {comparison.originalClosestApproach !== null ? formatKm(comparison.originalClosestApproach.separationMeters, 2) : "—"}
                      </div>
                      <div className="text-[8px] text-ink-faint">{formatUtcShort(comparison.originalClosestApproach?.unixSeconds ?? Number.NaN)}</div>
                    </div>
                    <div className="rounded border border-line bg-void/30 px-2 py-1.5">
                      <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Baseline CA (same interval)</div>
                      <div className="mt-0.5 font-mono text-[12px] text-sky-200">
                        {comparison.baselineClosestApproach !== null ? formatKm(comparison.baselineClosestApproach.separationMeters, 2) : "—"}
                      </div>
                      <div className="text-[8px] text-ink-faint">{formatUtcShort(comparison.baselineClosestApproach?.unixSeconds ?? Number.NaN)}</div>
                    </div>
                    <div className="rounded border border-line bg-void/30 px-2 py-1.5">
                      <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Modified CA</div>
                      <div className="mt-0.5 font-mono text-[12px] text-violet-200">
                        {comparison.modifiedClosestApproach !== null ? formatKm(comparison.modifiedClosestApproach.separationMeters, 2) : "—"}
                      </div>
                      <div className="text-[8px] text-ink-faint">{formatUtcShort(comparison.modifiedClosestApproach?.unixSeconds ?? Number.NaN)}</div>
                    </div>
                    <div className="rounded border border-line bg-void/30 px-2 py-1.5">
                      <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Miss distance change</div>
                      <div
                        className={cn(
                          "mt-0.5 font-mono text-[12px]",
                          (comparison.missDistanceChangeMeters ?? 0) > 0
                            ? "text-signal"
                            : (comparison.missDistanceChangeMeters ?? 0) < 0
                              ? "text-warn"
                              : "text-ink-muted",
                        )}
                      >
                        {comparison.missDistanceChangeMeters !== null ? `${formatSigned(comparison.missDistanceChangeMeters, 1)} m` : "—"}
                      </div>
                      <div className="text-[8px] text-ink-faint">
                        {comparison.missDistanceChangeMeters !== null ? `${formatSigned(comparison.missDistanceChangeMeters / 1_000, 3)} km vs same-interval baseline` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="rounded border border-line bg-void/25 p-2">
                      <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Maneuver & relative motion</div>
                      <dl className="mt-1">
                        <DataRow label="Model" value={maneuverTypeLabel(comparison.config.maneuverType)} />
                        <DataRow label="Δv magnitude" value={`${formatNumber(comparison.deltaVMagnitudeMps, 3)} m/s`} badge="CALCULATED" />
                        <DataRow label="Maneuver time" value={formatUtc(comparison.config.maneuverTimeUnixSeconds)} />
                        <DataRow label="Comparison interval" value={`${formatUtcShort(comparison.comparisonStartUnixSeconds)} → ${formatUtcShort(comparison.comparisonEndUnixSeconds)}`} />
                        <DataRow
                          label="Relative velocity change"
                          value={
                            comparison.relativeVelocityChangeMetersPerSecond !== null
                              ? `${formatSigned(comparison.relativeVelocityChangeMetersPerSecond, 2)} m/s`
                              : "—"
                          }
                        />
                        <DataRow
                          label="Modified relative velocity"
                          value={
                            comparison.modifiedClosestApproach !== null
                              ? `${formatNumber(comparison.modifiedClosestApproach.relativeVelocityMetersPerSecond / 1_000, 2)} km/s`
                              : "—"
                          }
                        />
                        <DataRow label="Catalog / design modified" value="false · isolated simulation" />
                      </dl>
                    </div>
                    <div className="rounded border border-line bg-void/25 p-2">
                      <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                        Modeled resource cost · ASSUMED
                      </div>
                      <dl className="mt-1">
                        <DataRow
                          label="Estimated propellant"
                          value={
                            comparison.resource.estimatedPropellantMassKg !== null
                              ? `${formatNumber(comparison.resource.estimatedPropellantMassKg, 3)} kg`
                              : "Not available"
                          }
                          badge="ASSUMED"
                        />
                        <DataRow label="Assumed wet mass" value={`${formatNumber(comparison.resource.assumedWetMassKg, 1)} kg`} />
                        <DataRow label="Assumed specific impulse" value={`${formatNumber(comparison.resource.assumedSpecificImpulseSeconds, 0)} s`} />
                        <DataRow
                          label="Operational Δv budget"
                          value={
                            comparison.resource.operationalDeltaVBudgetMps !== null
                              ? `${formatNumber(comparison.resource.operationalDeltaVBudgetMps, 1)} m/s`
                              : "Not set"
                          }
                        />
                        <DataRow
                          label="Remaining budget"
                          value={
                            comparison.resource.remainingOperationalDeltaVBudgetMps !== null
                              ? `${formatNumber(comparison.resource.remainingOperationalDeltaVBudgetMps, 2)} m/s`
                              : "Not set"
                          }
                        />
                        <DataRow
                          label="Within budget?"
                          value={
                            comparison.resource.withinOperationalBudget === null
                              ? "Not checked"
                              : comparison.resource.withinOperationalBudget
                                ? "Yes"
                                : "No — exceeds configured budget"
                          }
                        />
                      </dl>
                      <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">{comparison.resource.note}</p>
                    </div>
                  </div>

                  <div className="mt-2 overflow-x-auto rounded border border-line bg-void/25 p-2">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[9px] text-ink-faint">
                      <BadgeChip tone="calc">CALCULATED</BadgeChip>
                      <span>Orbit before vs after maneuver (two-body state at maneuver time)</span>
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true" className="inline-block h-0.5 w-4 bg-sky-400" /> original
                        <span aria-hidden="true" className="ml-2 inline-block h-0.5 w-4 bg-violet-400" /> modified
                      </span>
                    </div>
                    <table className="w-full min-w-[460px] border-collapse text-[9px]">
                      <thead>
                        <tr className="border-b border-line text-left text-ink-faint">
                          <th className="py-1 pr-2 font-medium">Element / metric</th>
                          <th className="py-1 pr-2 text-right font-medium">Original</th>
                          <th className="py-1 pr-2 text-right font-medium">Modified</th>
                          <th className="py-1 text-right font-medium">Change</th>
                        </tr>
                      </thead>
                      <tbody>
                        {elementsTableRow(
                          "Semi-major axis",
                          comparison.missionImpact.originalOrbitAtManeuver?.semiMajorAxisMeters ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.semiMajorAxisMeters ?? null,
                          (value) => formatKm(value, 1),
                          (value) => `${value >= 0 ? "+" : ""}${(value / 1_000).toFixed(2)} km`,
                        )}
                        {elementsTableRow(
                          "Eccentricity",
                          comparison.missionImpact.originalOrbitAtManeuver?.eccentricity ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.eccentricity ?? null,
                          (value) => value.toFixed(5),
                          (value) => formatSigned(value, 5),
                        )}
                        {elementsTableRow(
                          "Inclination",
                          comparison.missionImpact.originalOrbitAtManeuver?.inclinationDeg ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.inclinationDeg ?? null,
                          (value) => `${value.toFixed(3)}°`,
                          (value) => `${formatSigned(value, 3)}°`,
                        )}
                        {elementsTableRow(
                          "RAAN",
                          comparison.missionImpact.originalOrbitAtManeuver?.raanDeg ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.raanDeg ?? null,
                          (value) => `${value.toFixed(2)}°`,
                          (value) => `${formatSigned(value, 2)}°`,
                        )}
                        {elementsTableRow(
                          "Argument of periapsis",
                          comparison.missionImpact.originalOrbitAtManeuver?.argumentOfPeriapsisDeg ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.argumentOfPeriapsisDeg ?? null,
                          (value) => `${value.toFixed(2)}°`,
                          (value) => `${formatSigned(value, 2)}°`,
                        )}
                        {elementsTableRow(
                          "Orbital period",
                          comparison.missionImpact.originalOrbitAtManeuver?.periodSeconds ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.periodSeconds ?? null,
                          (value) => `${(value / 60).toFixed(2)} min`,
                          (value) => `${formatSigned(value, 1)} s`,
                        )}
                        {elementsTableRow(
                          "Perigee altitude",
                          comparison.missionImpact.originalOrbitAtManeuver?.perigeeAltitudeMeters ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.perigeeAltitudeMeters ?? null,
                          (value) => formatKm(value, 1),
                          (value) => `${formatSigned(value / 1_000, 2)} km`,
                        )}
                        {elementsTableRow(
                          "Apogee altitude",
                          comparison.missionImpact.originalOrbitAtManeuver?.apogeeAltitudeMeters ?? null,
                          comparison.missionImpact.modifiedOrbitAfterManeuver?.apogeeAltitudeMeters ?? null,
                          (value) => formatKm(value, 1),
                          (value) => `${formatSigned(value / 1_000, 2)} km`,
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="rounded border border-line bg-void/25 p-2">
                      <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                        Mission impact snapshot · CALCULATED
                      </div>
                      <dl className="mt-1">
                        <DataRow
                          label="Geometric ground coverage before"
                          value={
                            comparison.missionImpact.geometricGroundCoverageBefore !== null
                              ? `${(comparison.missionImpact.geometricGroundCoverageBefore * 100).toFixed(1)}%`
                              : "—"
                          }
                          badge="CALCULATED"
                        />
                        <DataRow
                          label="Geometric ground coverage after"
                          value={
                            comparison.missionImpact.geometricGroundCoverageAfter !== null
                              ? `${(comparison.missionImpact.geometricGroundCoverageAfter * 100).toFixed(1)}%`
                              : "—"
                          }
                        />
                        <DataRow
                          label="Coverage change"
                          value={
                            comparison.missionImpact.geometricGroundCoverageBefore !== null &&
                            comparison.missionImpact.geometricGroundCoverageAfter !== null
                              ? `${formatSigned(
                                  (comparison.missionImpact.geometricGroundCoverageAfter -
                                    comparison.missionImpact.geometricGroundCoverageBefore) *
                                    100,
                                  2,
                                )} percentage points`
                              : "—"
                          }
                        />
                      </dl>
                      <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">{comparison.missionImpact.coverageLabel}</p>
                      {comparison.missionImpact.tradeoffs.length > 0 ? (
                        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
                          {comparison.missionImpact.tradeoffs.map((tradeoff, index) => (
                            <li key={index}>{tradeoff}</li>
                          ))}
                        </ul>
                      ) : null}
                      <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">{comparison.missionImpact.note}</p>
                    </div>
                    <div className="rounded border border-line bg-void/25 p-2">
                      <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                        Trajectory samples
                      </div>
                      <dl className="mt-1">
                        <DataRow label="Original trajectory samples" value={String(comparison.originalTrajectorySamples.length)} badge="CALCULATED" />
                        <DataRow label="Modified trajectory samples" value={String(comparison.modifiedTrajectorySamples.length)} badge="CALCULATED" />
                        <DataRow
                          label="Burn state change"
                          value={
                            comparison.burnStateBefore !== null && comparison.burnStateAfter !== null
                              ? `|Δv| ${formatNumber(comparison.deltaVMagnitudeMps, 3)} m/s applied`
                              : "—"
                          }
                        />
                      </dl>
                      <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
                        The 3D scene draws the original (sky blue) and modified (violet) trajectories after evaluation when the
                        trajectories layer is on. The scene trajectory comparison is sampled in ECI; it is not an animation of a
                        burn.
                      </p>
                      {comparison.burnStateBefore !== null && comparison.burnStateAfter !== null ? (
                        <div className="mt-1 space-y-0.5 font-mono text-[8px] text-ink-faint">
                          <div>before pos: ({comparison.burnStateBefore.positionEciMeters.x.toFixed(0)}, {comparison.burnStateBefore.positionEciMeters.y.toFixed(0)}, {comparison.burnStateBefore.positionEciMeters.z.toFixed(0)}) m</div>
                          <div>after pos: ({comparison.burnStateAfter.positionEciMeters.x.toFixed(0)}, {comparison.burnStateAfter.positionEciMeters.y.toFixed(0)}, {comparison.burnStateAfter.positionEciMeters.z.toFixed(0)}) m</div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {comparison.warnings.length > 0 ? (
                    <ul className="mt-2 list-disc space-y-0.5 rounded border border-warn/35 bg-warn/[0.05] px-5 py-1.5 text-[9px] leading-relaxed text-warn">
                      {comparison.warnings.map((warning, index) => (
                        <li key={index}>{warning}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : null}
              <div className="mt-2">
                <Collapsible title="Maneuver model assumptions & limitations" description="How the isolated maneuver is applied and what it does not model.">
                  <ul className="list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
                    {maneuverEvaluation.limitations.map((limitation, index) => (
                      <li key={index}>{limitation}</li>
                    ))}
                  </ul>
                </Collapsible>
              </div>
            </SectionCard>
          ) : null}
        </>
      ) : null}

      <SectionCard
        title="Saved maneuver proposals (isolated, session-only)"
        subtitle="Saving stores an isolated proposal in this workspace's memory. It never modifies catalog records, saved designs or simulations."
        right={<BadgeChip tone="sim">{savedProposals.length} saved</BadgeChip>}
      >
        {savedProposals.length === 0 ? (
          <EmptyNote>No maneuver proposals saved. Evaluate a maneuver and click Save proposal to keep it in this workspace session.</EmptyNote>
        ) : (
          <ul className="space-y-1.5">
            {savedProposals.map((proposal) => {
              const evaluation = proposal.evaluation;
              const active = proposal.id === selectedSavedId;
              return (
                <li
                  key={proposal.id}
                  className={cn(
                    "rounded border px-2 py-1.5",
                    active ? "border-violet-400/55 bg-violet-400/[0.07]" : "border-line/60 bg-void/20",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-ink">
                        <span className="truncate">{proposal.id}</span>
                        <BadgeChip tone="sim">ISOLATED PROPOSAL</BadgeChip>
                      </div>
                      <div className="mt-0.5 text-[9px] text-ink-faint">
                        {evaluation.targetObjectName} ↔ {evaluation.otherObjectName} · {maneuverTypeLabel(evaluation.config.maneuverType)} · Δv{" "}
                        {formatNumber(evaluation.deltaVMagnitudeMps, 3)} m/s · saved {formatUtc(proposal.savedAtUnixSeconds)}
                      </div>
                      <div className="mt-0.5 font-mono text-[9px] text-ink-muted">
                        miss distance change {evaluation.missDistanceChangeMeters !== null ? `${formatSigned(evaluation.missDistanceChangeMeters, 1)} m` : "—"} · modified CA{" "}
                        {evaluation.modifiedClosestApproach !== null ? formatKm(evaluation.modifiedClosestApproach.separationMeters, 2) : "—"}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => selectSavedProposal(proposal.id)} className={smallButtonClass(active)}>
                        {active ? "Loaded" : "Load"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSavedProposal(proposal.id)}
                        className={smallButtonClass()}
                        aria-label={`Delete saved proposal ${proposal.id}`}
                      >
                        <Trash2 aria-hidden="true" className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Avoidance concepts · three levels" subtitle="Click a level tab to change depth.">
        <TechnicalExplanationLevels
          levels={{
            foundational: (
              <>
                <p>
                  To avoid a close approach, a spacecraft can make a small velocity change (a maneuver) before the encounter. Even
                  a small push changes its orbit slightly, so its path and arrival time at the encounter changes. The question is
                  whether the new trajectory increases separation enough while keeping the mission feasible.
                </p>
                <p>
                  Avoidance maneuvers are not free: they use propellant and can change coverage, timing and orbital lifetime.
                </p>
              </>
            ),
            intermediate: (
              <>
                <p>
                  The maneuver is modeled as an impulsive change in the local radial–along-track–normal (RTN) frame at the maneuver
                  time. Along-track Δv changes semi-major axis and orbital period, shifting the object along its orbit. Radial Δv
                  changes eccentricity and rotates the orbit; cross-track Δv changes inclination and RAAN geometry. A small element
                  adjustment option applies instantaneous changes to semi-major axis, eccentricity and inclination.
                </p>
                <p>
                  The new state is propagated with a two-body Kepler model and closest approach is recalculated over the same
                  post-maneuver interval as the original-trajectory baseline. Propellant use is estimated with the rocket equation
                  from ASSUMED wet mass and specific impulse. A single-snapshot geometric coverage check shows one possible mission
                  effect; it is not availability or service performance.
                </p>
              </>
            ),
            advanced: (
              <>
                <p>
                  The pre-burn state comes from SGP4 for real catalog objects or the two-body model for hypothetical objects. The
                  impulse is added in ECI using RTN unit vectors computed from the propagated state; the resulting position and
                  velocity are converted to osculating two-body elements and propagated over the comparison interval. The same
                  golden-section closest-approach search is used for the baseline post-burn interval and the modified trajectory.
                </p>
                <p>
                  Limitations: impulsive (zero-duration) burns, no finite-burn thrust profile, no attitude or execution error, no
                  covariance-based probability, no drag or J2 effects, no station-keeping or mission scheduling. A real avoidance
                  decision requires certified conjunction assessment, tracking updates, operational constraints and approval. CONFLUX
                  never applies a proposal to catalog records or saved designs.
                </p>
              </>
            ),
          }}
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <ConceptLinkButton explanationId="orbital-maneuver" />
          <ConceptLinkButton explanationId="engineering-tradeoffs" />
        </div>
      </SectionCard>
    </div>
  );
}
