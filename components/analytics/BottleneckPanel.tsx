"use client";

import { useMemo } from "react";
import { AlertTriangle, GitBranch, ListOrdered, Network, RadioTower } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { analyzeBottlenecks } from "@/lib/simulation/analysis/bottlenecks";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { formatMegabitsPerSecond, formatPercent } from "@/lib/format/geo";
import { cn } from "@/lib/utils/cn";
import { useSimulationStore } from "@/store/simulationStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { HIGHLIGHT_COLORS, useAnalyticsVisuals } from "./useAnalyticsVisuals";
import { formatNodeKey } from "./format";

const CARD = "rounded-lg border border-line bg-panel/50 p-3";
const LABEL = "text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint";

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
      className="shrink-0 cursor-pointer rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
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

  const topEntries = result.ranking.filter((entry) => entry.criticalityScore > 1e-9).slice(0, 8);
  const remainingEntries = result.ranking.filter((entry) => entry.criticalityScore <= 1e-9);

  return (
    <div className="space-y-4" data-explain-id="bottlenecks-panel">
      <section className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <ListOrdered aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              <div className={LABEL}>Critical infrastructure ranking</div>
              <ExplanationButton explanationId="bottlenecks" />
              <ExplanationButton explanationId="redundancy" />
            </div>
            <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-ink-faint">
              Hypothetical single-node removal using isolated graph and network calculations. The active simulation is not changed.
              Criticality is a transparent composite of measured losses, not a connection count:
              <span className="mt-1 block font-mono text-[9px] text-ink-muted">{result.thresholds.criticalityFormula}</span>
            </p>
          </div>
          <span className="rounded border border-line px-2 py-1 font-mono text-[9px] text-ink-faint">
            {result.ranking.length} operational nodes evaluated
          </span>
        </div>

        {topEntries.length === 0 ? (
          <p className="mt-3 text-[10px] text-ink-faint">
            No single-node removal changed ground access, largest component, or served demand in the current snapshot.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-[10px]">
              <thead className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                <tr className="border-b border-line/70">
                  <th className="py-1.5 pr-2 font-medium">#</th>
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
                    <td className="py-1.5 pr-2 font-mono text-ink-faint">{entry.rank}</td>
                    <td className="py-1.5 pr-2">
                      <button
                        type="button"
                        onClick={() => selectNode(entry.kind, entry.ref.id)}
                        className="cursor-pointer text-left text-ink hover:text-accent-strong"
                      >
                        {entry.name}
                      </button>
                      <span className="ml-1.5 font-mono text-[9px] text-ink-faint">{entry.kind === "satellite" ? "SAT" : "GS"}</span>
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink">{entry.criticalityScore.toFixed(3)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatPercent(entry.components.groundAccessLoss, 0)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatPercent(entry.components.largestComponentLoss, 0)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatPercent(entry.components.demandThroughputLoss, 0)}</td>
                    <td className="py-1.5 pr-2 text-center">
                      {entry.articulationPoint ? <span className="text-warn">Yes</span> : <span className="text-ink-faint">No</span>}
                    </td>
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
        )}
        {remainingEntries.length > 0 ? (
          <p className="mt-2 text-[9px] text-ink-faint">
            {remainingEntries.length} other operational node(s) had zero measured loss under single-node removal.
          </p>
        ) : null}
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className={CARD}>
          <div className="flex items-center gap-1.5">
            <GitBranch aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
            <div className={LABEL}>Articulation points</div>
            <span className="ml-auto rounded border border-line px-1.5 py-0.5 font-mono text-[9px] text-ink-faint">
              Tarjan DFS
            </span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
            An articulation point is a node whose removal increases the number of connected components.
            It is a structural single point of failure for paths through it. Being an articulation point does not mean it is failed.
          </p>
          {result.articulationPointKeys.length === 0 ? (
            <p className="mt-2 text-[10px] text-signal">No articulation points in the current active graph.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {result.articulationPointKeys.map((key) => (
                <li key={key} className="flex items-center justify-between gap-2 rounded border border-line/60 bg-void/25 px-2 py-1 text-[10px]">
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
            <div className={LABEL}>Capacity bottlenecks</div>
            <ExplanationButton explanationId="communication-capacity" />
          </div>
          <div className="mt-2 space-y-3 text-[10px]">
            <div>
              <div className="flex items-center gap-1 font-medium text-ink-muted">
                <AlertTriangle aria-hidden="true" className="h-3 w-3 text-danger" />
                Overloaded links ({result.capacity.overloadedLinks.length})
              </div>
              {result.capacity.overloadedLinks.length === 0 ? (
                <p className="mt-1 text-[9px] text-ink-faint">None. No active link carries unserved demand or offered demand above capacity.</p>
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
              <div className="font-medium text-ink-muted">Links approaching capacity (≥ {Math.round(result.thresholds.nearCapacityUtilization * 100)}% used) ({result.capacity.nearCapacityLinks.length})</div>
              {result.capacity.nearCapacityLinks.length === 0 ? (
                <p className="mt-1 text-[9px] text-ink-faint">None above the utilization threshold.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {result.capacity.nearCapacityLinks.slice(0, 5).map((link) => (
                    <li key={link.linkId} className="flex items-center justify-between gap-2 px-1">
                      <span className="min-w-0 truncate text-ink-muted">{link.label}</span>
                      <span className="flex shrink-0 items-center gap-2 font-mono text-[9px] text-ink-faint">
                        {formatPercent(link.utilization, 0)} used · {formatMegabitsPerSecond(link.remainingCapacityMbps)} spare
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
                High-utilization stations (≥ {Math.round(result.thresholds.highStationUtilization * 100)}%) ({result.capacity.highUtilizationStations.length})
              </div>
              {result.capacity.highUtilizationStations.length === 0 ? (
                <p className="mt-1 text-[9px] text-ink-faint">No station above the utilization threshold.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {result.capacity.highUtilizationStations.map((station) => (
                    <li key={station.stationId} className="flex items-center justify-between gap-2 px-1">
                      <span className="min-w-0 truncate text-ink-muted">{station.name}</span>
                      <span className="flex shrink-0 items-center gap-2 font-mono text-[9px] text-ink-faint">
                        {formatPercent(station.utilization, 0)} · {formatMegabitsPerSecond(station.allocatedDemandMbps)} / {formatMegabitsPerSecond(station.capacityMbps)}
                        <HighlightButton
                          label="3D"
                          onClick={() =>
                            highlightIn3D({
                              label: `High-utilization station: ${station.name} (${formatPercent(station.utilization, 0)})`,
                              color: HIGHLIGHT_COLORS.constraint,
                              nodeKeys: [nodeKey({ kind: "ground-station", id: station.stationId })],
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
              <div className="font-medium text-ink-muted">Satellites depending on limited capacity ({result.capacity.constrainedSatellites.length})</div>
              {result.capacity.constrainedSatellites.length === 0 ? (
                <p className="mt-1 text-[9px] text-ink-faint">No operational satellite carries unserved demand or high incident utilization.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {result.capacity.constrainedSatellites.slice(0, 5).map((satellite) => (
                    <li key={satellite.satelliteId} className="flex items-center justify-between gap-2 px-1">
                      <span className="min-w-0 truncate text-ink-muted">{satellite.name}</span>
                      <span className="flex shrink-0 items-center gap-2 font-mono text-[9px] text-ink-faint">
                        {formatPercent(satellite.utilization, 0)} · {formatMegabitsPerSecond(satellite.unservedDemandMbps)} unserved
                        <HighlightButton
                          label="3D"
                          onClick={() =>
                            highlightIn3D({
                              label: `Constrained satellite: ${satellite.name}`,
                              color: HIGHLIGHT_COLORS.constraint,
                              nodeKeys: [nodeKey({ kind: "satellite", id: satellite.satelliteId })],
                              linkIds: satellite.incidentLinkIds,
                            })
                          }
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className={CARD}>
        <details>
          <summary className="cursor-pointer select-none text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Hypothetical node-removal details ({result.removals.length})
          </summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-[10px]">
              <thead className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">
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
        </details>
      </section>
    </div>
  );
}
