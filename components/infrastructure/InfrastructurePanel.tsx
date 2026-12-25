"use client";

import { useState } from "react";
import {
  Crosshair,
  Layers,
  Network,
  RadioTower,
  Satellite as SatelliteIcon,
  Settings2,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useSelectedEntity } from "@/hooks/useSelectedEntity";
import { formatUtcTimestamp } from "@/lib/format/time";
import { SCENARIO_SUMMARIES } from "@/lib/scenarios/scenarioRegistry";
import { cn } from "@/lib/utils/cn";
import type { InspectorTabId } from "@/types/interface";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Collapsible } from "@/components/ui/Collapsible";
import { useAutonomyStore } from "@/store/autonomyStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { AgentInspector } from "./AgentInspector";
import { GroupInspector, useOrbitalPlaneGroups } from "./GroupInspector";
import { GroundStationInspector } from "./GroundStationInspector";
import { GroundStationManager } from "./GroundStationManager";
import { LinkInspector } from "./LinkInspector";
import { NetworkInspector } from "./NetworkInspector";
import { SatelliteInspector } from "./SatelliteInspector";
import { SatelliteManager } from "./SatelliteManager";

interface StatDefinition {
  label: string;
  value: number;
  icon: LucideIcon;
}

const TABS: { id: InspectorTabId; label: string; icon: LucideIcon }[] = [
  { id: "inspect", label: "Inspect", icon: Crosshair },
  { id: "manage", label: "Manage", icon: Settings2 },
  { id: "network", label: "Network", icon: Network },
];

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint";

function ReferenceRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] leading-relaxed text-ink-muted">{value}</dd>
    </div>
  );
}

/**
 * Contextual right-hand panel with three tabs:
 * - Inspect: selected object, disruptions, event history, before/after.
 * - Manage: satellite and ground-station lists.
 * - Network: live network summary and connections.
 *
 * On small screens the panel opens as a bottom sheet when an object is selected.
 */
