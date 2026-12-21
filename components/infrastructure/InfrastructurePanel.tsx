"use client";

import { useMemo } from "react";
import { Crosshair, Layers, Network, RadioTower, Satellite, TriangleAlert, type LucideIcon } from "lucide-react";
import {
  SATELLITE_CATEGORY_COLORS,
  SATELLITE_CATEGORY_LABELS,
} from "@/components/space/satelliteVisuals";
import { useSelectedEntity } from "@/hooks/useSelectedEntity";
import { formatUtcTimestamp } from "@/lib/format/time";
import { getCircularOrbitPlaneKey } from "@/lib/simulation/space/orbitalMechanics";
import { SCENARIO_SUMMARIES, createScenarioById } from "@/lib/scenarios/scenarioRegistry";
import { cn } from "@/lib/utils/cn";
import { useSimulationStore } from "@/store/simulationStore";
import { DisruptionAnalysis } from "./DisruptionAnalysis";
import { DisruptionPanel } from "./DisruptionPanel";
import { EventHistory } from "./EventHistory";
import { GroundStationInspector } from "./GroundStationInspector";
import { GroundStationManager } from "./GroundStationManager";
import { LinkInspector } from "./LinkInspector";
import { NetworkInspector } from "./NetworkInspector";
import { SatelliteInspector } from "./SatelliteInspector";

interface StatDefinition {
  label: string;
  value: number;
  icon: LucideIcon;
}

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint";

function ReferenceRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] leading-relaxed text-ink-muted">{value}</dd>
    </div>
  );
}

/**
 * Right-hand infrastructure panel: scenario selector, live counts, selected
 * ground-station or satellite inspector, network analytics, ground-station
 * management, constellation list, and frame/network assumptions.
 */
