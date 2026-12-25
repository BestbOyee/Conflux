"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pause, Play, RotateCcw, Satellite, StepForward } from "lucide-react";
import {
  DIGITAL_TWIN_ASSUMPTION_DEFINITIONS,
  DIGITAL_TWIN_ASSUMPTION_NOTE,
} from "@/lib/real-world/digital-twin/AssumptionRegistry";
import { OBSERVER_PRESETS } from "@/lib/real-world/tracking/ObserverGeometry";
import { useRealWorldStore } from "@/store/realWorldStore";
import { environmentHref } from "@/lib/navigation/environments";
import { configurationFromRuntimeState } from "@/lib/storage/savedScenarioConfiguration";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { cn } from "@/lib/utils/cn";
import {
  DataLabelBadge,
  EmptyNote,
  InlineNotice,
  SectionCard,
  formatSpeed,
  formatUtc,
  smallButtonClass,
  smallInputClass,
} from "./ui";

const DigitalTwinScene = dynamic(() => import("./DigitalTwinScene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[260px] items-center justify-center bg-[#03060c] text-[10px] text-ink-faint">
      Loading isolated Digital Twin preview…
    </div>
  ),
});

const TWIN_SPEEDS = [1, 10, 60] as const;

function MetricCard({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="rounded border border-line bg-void/30 px-2 py-1.5">
      <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">{label}</div>
      <div
        className={cn(
          "mt-0.5 font-mono text-[13px]",
          tone === "good" ? "text-emerald-300" : tone === "warn" ? "text-amber-300" : tone === "bad" ? "text-red-300" : "text-ink",
        )}
      >
        {value}
      </div>
    </div>
  );
}