export function InfrastructurePanel() {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const activeDisruptions = useSimulationStore((state) => state.simulationState.activeDisruptions);
  const fixedStepSeconds = useSimulationStore((state) => state.clockState.fixedStepSeconds);
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const loadScenario = useSimulationStore((state) => state.loadScenario);
  const isWorkingScenarioActive = useSimulationStore((state) => state.isWorkingScenarioActive);
  const inspectorTab = useInterfaceStore((state) => state.inspectorTab);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const { selectedEntity, selectEntity } = useSelectedEntity();
  const selectedAgentId = useInterfaceStore((state) => state.selectedAgentId);
  const selectAgent = useInterfaceStore((state) => state.selectAgent);
  const selectedGroupKey = useInterfaceStore((state) => state.selectedGroupKey);
  const selectGroup = useInterfaceStore((state) => state.selectGroup);
  const autonomySnapshot = useAutonomyStore((state) => state.snapshot);
  const notify = useFeedbackStore((state) => state.notify);

  const [pendingScenarioId, setPendingScenarioId] = useState<string | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [lastSelectedEntityKey, setLastSelectedEntityKey] = useState<string | null>(() =>
    selectedEntity === null ? null : `${selectedEntity.kind}:${selectedEntity.id}`,
  );
  const selectedEntityKey =
    selectedEntity === null ? null : `${selectedEntity.kind}:${selectedEntity.id}`;
  if (selectedEntityKey !== lastSelectedEntityKey) {
    setLastSelectedEntityKey(selectedEntityKey);
    if (selectedEntityKey !== null) setMobilePanelOpen(true);
  }
  const workingActive = isWorkingScenarioActive();
  const isKnownScenario = SCENARIO_SUMMARIES.some((summary) => summary.id === activeScenario.id);

  const activeLinks = links.filter((link) => link.status === "active").length;
  const stats: StatDefinition[] = [
    { label: "Satellites", value: satellites.length, icon: SatelliteIcon },
    { label: "Stations", value: groundStations.length, icon: RadioTower },
    { label: "Active links", value: activeLinks, icon: Network },
    { label: "Disruptions", value: activeDisruptions.length, icon: TriangleAlert },
  ];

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

  const planeGroups = useOrbitalPlaneGroups();
  const selectedGroup = planeGroups.find((group) => group.key === selectedGroupKey);
  const planeCount = planeGroups.length;
  const relatedAgents =
    selectedEntity === null || autonomySnapshot === null
      ? []
      : autonomySnapshot.agents.filter(
          (agent) =>
            agent.assignment.id === selectedEntity.id &&
            agent.assignment.kind === selectedEntity.kind,
        );
  const selectRelatedAgent = (agentId: string): void => {
    selectEntity(null);
    selectAgent(agentId);
    useAutonomyStore.getState().selectAgent(agentId);
  };

  const switchScenario = (scenarioId: string): void => {
    if (scenarioId === activeScenario.id) return;
    if (workingActive) {
      setPendingScenarioId(scenarioId);
      return;
    }
    loadScenario(scenarioId);
    selectEntity(null);
    notify({ kind: "info", message: "Scenario loaded.", detail: "Clock reset to T+00:00:00 and selection cleared." });
  };

  const confirmLeaveWorking = (): void => {
    if (pendingScenarioId === null) return;
    const targetId = pendingScenarioId;
    setPendingScenarioId(null);
    loadScenario(targetId);
    selectEntity(null);
    notify({
      kind: "info",
      message: "Scenario loaded.",
      detail: "The in-memory working scenario was discarded; baseline scenarios are unchanged.",
    });
  };

  return (
    <>
      {mobilePanelOpen ? (
        <button
          type="button"
          aria-label="Close context panel"
          className="fixed inset-0 z-30 cursor-pointer bg-black/45 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobilePanelOpen(false)}
        />
      ) : null}

      <div
        className={cn(
          "flex w-full flex-col",
          mobilePanelOpen
            ? "fixed inset-x-0 bottom-0 z-40 max-h-[82dvh] overflow-y-auto overscroll-contain rounded-t-xl border-t border-line-strong bg-abyss shadow-2xl lg:static lg:z-auto lg:max-h-none lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none"
            : "",
        )}
        data-tutorial-id="context-panel"
        data-explain-id="context-panel"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Layers aria-hidden="true" className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
            <h2 className="text-[11px] font-semibold text-ink">
              Context panel
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={cn("cf-badge", workingActive ? "cf-badge-selected" : "cf-badge-inactive")}>
              {workingActive ? "Working" : "Baseline"}
            </span>
            <button
              type="button"
              onClick={() => setMobilePanelOpen((open) => !open)}
              aria-expanded={mobilePanelOpen}
              aria-controls="context-panel-body"
              className="cf-btn h-7 px-2.5 lg:hidden"
            >
              {mobilePanelOpen ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <div
          id="context-panel-body"
          className={cn("min-w-0 flex-col", mobilePanelOpen ? "flex" : "hidden lg:flex")}
        >
          <div className="border-b border-line px-4 py-2.5">
            <label className="block">
              <span className="block text-[10px] font-medium uppercase tracking-[0.08em] text-ink-faint">
                Scenario
              </span>
              <select
                value={activeScenario.id}
                onChange={(event) => switchScenario(event.target.value)}
                className="cf-input mt-1 w-full cursor-pointer font-sans text-[11px]"
                title={workingActive ? "Working scenario. Switching discards in-memory edits." : activeScenario.description}
              >
                {!isKnownScenario ? (
                  <option value={activeScenario.id}>{activeScenario.name} (working)</option>
                ) : null}
                {SCENARIO_SUMMARIES.map((summary) => (
                  <option key={summary.id} value={summary.id}>
                    {summary.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex border-b border-line px-2" role="tablist" aria-label="Context panel tabs">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`context-tab-${tab.id}`}
                  data-tutorial-id={`context-tab-${tab.id}`}
                  data-explain-id={`context-tab-${tab.id}`}
                  aria-selected={active}
                  aria-controls={`context-panel-${tab.id}`}
                  onClick={() => setInspectorTab(tab.id)}
                  className={cn(
                    "inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 border-b-2 px-2 py-2.5 text-[12px] font-medium transition-colors",
                    active
                      ? "border-accent text-accent-strong"
                      : "border-transparent text-ink-faint hover:text-ink",
                  )}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {inspectorTab === "inspect" ? (
            <div
              id="context-panel-inspect"
              role="tabpanel"
              aria-labelledby="context-tab-inspect"
              className="flex flex-col"
            >
              <section className="border-b border-line px-4 py-3.5" aria-label="Selected object">
                <h3 className={SECTION_LABEL_CLASS}>Selected object</h3>
                {selectedAgentId !== null ? (
                  <AgentInspector />
                ) : selectedEntity === null && selectedGroup !== undefined ? (
                  <GroupInspector group={selectedGroup} />
                ) : selectedEntity === null ? (
                  <div className="mt-2.5 rounded-md border border-dashed border-line px-3 py-4 text-center">
                    <Crosshair aria-hidden="true" className="mx-auto h-4 w-4 text-ink-faint" strokeWidth={1.5} />
                    <p className="mt-2 text-[12px] font-medium text-ink-muted">No object selected</p>
                    <p className="mx-auto mt-1 max-w-[250px] text-[10px] leading-relaxed text-ink-faint">
                      Click a satellite, station, link, or orbit path in the scene, or choose one from Manage.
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
                  <div className="mt-3 rounded-md border border-line px-3 py-3">
                    <div className="font-mono text-[11px] text-ink">
                      {selectedEntity.kind} · {selectedEntity.id}
                    </div>
                    <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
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

                {relatedAgents.length > 0 ? (
                  <div className="mt-3 border-t border-line/70 pt-2.5">
                    <h4 className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                      Relationships · assigned agents
                    </h4>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {relatedAgents.map((agent) => (
                        <button
                          key={agent.id}
                          type="button"
                          onClick={() => selectRelatedAgent(agent.id)}
                          className="rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
                        >
                          {agent.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="border-b border-line px-4 py-3" aria-label="Infrastructure groups">
                <Collapsible
                  title="Infrastructure groups"
                  description={`${planeCount} circular orbital ${planeCount === 1 ? "plane" : "planes"}`}
                  defaultOpen={selectedGroup !== undefined}
                >
                  {planeGroups.length === 0 ? (
                    <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
                      No circular-orbit groups are available in the current simulation.
                    </p>
                  ) : (
                    <div className="mt-2 space-y-1">
                      {planeGroups.map((group) => (
                        <button
                          key={group.key}
                          type="button"
                          aria-pressed={group.key === selectedGroupKey}
                          onClick={() => {
                            selectEntity(null);
                            selectGroup(group.key === selectedGroupKey ? null : group.key);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-[10px] transition-colors",
                            group.key === selectedGroupKey
                              ? "border-accent/45 bg-accent/[0.08] text-ink"
                              : "border-line/70 bg-panel/30 text-ink-muted hover:border-line-strong hover:text-ink",
                          )}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{group.label}</span>
                            <span className="mt-0.5 block font-mono text-[8px] text-ink-faint">
                              i {group.inclinationDeg.toFixed(1)}° · RAAN {group.raanDeg.toFixed(1)}°
                            </span>
                          </span>
                          <span className="shrink-0 font-mono text-[9px] text-ink-faint">
                            {group.satellites.length} sats
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </Collapsible>
              </section>

              <section className="border-b border-line px-4 py-3" aria-label="Autonomous agents">
                <Collapsible
                  key={selectedAgentId ?? "agents-list"}
                  title="Autonomous agents"
                  description={
                    autonomySnapshot === null
                      ? "Runtime not active"
                      : `${autonomySnapshot.agents.length} active · ${autonomySnapshot.summary.awaitingApprovalAgents} awaiting approval`
                  }
                  defaultOpen={selectedAgentId !== null}
                >
                  <AgentInspector forceList />
                </Collapsible>
              </section>

              <Collapsible
                title="About this scenario"
                description={activeScenario.name}
                className="border-b border-line px-4 py-3"
              >
                {activeScenario.resilienceExperiment !== undefined ? (
                  <div className="text-[11px] leading-relaxed text-ink-muted">
                    <div className="font-medium text-accent-strong">Design experiment</div>
                    <p className="mt-1">{activeScenario.resilienceExperiment.explanation}</p>
                    <p className="mt-1 text-ink-faint">
                      Open Analysis → Optimization to build or optimize a constellation.
                    </p>
                  </div>
                ) : activeScenario.objective !== undefined ? (
                  <div className="space-y-2 text-[10px] leading-relaxed text-ink-faint">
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
                ) : activeScenario.investigationQuestions !== undefined &&
                  activeScenario.investigationQuestions.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-4 text-[10px] leading-relaxed text-ink-faint">
                    {activeScenario.investigationQuestions.map((question) => (
                      <li key={question}>{question}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[10px] leading-relaxed text-ink-faint">{activeScenario.description}</p>
                )}
              </Collapsible>
            </div>
          ) : null}

          {inspectorTab === "manage" ? (
            <div
              id="context-panel-manage"
              role="tabpanel"
              aria-labelledby="context-tab-manage"
              className="flex flex-col"
            >
              <p className="border-b border-line px-4 py-2 text-[10px] leading-relaxed text-ink-faint">
                Search, add, edit, disable, or remove infrastructure. Changes apply to the live simulation.
              </p>
              <SatelliteManager />
              <GroundStationManager />
            </div>
          ) : null}

          {inspectorTab === "network" ? (
            <div
              id="context-panel-network"
              role="tabpanel"
              aria-labelledby="context-tab-network"
              className="flex flex-col"
            >
              <section className="border-b border-line px-4 py-3.5">
                <h3 className={SECTION_LABEL_CLASS}>Network summary</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {stats.map(({ label, value, icon: Icon }) => (
                    <div key={label} className="rounded-md border border-line px-3 py-2">
                      <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink-faint">
                        <Icon aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
                        {label}
                      </div>
                      <div className="mt-1 font-mono text-lg leading-none tabular-nums text-ink">{value}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] text-ink-faint">
                  {planeCount} orbital {planeCount === 1 ? "plane" : "planes"} · {activeScenario.name}
                </p>
              </section>

              {selectedLinkId !== null ? (
                <section className="border-b border-line px-4 py-3.5" aria-label="Selected communication link">
                  <h3 className={SECTION_LABEL_CLASS}>Selected link</h3>
                  <LinkInspector linkId={selectedLinkId} onClear={() => selectEntity(null)} />
                </section>
              ) : null}

              <NetworkInspector />

              <Collapsible
                title="Model & reference frame"
                description="Frame, integration, visibility, power, and failure rules"
                className="px-4 py-3.5"
              >
                <dl className="space-y-2 text-[11px]">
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
                <p className="mt-3 text-[10px] leading-relaxed text-ink-faint">
                  Ground stations use geodetic latitude, longitude, and elevation converted through the
                  shared GMST model. Active links clear the spherical Earth and satisfy both endpoints&apos;
                  elevation and range limits. Demand values in Mbps are a simplified local allocation
                  model, not measured bandwidth or RF routing.
                </p>
              </Collapsible>
            </div>
          ) : null}
        </div>

        <ConfirmDialog
          open={pendingScenarioId !== null}
          title="Leave working scenario?"
          description="The in-memory working scenario and any edits made to it will be discarded. The baseline scenario you came from stays unchanged."
          confirmLabel="Switch scenario"
          onConfirm={confirmLeaveWorking}
          onCancel={() => setPendingScenarioId(null)}
        />
      </div>
    </>
  );
}
