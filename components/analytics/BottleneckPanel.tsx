"use client";

import { useMemo } from "react";
import { AlertTriangle, GitBranch, ListOrdered, Network, RadioTower } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { analyzeBottlenecks } from "@/lib/simulation/analysis/bottlenecks";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { formatMegabitsPerSecond, formatPercent } from "@/lib/format/geo";
import { cn } from "@/lib/utils/cn";
import { useSimulationStore } from "@/store/simulationStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { HIGHLIGHT_COLORS, useAnalyticsVisuals } from "./useAnalyticsVisuals";
import { formatNodeKey } from "./format";

const CARD = "rounded-lg border border-line bg-panel/45 p-3.5";
const LABEL = "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint";

interface BottleneckPanelProps {
  interSatelliteLinksEnabled: boolean;
}

function HighlightButton({
  onClick,
  label = "Show in 3D",
}: {
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 cursor-pointer rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
    >
      {label}
    </button>
  );
}

export function BottleneckPanel({ interSatelliteLinksEnabled }: BottleneckPanelProps) {
  const simulationState = useSimulationStore((state) => state.simulationState);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const { highlightIn3D } = useAnalyticsVisuals();
  const result = useMemo(
    () => analyzeBottlenecks(simulationState, { interSatelliteLinksEnabled }),
    [simulationState, interSatelliteLinksEnabled],
  );

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const satellite of simulationState.satellites) {
      map.set(nodeKey({ kind: "satellite", id: satellite.id }), satellite.name);
    }
    for (const station of simulationState.groundStations) {
      map.set(nodeKey({ kind: "ground-station", id: station.id }), station.name);
    }
    return map;
  }, [simulationState]);

  const selectNode = (kind: "satellite" | "ground-station", id: string): void => {
    if (kind === "satellite") selectEntity({ kind: "satellite", id });
    else selectEntity({ kind: "ground-station", id });
  };

  const topEntries = result.ranking.filter((entry) => entry.criticalityScore > 1e-9);
  const remainingEntries = result.ranking.filter((entry) => entry.criticalityScore <= 1e-9);

  return (
    <div className="space-y-3" data-explain-id="bottlenecks-panel">
      <section className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <ListOrdered aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              <div className={LABEL}>Critical infrastructure</div>
              <ExplanationButton explanationId="bottlenecks" />
              <ExplanationButton explanationId="redundancy" />
            </div>
            <p className="mt-1 text-[11px] text-ink-faint">
              Hypothetical single-node removal using isolated network calculations. The active simulation is not changed.
            </p>
          </div>
          <span className="rounded border border-line px-2 py-1 font-mono text-[10px] text-ink-faint">
            {result.ranking.length} nodes evaluated
          </span>
        </div>

        {topEntries.length === 0 ? (
          <p className="mt-3 text-[11px] text-ink-faint">
            No single-node removal changed ground access, largest component, or served demand in this snapshot.
          </p>
        ) : (
          <div className="mt-3 space-y-1.5">
            {topEntries.slice(0, 3).map((entry) => (
              <div
                key={nodeKey(entry.ref)}
                className="flex items-center gap-2 rounded border border-line/70 px-2.5 py-2 text-[11px]"
              >
                <span className="w-4 shrink-0 font-mono text-[10px] text-ink-faint">{entry.rank}</span>
                <button
                  type="button"
                  onClick={() => selectNode(entry.kind, entry.ref.id)}
                  className="min-w-0 flex-1 cursor-pointer truncate text-left text-ink hover:text-accent-strong"
                >
                  {entry.name}
                </button>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink">
                  {entry.criticalityScore.toFixed(2)}
                </span>
                <span className="hidden shrink-0 font-mono text-[10px] tabular-nums text-ink-faint sm:inline">
                  ground −{formatPercent(entry.components.groundAccessLoss, 0)}
                </span>
                <HighlightButton
                  onClick={() =>
                    highlightIn3D({
                      label: `Critical node: ${entry.name} (score ${entry.criticalityScore.toFixed(2)})`,
                      color: HIGHLIGHT_COLORS.critical,
                      nodeKeys: [nodeKey(entry.ref)],
                    })
                  }
                />
              </div>
            ))}
            {topEntries.length > 3 ? (
              <Collapsible
                title={`Full criticality ranking (${topEntries.length})`}
                description="All nodes with a measured single-removal loss"
                className="border-t border-line/70 pt-2"
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] border-collapse text-left text-[10px]">
                    <thead className="text-[10px] text-ink-faint">
                      <tr className="border-b border-line/70">
                        <th className="py-1.5 pr-2 font-medium">Node</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Criticality</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Ground loss</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Largest loss</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Served loss</th>
                        <th className="py-1.5 pr-2 text-center font-medium">Articulation</th>
                        <th className="py-1.5 font-medium" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/50">
                      {topEntries.map((entry) => (
                        <tr key={nodeKey(entry.ref)}>
                          <td className="py-1.5 pr-2 text-ink-muted">{entry.name}</td>
                          <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink">{entry.criticalityScore.toFixed(3)}</td>
                          <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatPercent(entry.components.groundAccessLoss, 0)}</td>
                          <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatPercent(entry.components.largestComponentLoss, 0)}</td>
                          <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatPercent(entry.components.demandThroughputLoss, 0)}</td>
                          <td className="py-1.5 pr-2 text-center">{entry.articulationPoint ? <span className="text-warn">Yes</span> : <span className="text-ink-faint">No</span>}</td>
                          <td className="py-1.5 text-right">
                            <HighlightButton
                              onClick={() =>
                                highlightIn3D({
                                  label: `Critical node: ${entry.name} (score ${entry.criticalityScore.toFixed(2)})`,
                                  color: HIGHLIGHT_COLORS.critical,
                                  nodeKeys: [nodeKey(entry.ref)],
                                })
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Collapsible>
            ) : null}
            {remainingEntries.length > 0 ? (
              <p className="text-[10px] text-ink-faint">
                {remainingEntries.length} other node(s) showed zero measured loss.
              </p>
            ) : null}
            <p className="text-[10px] leading-relaxed text-ink-faint">
              Criticality combines ground-access loss, largest-component loss, and served-demand loss.{" "}
              <span className="font-mono text-ink-faint">{result.thresholds.criticalityFormula}</span>
            </p>
          </div>
        )}
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className={CARD}>
          <div className="flex items-center gap-1.5">
            <GitBranch aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
            <div className={LABEL}>Articulation points</div>
          </div>
          <p className="mt-1 text-[11px] text-ink-faint">
            Nodes whose removal splits the active graph into more components.
          </p>
          {result.articulationPointKeys.length === 0 ? (
            <p className="mt-2 text-[11px] text-signal">No articulation points in the active graph.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {result.articulationPointKeys.map((key) => (
                <li key={key} className="flex items-center justify-between gap-2 rounded border border-line/70 px-2 py-1.5 text-[11px]">
                  <span className="min-w-0 truncate text-ink">{names.get(key) ?? formatNodeKey(key)}</span>
                  <HighlightButton
                    onClick={() =>
                      highlightIn3D({
                        label: `Articulation point: ${names.get(key) ?? formatNodeKey(key)}`,
                        color: HIGHLIGHT_COLORS.articulation,
                        nodeKeys: [key],
                      })
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={CARD}>
          <div className="flex items-center gap-1.5">
            <Network aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
            <div className={LABEL}>Capacity alerts</div>
            <ExplanationButton explanationId="communication-capacity" />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
            <div className="rounded border border-line/70 px-2.5 py-2">
              <div className="text-ink-faint">Overloaded links</div>
              <div className="mt-1 font-mono text-lg text-ink">{result.capacity.overloadedLinks.length}</div>
            </div>
            <div className="rounded border border-line/70 px-2.5 py-2">
              <div className="text-ink-faint">Near capacity</div>
              <div className="mt-1 font-mono text-lg text-ink">{result.capacity.nearCapacityLinks.length}</div>
            </div>
            <div className="rounded border border-line/70 px-2.5 py-2">
              <div className="text-ink-faint">Busy stations</div>
              <div className="mt-1 font-mono text-lg text-ink">{result.capacity.highUtilizationStations.length}</div>
            </div>
            <div className="rounded border border-line/70 px-2.5 py-2">
              <div className="text-ink-faint">Constrained satellites</div>
              <div className="mt-1 font-mono text-lg text-ink">{result.capacity.constrainedSatellites.length}</div>
            </div>
          </div>
          <Collapsible
            title="Capacity bottleneck details"
            description="Overloaded and near-capacity links, stations, and satellites"
            className="mt-3 border-t border-line/70 pt-2.5"
          >
            <div className="space-y-3 text-[10px]">
              <div>
                <div className="flex items-center gap-1 font-medium text-ink-muted">
                  <AlertTriangle aria-hidden="true" className="h-3 w-3 text-danger" />
                  Overloaded links ({result.capacity.overloadedLinks.length})
                </div>
                {result.capacity.overloadedLinks.length === 0 ? (
                  <p className="mt-1 text-ink-faint">No active link carries unserved demand above capacity.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {result.capacity.overloadedLinks.map((link) => (
                      <li key={link.linkId} className="flex items-center justify-between gap-2 rounded border border-danger/25 bg-danger/[0.05] px-2 py-1">
                        <span className="min-w-0">
                          <span className="block truncate text-ink">{link.label}</span>
                          <span className="font-mono text-[9px] text-ink-faint">
                            {formatMegabitsPerSecond(link.allocatedDemandMbps)} / {formatMegabitsPerSecond(link.capacityMbps)} allocated · {formatMegabitsPerSecond(link.unservedDemandMbps)} unserved
                          </span>
                        </span>
                        <HighlightButton
                          onClick={() =>
                            highlightIn3D({
                              label: `Overloaded link: ${link.label}`,
                              color: HIGHLIGHT_COLORS.overloaded,
                              linkIds: [link.linkId],
                            })
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <div className="font-medium text-ink-muted">
                  Links approaching capacity (≥ {Math.round(result.thresholds.nearCapacityUtilization * 100)}%) ({result.capacity.nearCapacityLinks.length})
                </div>
                {result.capacity.nearCapacityLinks.length === 0 ? (
                  <p className="mt-1 text-ink-faint">None above the threshold.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {result.capacity.nearCapacityLinks.slice(0, 5).map((link) => (
                      <li key={link.linkId} className="flex items-center justify-between gap-2 px-1">
                        <span className="min-w-0 truncate text-ink-muted">{link.label}</span>
                        <span className="flex shrink-0 items-center gap-2 font-mono text-[9px] text-ink-faint">
                          {formatPercent(link.utilization, 0)} used
                          <HighlightButton
                            label="3D"
                            onClick={() =>
                              highlightIn3D({
                                label: `Near-capacity link: ${link.label}`,
                                color: HIGHLIGHT_COLORS.constraint,
                                linkIds: [link.linkId],
                              })
                            }
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <div className="flex items-center gap-1 font-medium text-ink-muted">
                  <RadioTower aria-hidden="true" className="h-3 w-3" />
                  High-utilization stations ({result.capacity.highUtilizationStations.length})
                </div>
                {result.capacity.highUtilizationStations.length === 0 ? (
                  <p className="mt-1 text-ink-faint">No station above the threshold.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {result.capacity.highUtilizationStations.map((station) => (
                      <li key={station.stationId} className="flex items-center justify-between gap-2 px-1">
                        <span className="min-w-0 truncate text-ink-muted">{station.name}</span>
                        <span className="shrink-0 font-mono text-[9px] text-ink-faint">
                          {formatPercent(station.utilization, 0)} · {formatMegabitsPerSecond(station.allocatedDemandMbps)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Collapsible>
        </section>
      </div>

      <section className={CARD}>
        <Collapsible
          title={`Hypothetical node-removal details (${result.removals.length})`}
          description="Before and after metrics for every operational node"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[10px]">
              <thead className="text-[10px] text-ink-faint">
                <tr className="border-b border-line/70">
                  <th className="py-1.5 pr-2 font-medium">Node</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Ground reachable</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Largest component</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Served demand</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Unserved increase</th>
                  <th className="py-1.5 text-right font-medium">Loses ground access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {result.removals.map((removal) => (
                  <tr key={nodeKey(removal.ref)}>
                    <td className="py-1.5 pr-2 text-ink-muted">{removal.name}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">
                      {removal.groundReachableSatellitesBefore} → {removal.groundReachableSatellitesAfter}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">
                      {removal.largestComponentBefore} → {removal.largestComponentAfter}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">
                      {(removal.allocatedDemandBeforeMbps / 1).toFixed(0)} → {(removal.allocatedDemandAfterMbps / 1).toFixed(0)} Mbps
                    </td>
                    <td className={cn("py-1.5 pr-2 text-right font-mono tabular-nums", removal.unservedDemandIncreaseMbps > 0 ? "text-danger" : "text-ink-faint")}>
                      +{removal.unservedDemandIncreaseMbps.toFixed(0)} Mbps
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums text-ink-muted">
                      {removal.satellitesLosingGroundAccessIds.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Collapsible>
      </section>
    </div>
  );
}