export function DigitalTwinPanel() {
  const router = useRouter();
  const catalog = useRealWorldStore((state) => state.catalog);
  const compareIds = useRealWorldStore((state) => state.compareRealIds);
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);
  const twinSelectedRealIds = useRealWorldStore((state) => state.twinSelectedRealIds);
  const twinAssumptions = useRealWorldStore((state) => state.twinAssumptions);
  const twinStationPresetIds = useRealWorldStore((state) => state.twinStationPresetIds);
  const twinError = useRealWorldStore((state) => state.twinError);
  const twinActionMessage = useRealWorldStore((state) => state.twinActionMessage);
  const twinSnapshot = useRealWorldStore((state) => state.twinSnapshot);
  const twinLoaded = useRealWorldStore((state) => state.twinLoaded);
  const toggleTwinRealId = useRealWorldStore((state) => state.toggleTwinRealId);
  const setTwinSelection = useRealWorldStore((state) => state.setTwinSelection);
  const updateTwinAssumption = useRealWorldStore((state) => state.updateTwinAssumption);
  const resetTwinAssumptions = useRealWorldStore((state) => state.resetTwinAssumptions);
  const toggleTwinStationPreset = useRealWorldStore((state) => state.toggleTwinStationPreset);
  const loadDigitalTwin = useRealWorldStore((state) => state.loadDigitalTwin);
  const twinStepOnce = useRealWorldStore((state) => state.twinStepOnce);
  const twinToggleClock = useRealWorldStore((state) => state.twinToggleClock);
  const twinSetSpeed = useRealWorldStore((state) => state.twinSetSpeed);
  const twinReset = useRealWorldStore((state) => state.twinReset);
  const twinDisableSatellite = useRealWorldStore((state) => state.twinDisableSatellite);
  const twinRestoreSatellite = useRealWorldStore((state) => state.twinRestoreSatellite);
  const twinDisableStation = useRealWorldStore((state) => state.twinDisableStation);
  const twinEnableStation = useRealWorldStore((state) => state.twinEnableStation);
  const loadWorkingScenario = useSimulationStore((state) => state.loadWorkingScenario);
  const isWorkingScenarioActive = useSimulationStore((state) => state.isWorkingScenarioActive);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const notify = useFeedbackStore((state) => state.notify);
  const [editOpen, setEditOpen] = useState(() => !useRealWorldStore.getState().twinLoaded);

  const records = catalog?.records ?? [];
  const numericDefinitions = useMemo(
    () => DIGITAL_TWIN_ASSUMPTION_DEFINITIONS.filter((definition) => typeof definition.defaultValue === "number"),
    [],
  );

  const handleLoad = (): void => {
    loadDigitalTwin();
    const next = useRealWorldStore.getState();
    if (next.twinLoaded && next.twinError === null) setEditOpen(false);
  };

  const handleOpenInSimulation = (): void => {
    const snapshot = useRealWorldStore.getState().twinSnapshot;
    if (snapshot === null) return;
    if (
      isWorkingScenarioActive() &&
      typeof window !== "undefined" &&
      !window.confirm(
        "Open the Digital Twin in Simulation as a working scenario? The current working scenario and its edits will be replaced. Saved designs, scenarios, and the real-world catalog are untouched.",
      )
    ) {
      return;
    }
    const config = configurationFromRuntimeState({
      id: "digital-twin",
      name: snapshot.name,
      description: `Digital Twin working scenario. Real orbital geometry from NORAD IDs ${snapshot.satellites
        .map((satellite) => satellite.noradCatalogId)
        .join(", ")}; communication, power, station, and availability parameters are ASSUMED.`,
      state: snapshot.state,
      epochUnixSeconds: snapshot.state.epochUnixSeconds,
      interSatelliteLinksEnabled: snapshot.assumptions.interSatelliteLinksEnabled,
      networkUpdateIntervalSeconds: 1,
    });
    loadWorkingScenario(
      config,
      `${snapshot.name} (SIMULATED from real geometry)`,
    );
    const firstSatellite = snapshot.state.satellites[0];
    if (firstSatellite !== undefined) {
      selectEntity({ kind: "satellite", id: firstSatellite.id });
    } else {
      selectEntity(null);
    }
    setInspectorTab("inspect");
    setWorkspaceMode("simulation");
    router.push("/simulation");
    notify({
      kind: "info",
      message: "Digital Twin opened in Simulation.",
      detail:
        "Opened as a separate working scenario. Real orbital geometry is preserved; communication, power, station, and availability values remain ASSUMED. The real-world catalog is unchanged.",
    });
  };

  if (catalog === null || records.length === 0) {
    return <EmptyNote>Load a real-world catalog before creating a Digital Twin simulation.</EmptyNote>;
  }

  return (
    <div className="space-y-3">
      {twinLoaded && twinSnapshot !== null ? (
        <>
          <InlineNotice tone="info">
            <span className="font-semibold">SIMULATED</span> · Isolated Digital Twin simulation. Real orbital geometry
            initializes the existing CONFLUX engine; communication, power, station and availability parameters are{" "}
            <span className="font-semibold">ASSUMED</span>. This does not modify the catalog, source records, saved
            designs, saved scenarios or the default simulation.
          </InlineNotice>

          <SectionCard
            title="Digital Twin · isolated simulation"
            subtitle={`${twinSnapshot.name} · ${twinSnapshot.satellites.length} real-geometry satellite(s) · ${twinSnapshot.groundStationIds.length} hypothetical station(s)`}
            right={
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={handleOpenInSimulation}
                  className={smallButtonClass()}
                  title="Open this twin as an editable working scenario in Simulation. Real-world records and saved data stay unchanged."
                >
                  Open in Simulation
                </button>
                <Link href={environmentHref("intelligence", "autonomy")} className={smallButtonClass()} title="Open isolated multi-agent experiment in Autonomous Systems">
                  Agents →
                </Link>
                <button type="button" onClick={() => setEditOpen((current) => !current)} className={smallButtonClass()}>
                  {editOpen ? "Hide setup" : "Edit setup"}
                </button>
              </div>
            }
          >
            {(() => {
              const metrics = twinSnapshot.state.metrics;
              const offline = twinSnapshot.state.satellites.filter((satellite) => satellite.status === "offline").length;
              return (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  <MetricCard label="Active links (SIMULATED)" value={String(metrics?.activeLinks ?? 0)} tone="good" />
                  <MetricCard label="Sat–ground links" value={String(metrics?.satelliteGroundLinks ?? 0)} />
                  <MetricCard label="Operational sats" value={`${twinSnapshot.state.satellites.length - offline} / ${twinSnapshot.state.satellites.length}`} tone={offline > 0 ? "warn" : "good"} />
                  <MetricCard label="Offline sats" value={String(offline)} tone={offline > 0 ? "bad" : undefined} />
                  <MetricCard label="Network components" value={String(metrics?.connectedComponents ?? 0)} />
                  <MetricCard label="Unserved demand" value={`${(metrics?.unservedDemandMbps ?? 0).toFixed(1)} Mbps`} />
                </div>
              );
            })()}

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={twinToggleClock}
                aria-pressed={twinSnapshot.clockRunning}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-accent/40 bg-accent/15 px-2.5 text-[10px] font-semibold text-accent-strong hover:bg-accent/20",
                )}
              >
                {twinSnapshot.clockRunning ? <Pause aria-hidden="true" className="h-3 w-3" /> : <Play aria-hidden="true" className="h-3 w-3" />}
                {twinSnapshot.clockRunning ? "Pause twin" : "Run twin"}
              </button>
              <button type="button" onClick={twinStepOnce} className={smallButtonClass()} title="Advance 1 fixed simulation step">
                <StepForward aria-hidden="true" className="h-3 w-3" />
                +1 s step
              </button>
              <button type="button" onClick={twinReset} className={smallButtonClass()} title="Reset only the isolated twin">
                <RotateCcw aria-hidden="true" className="h-3 w-3" />
                Reset twin
              </button>
              <div className="inline-flex items-center rounded border border-line bg-void/40 p-0.5">
                {TWIN_SPEEDS.map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => twinSetSpeed(speed)}
                    aria-pressed={twinSnapshot.speedMultiplier === speed}
                    className={cn(
                      "h-6 cursor-pointer rounded px-1.5 font-mono text-[9px] transition-colors",
                      twinSnapshot.speedMultiplier === speed
                        ? "bg-accent/20 text-accent-strong"
                        : "text-ink-faint hover:text-ink",
                    )}
                  >
                    {formatSpeed(speed)}
                  </button>
                ))}
              </div>
              <span className="ml-auto font-mono text-[9px] text-ink-faint">
                T+{twinSnapshot.simulationTimeSeconds.toFixed(0)} s · {formatUtc(twinSnapshot.unixSeconds)}
              </span>
            </div>
            <p className="mt-1 text-[9px] text-ink-faint">
              {twinSnapshot.clockRunning ? "Twin clock running." : "Twin clock paused."} Steps run:{" "}
              {twinSnapshot.activity.stepsRun}. Use the isolated twin clock only; the real-world playback clock is separate.
            </p>
          </SectionCard>

          <SectionCard title="Twin visualization" subtitle="SIMULATED circular-orbit positions and active hypothetical links." right={<DataLabelBadge label="SIMULATED" />}>
            <div className="relative h-[260px] overflow-hidden rounded-md border border-line/70 bg-[#03060c]">
              <DigitalTwinScene snapshot={twinSnapshot} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[9px] text-ink-faint">
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Operational (assumed)</span>
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-red-400" /> Disabled/offline</span>
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Hypothetical station</span>
              <span className="inline-flex items-center gap-1"><span className="h-0.5 w-4 bg-sky-400" /> Active simulated link</span>
            </div>
          </SectionCard>

          <SectionCard title="Twin satellites (ASSUMED capability)" subtitle="Disable a satellite to introduce a simulated disruption; restore it to test redundancy.">
            <ul className="max-h-[190px] space-y-1 overflow-y-auto">
              {twinSnapshot.state.satellites.map((satellite) => {
                const offline = satellite.status === "offline";
                const materialized = twinSnapshot.satellites.find((item) => item.id === satellite.id);
                return (
                  <li key={satellite.id} className="flex items-center gap-2 rounded border border-line bg-void/25 px-2 py-1">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[10px] text-ink">{satellite.name.replace(" [twin]", "")}</span>
                        <span
                          className={cn(
                            "shrink-0 rounded px-1 py-0 text-[8px] font-medium uppercase",
                            offline ? "bg-red-400/15 text-red-300" : "bg-emerald-400/15 text-emerald-300",
                          )}
                        >
                          {satellite.status}
                        </span>
                      </div>
                      <div className="font-mono text-[8px] text-ink-faint">
                        {materialized !== undefined
                          ? `NORAD ${materialized.noradCatalogId} · a ${(materialized.circularOrbit.semiMajorAxisMeters / 1_000).toFixed(0)} km · i ${((materialized.circularOrbit.inclinationRad * 180) / Math.PI).toFixed(1)}° · power ${satellite.currentPowerWh.toFixed(0)}/${satellite.powerCapacityWh.toFixed(0)} Wh`
                          : "Twin satellite"}
                      </div>
                    </div>
                    {offline ? (
                      <button type="button" onClick={() => twinRestoreSatellite(satellite.id)} className={smallButtonClass()}>
                        Restore
                      </button>
                    ) : (
                      <button type="button" onClick={() => twinDisableSatellite(satellite.id)} className={smallButtonClass()}>
                        Disable
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>

          <SectionCard title="Hypothetical ground stations" subtitle="ASSUMED coordinates. No real ground-station data is claimed.">
            {twinSnapshot.state.groundStations.length === 0 ? (
              <EmptyNote>No hypothetical ground stations were added. Use Edit setup to add illustrative stations.</EmptyNote>
            ) : (
              <ul className="space-y-1">
                {twinSnapshot.state.groundStations.map((station) => {
                  const offline = station.status === "offline";
                  return (
                    <li key={station.id} className="flex items-center gap-2 rounded border border-line bg-void/25 px-2 py-1">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[10px] text-ink">{station.name}</div>
                        <div className="font-mono text-[8px] text-ink-faint">
                          {((station.latitudeRad * 180) / Math.PI).toFixed(2)}°, {((station.longitudeRad * 180) / Math.PI).toFixed(2)}° ·{" "}
                          {station.communicationCapacityMbps.toFixed(0)} Mbps ·{" "}
                          {((station.communicationRangeMeters / 1_000).toFixed(0))} km range · {station.status}
                        </div>
                      </div>
                      {offline ? (
                        <button type="button" onClick={() => twinEnableStation(station.id)} className={smallButtonClass()}>
                          Enable
                        </button>
                      ) : (
                        <button type="button" onClick={() => twinDisableStation(station.id)} className={smallButtonClass()}>
                          Disable
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Recent simulated events" subtitle="Disruptions and state changes in the isolated twin.">
            {twinSnapshot.state.eventHistory.length === 0 ? (
              <EmptyNote>No events yet. Disable a satellite or station and step the simulation.</EmptyNote>
            ) : (
              <ul className="space-y-1">
                {twinSnapshot.state.eventHistory
                  .slice(-5)
                  .reverse()
                  .map((event) => (
                    <li key={event.id} className="rounded border border-line bg-void/25 px-2 py-1 text-[9px] leading-relaxed text-ink-muted">
                      <span className="font-mono text-ink-faint">T+{event.occurredAtSimSeconds.toFixed(0)} s</span> ·{" "}
                      {event.description}
                    </li>
                  ))}
              </ul>
            )}
          </SectionCard>

          <details className="rounded border border-line bg-void/25 px-2 py-1.5">
            <summary className="cursor-pointer text-[10px] font-medium text-ink-muted">
              Conversion notes and ASSUMED parameters used
            </summary>
            <div className="mt-1.5 space-y-1 text-[9px] leading-relaxed text-ink-faint">
              <p>{DIGITAL_TWIN_ASSUMPTION_NOTE}</p>
              <p>
                Real satellites: {twinSnapshot.satellites.map((satellite) => `#${satellite.noradCatalogId}`).join(", ")}.
              </p>
              <ul className="list-disc space-y-0.5 pl-4">
                {twinSnapshot.satellites.flatMap((satellite) =>
                  satellite.notes.map((note, index) => (
                    <li key={`${satellite.id}-${index}`}>
                      {satellite.name}: {note}
                    </li>
                  )),
                )}
              </ul>
            </div>
          </details>
        </>
      ) : null}

      {twinError !== null ? <InlineNotice tone="danger">{twinError}</InlineNotice> : null}
      {twinActionMessage.length > 0 ? <InlineNotice tone="good">{twinActionMessage}</InlineNotice> : null}

      {(!twinLoaded || editOpen) ? (
        <>
          <SectionCard
            title="1 · Select real satellites"
            subtitle="These real objects provide initial orbital geometry only. Equivalent circular orbits are used by the existing engine."
            right={
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setTwinSelection(compareIds.length > 0 ? compareIds : selectedId !== null ? [selectedId] : [])}
                  disabled={compareIds.length === 0 && selectedId === null}
                  className={smallButtonClass()}
                >
                  Use compare / selected
                </button>
                <button type="button" onClick={() => setTwinSelection(records.map((record) => record.id))} className={smallButtonClass()}>
                  All
                </button>
                <button type="button" onClick={() => setTwinSelection([])} className={smallButtonClass()}>
                  Clear
                </button>
              </div>
            }
          >
            <div className="mb-1 text-[9px] text-ink-faint">{twinSelectedRealIds.length} selected</div>
            <ul className="max-h-[150px] space-y-0.5 overflow-y-auto rounded border border-line bg-void/25 p-1">
              {records.map((record) => (
                <li key={record.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[10px] text-ink-muted hover:bg-white/[0.03]">
                    <input
                      type="checkbox"
                      checked={twinSelectedRealIds.includes(record.id)}
                      onChange={() => toggleTwinRealId(record.id)}
                      className="h-3.5 w-3.5 accent-sky-400"
                    />
                    <span className="min-w-0 flex-1 truncate">{record.name}</span>
                    <span className="font-mono text-[8px] text-ink-faint">#{record.noradCatalogId}</span>
                  </label>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard
            title="2 · Hypothetical capabilities (ASSUMED)"
            subtitle="Every value is illustrative and user-editable. None is sourced from satellite operators."
            right={<DataLabelBadge label="ASSUMED" />}
          >
            <div className="grid grid-cols-2 gap-2">
              {numericDefinitions.map((definition) => {
                const value = twinAssumptions[definition.key];
                return (
                  <label key={definition.key} className="text-[9px] text-ink-faint" title={definition.description}>
                    {definition.label} ({definition.unit})
                    <input
                      type="number"
                      min={definition.min}
                      max={definition.max}
                      step={definition.step}
                      value={typeof value === "number" ? value : ""}
                      onChange={(event) => updateTwinAssumption(definition.key, Number(event.target.value))}
                      className={cn(smallInputClass(), "mt-0.5")}
                    />
                  </label>
                );
              })}
            </div>
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-[10px] text-ink-muted">
              <input
                type="checkbox"
                checked={twinAssumptions.interSatelliteLinksEnabled}
                onChange={(event) => updateTwinAssumption("interSatelliteLinksEnabled", event.target.checked)}
                className="h-3.5 w-3.5 accent-sky-400"
              />
              Enable hypothetical inter-satellite links
            </label>
            <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
              Simulation availability starts as <span className="font-semibold text-amber-200">ASSUMED operational</span>{" "}
              for every selected satellite. This is a simulation starting condition, not a claim about real satellite
              health. {DIGITAL_TWIN_ASSUMPTION_NOTE}
            </p>
            <button type="button" onClick={resetTwinAssumptions} className={cn(smallButtonClass(), "mt-1.5")}>
              Reset assumptions to defaults
            </button>
          </SectionCard>

          <SectionCard
            title="3 · Hypothetical ground stations"
            subtitle="ASSUMED illustrative locations; no real station database is used."
            right={<DataLabelBadge label="ASSUMED" />}
          >
            <div className="grid grid-cols-2 gap-1">
              {OBSERVER_PRESETS.map((preset) => (
                <label key={preset.id} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-[9px] text-ink-muted hover:bg-white/[0.03]">
                  <input
                    type="checkbox"
                    checked={twinStationPresetIds.includes(preset.id)}
                    onChange={() => toggleTwinStationPreset(preset.id)}
                    className="h-3 w-3 accent-amber-400"
                  />
                  <span className="truncate">{preset.name.replace(" (illustrative)", "")}</span>
                </label>
              ))}
            </div>
          </SectionCard>

          <button
            type="button"
            onClick={handleLoad}
            className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-accent/45 bg-accent/15 text-[11px] font-semibold text-accent-strong transition-colors hover:bg-accent/20"
          >
            <Satellite aria-hidden="true" className="h-4 w-4" />
            {twinLoaded ? "Reload isolated Digital Twin with changes" : "Load isolated Digital Twin"}
          </button>
          <p className="text-[9px] leading-relaxed text-ink-faint">
            Loading uses the existing CONFLUX simulation engine in an isolated state at the selected playback time.
            Reset returns only the twin to its initial state. The real-world catalog, saved designs and default
            simulation are untouched.
          </p>
        </>
      ) : null}
      {twinLoaded && !editOpen ? (
        <button type="button" onClick={() => setEditOpen(true)} className={cn(smallButtonClass(), "w-full")}>
          Edit setup and reload Digital Twin
        </button>
      ) : null}
    </div>
  );
}