export function InfrastructurePanel() {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const activeDisruptions = useSimulationStore((state) => state.simulationState.activeDisruptions);
  const fixedStepSeconds = useSimulationStore((state) => state.clockState.fixedStepSeconds);
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const activeScenarioId = useSimulationStore((state) => state.activeScenarioId);
  const loadScenario = useSimulationStore((state) => state.loadScenario);
  const { selectedEntity, selectEntity } = useSelectedEntity();

  const activeScenario = useMemo(() => createScenarioById(activeScenarioId), [activeScenarioId]);

  const activeLinks = links.filter((link) => link.status === "active").length;
  const operationalSatellites = satellites.filter((satellite) => satellite.status !== "offline").length;
  const presentCategories = [...new Set(satellites.map((satellite) => satellite.category))];

  const planeCount = useMemo(() => {
    const keys = new Set<string>();
    for (const satellite of satellites) {
      if (satellite.orbit.eccentricity !== 0) {
        continue;
      }
      try {
        keys.add(getCircularOrbitPlaneKey(satellite.orbit));
      } catch {
        // The engine rejects unsupported orbits; ignore them for display.
      }
    }
    return keys.size;
  }, [satellites]);

  const selectedSatellite =
    selectedEntity?.kind === "satellite"
      ? satellites.find((satellite) => satellite.id === selectedEntity.id)
      : undefined;
  const selectedGroundStation =
    selectedEntity?.kind === "ground-station"
      ? groundStations.find((station) => station.id === selectedEntity.id)
      : undefined;
  const selectedLinkId =
    selectedEntity?.kind === "communication-link" ? selectedEntity.id : null;

  const stats: StatDefinition[] = [
    { label: "Satellites", value: satellites.length, icon: Satellite },
    { label: "Ground stations", value: groundStations.length, icon: RadioTower },
    { label: "Active links", value: activeLinks, icon: Network },
    { label: "Disruptions", value: activeDisruptions.length, icon: TriangleAlert },
  ];

  return (
    <div className="flex w-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <Layers aria-hidden="true" className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
            Infrastructure
          </h2>
        </div>
        <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">
          Phase 4
        </span>
      </div>

      <section className="border-b border-line px-4 py-4">
        <h3 className={SECTION_LABEL_CLASS}>Scenario</h3>
        <label className="mt-2 block">
          <span className="sr-only">Active scenario</span>
          <select
            value={activeScenarioId}
            onChange={(event) => {
              loadScenario(event.target.value);
              selectEntity(null);
            }}
            className="h-8 w-full cursor-pointer rounded border border-line bg-void/50 px-2 text-[11px] text-ink focus:border-accent/60 focus:outline-none"
          >
            {SCENARIO_SUMMARIES.map((summary) => (
              <option key={summary.id} value={summary.id}>
                {summary.name}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">{activeScenario.description}</p>
        {activeScenario.objective !== undefined ? (
          <details className="mt-2 rounded border border-accent/25 bg-accent/[0.06] px-2.5 py-2">
            <summary className="cursor-pointer select-none text-[10px] font-medium text-accent transition-colors hover:text-accent-strong">
              Experiment guide
            </summary>
            <div className="mt-2 space-y-2 text-[10px] leading-relaxed text-ink-faint">
              <p>
                <span className="font-medium text-ink-muted">Objective: </span>
                {activeScenario.objective}
              </p>
              {activeScenario.completionCriteria !== undefined ? (
                <div>
                  <div className="font-medium text-ink-muted">Completion criteria</div>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {activeScenario.completionCriteria.map((criterion) => (
                      <li key={criterion}>{criterion}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {activeScenario.concepts !== undefined ? (
                <p>
                  <span className="font-medium text-ink-muted">Concept: </span>
                  {activeScenario.concepts}
                </p>
              ) : null}
            </div>
          </details>
        ) : null}
        {activeScenario.investigationQuestions !== undefined &&
        activeScenario.investigationQuestions.length > 0 ? (
          <details className="mt-2 rounded border border-line/70 bg-void/30 px-2.5 py-2">
            <summary className="cursor-pointer select-none text-[10px] font-medium text-accent transition-colors hover:text-accent-strong">
              What to investigate
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] leading-relaxed text-ink-faint">
              {activeScenario.investigationQuestions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <section className="border-b border-line px-4 py-4">
        <h3 className={SECTION_LABEL_CLASS}>Network summary</h3>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {stats.map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-md border border-line bg-void/40 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
                <Icon aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
                {label}
              </div>
              <div className="mt-1.5 font-mono text-lg leading-none tabular-nums text-ink">{value}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
          Counts and links come from the live engine snapshot. A link exists only when the
          visibility, elevation, range, Earth-obstruction, and operational rules pass.
        </p>
      </section>

      <section className="border-b border-line px-4 py-4">
        <h3 className={SECTION_LABEL_CLASS}>Selected object</h3>
        {selectedEntity === null ? (
          <div className="mt-3 flex flex-col items-center rounded-md border border-dashed border-line px-4 py-6 text-center">
            <Crosshair aria-hidden="true" className="h-5 w-5 text-ink-faint" strokeWidth={1.5} />
            <p className="mt-2.5 text-[12px] font-medium text-ink-muted">No object selected</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
              Click a satellite or ground station in the scene, or pick one from a list below, to
              inspect its live state and network connections.
            </p>
          </div>
        ) : selectedSatellite !== undefined ? (
          <SatelliteInspector satellite={selectedSatellite} onClear={() => selectEntity(null)} />
        ) : selectedGroundStation !== undefined ? (
          <GroundStationInspector
            station={selectedGroundStation}
            onClear={() => selectEntity(null)}
          />
        ) : selectedLinkId !== null ? (
          <LinkInspector linkId={selectedLinkId} onClear={() => selectEntity(null)} />
        ) : (
          <div className="mt-3 rounded-md border border-line bg-void/40 px-3 py-3">
            <div className="font-mono text-[11px] text-ink">
              {selectedEntity.kind} · {selectedEntity.id}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
              The selected object is not present in the current simulation state.
            </p>
            <button
              type="button"
              onClick={() => selectEntity(null)}
              className="mt-2 cursor-pointer text-[11px] text-accent transition-colors hover:text-accent-strong"
            >
              Clear selection
            </button>
          </div>
        )}
      </section>

      <DisruptionPanel />

      <EventHistory />

      <DisruptionAnalysis />

      <NetworkInspector />

      <GroundStationManager />

      <section className="border-b border-line px-4 py-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className={SECTION_LABEL_CLASS}>Constellation</h3>
          <span className="font-mono text-[10px] tabular-nums text-ink-faint">
            {operationalSatellites}/{satellites.length} online
          </span>
        </div>
        <div className="mt-1.5 text-[11px] font-medium text-ink-muted">{activeScenario.name}</div>
        <p className="mt-0.5 text-[10px] leading-relaxed text-ink-faint">
          {satellites.length} satellites · {planeCount} orbital {planeCount === 1 ? "plane" : "planes"} ·
          circular two-body orbits
        </p>
        <ul aria-label="Satellite categories" className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {presentCategories.map((category) => (
            <li key={category} className="flex items-center gap-1.5 text-[10px] text-ink-faint">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: SATELLITE_CATEGORY_COLORS[category] }}
              />
              {SATELLITE_CATEGORY_LABELS[category]}
            </li>
          ))}
        </ul>

        <ul className="mt-3 grid grid-cols-2 gap-1" aria-label="Constellation satellites">
          {satellites.map((satellite) => {
            const isSelected = selectedEntity?.kind === "satellite" && selectedEntity.id === satellite.id;
            const offline = satellite.status === "offline";
            return (
              <li key={satellite.id}>
                <button
                  type="button"
                  onClick={() => selectEntity({ kind: "satellite", id: satellite.id })}
                  aria-pressed={isSelected}
                  aria-label={`${satellite.name}, ${satellite.status}`}
                  title={`${satellite.name} · ${satellite.status}`}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-1.5 rounded border px-2 py-1.5 text-left transition-colors",
                    isSelected
                      ? "border-accent/35 bg-accent/10"
                      : "border-transparent hover:border-line hover:bg-white/[0.03]",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      offline ? "bg-ink-faint" : satellite.status === "degraded" ? "bg-warn" : "bg-signal",
                    )}
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate font-mono text-[10px]",
                      isSelected ? "text-ink" : "text-ink-muted",
                      offline && "line-through decoration-ink-faint/60",
                    )}
                  >
                    {satellite.name}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="px-4 py-4">
        <h3 className={SECTION_LABEL_CLASS}>Reference frame and network model</h3>
        <dl className="mt-3 space-y-2 text-[11px]">
          <ReferenceRow term="Scene frame" value="ECI · Y-up" />
          <ReferenceRow term="Earth figure" value="Sphere · R 6,371 km" />
          <ReferenceRow term="Epoch (t = 0)" value={formatUtcTimestamp(epochUnixSeconds)} />
          <ReferenceRow term="Rotation" value="GMST from simulated UTC" />
          <ReferenceRow term="Integration" value={`Fixed step · ${fixedStepSeconds} s`} />
          <ReferenceRow term="Propagator" value="Two-body circular" />
          <ReferenceRow term="Visibility" value="Elevation · range · Earth LOS" />
          <ReferenceRow term="Network update" value="1 s, events, power failures" />
          <ReferenceRow term="Power model" value="Battery Wh · net W rate" />
          <ReferenceRow term="Demand" value="Mbps · local link allocation" />
          <ReferenceRow term="Failures" value="Event-driven + power cascade" />
          <ReferenceRow term="Lighting" value="Illustrative sun direction" />
        </dl>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
          Ground stations use geodetic latitude, longitude, and elevation converted through the
          shared GMST model. Active links are straight-line paths that clear the spherical Earth
          and satisfy both endpoints&apos; elevation and range limits. Battery energy changes with
          simulated time using fixed Watt assumptions; below the threshold a satellite fails.
          Demand values in Mbps are a simplified local link-allocation model, not measured
          bandwidth or RF routing. The sun light direction is illustrative, not an ephemeris.
        </p>
      </section>
    </div>
  );
}
