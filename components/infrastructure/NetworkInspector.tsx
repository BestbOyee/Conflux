"use client";

import { useMemo } from "react";
import {
  Activity,
  CircleDot,
  GitBranch,
  Network,
  RadioTower,
  Unplug,
} from "lucide-react";
import {
  INTER_SATELLITE_LINK_COLOR,
  LINK_TYPE_LABELS,
  SATELLITE_GROUND_LINK_COLOR,
} from "@/components/space/networkVisuals";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { formatMegabitsPerSecond, formatPercent } from "@/lib/format/geo";
import { analyzeNetworkGraph } from "@/lib/simulation/network/networkModel";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { NetworkNodeRef } from "@/types/network";
import type { SimulationMetrics } from "@/types/simulation";

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint";

function MetricRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] tabular-nums text-ink-muted">{value}</dd>
    </div>
  );
}

function formatFixed(value: number, digits = 2): string {
  return Number.isFinite(value) ? value.toFixed(digits) : "—";
}

function connectivityStatus(metrics: SimulationMetrics): string {
  const nodeCount = metrics.totalSatellites + metrics.totalGroundStations;
  if (nodeCount === 0) {
    return "No infrastructure";
  }
  if (metrics.activeLinks === 0) {
    return "No active links";
  }
  if (metrics.connectedComponents === 1) {
    return "Single connected network";
  }
  if (metrics.largestComponentSize > 1) {
    return "Partially connected";
  }
  return "All nodes isolated";
}

/**
 * Network inspection panel driven entirely by the engine snapshot and the pure
 * graph analysis module. It lists counted metrics, active connections,
 * connected components, isolated nodes, and current connectivity status.
 */
export function NetworkInspector() {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const metrics = useSimulationStore((state) => state.simulationState.metrics);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);

  const analysis = useMemo(
    () => analyzeNetworkGraph(satellites, groundStations, links),
    [satellites, groundStations, links],
  );

  const labelByNodeKey = useMemo(() => {
    const labels = new Map<string, string>();
    for (const satellite of satellites) {
      labels.set(nodeKey({ kind: "satellite", id: satellite.id }), satellite.name);
    }
    for (const station of groundStations) {
      labels.set(nodeKey({ kind: "ground-station", id: station.id }), station.name);
    }
    return labels;
  }, [satellites, groundStations]);

  const labelForRef = (ref: NetworkNodeRef): string =>
    labelByNodeKey.get(nodeKey(ref)) ?? `${ref.kind === "satellite" ? "Satellite" : "Station"} ${ref.id}`;

  if (metrics === null) {
    return (
      <section className="border-b border-line px-4 py-4" data-explain-id="network-inspector">
        <h3 className={SECTION_LABEL_CLASS}>Network analytics</h3>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
          No network metrics are computed for this state.
        </p>
      </section>
    );
  }

  const status = connectivityStatus(metrics);
  const operationalNodes = metrics.operationalSatellites + metrics.operationalGroundStations;
  const totalNodes = metrics.totalSatellites + metrics.totalGroundStations;

  return (
    <section className="border-b border-line px-4 py-4" data-explain-id="network-inspector">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className={SECTION_LABEL_CLASS}>Network inspector</h3>
        <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-accent-strong">
          <Activity aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
          Live graph
        </span>
      </div>

      <div className="mt-3 rounded-md border border-line bg-void/40 px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
          <CircleDot aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
          Connectivity status
          <span className="ml-auto flex items-center">
            <ExplanationButton explanationId="network-connectivity" />
            <ExplanationButton explanationId="connected-components" />
          </span>
        </div>
        <div className="mt-1.5 text-[12px] font-semibold text-ink">{status}</div>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
          {operationalNodes} of {totalNodes} nodes operational · largest component{" "}
          {metrics.largestComponentSize} of {totalNodes} nodes
        </p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded border border-line/70 bg-panel/40 px-2.5 py-2">
          <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            <Network aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
            Active links
          </div>
          <div className="mt-1 font-mono text-base leading-none tabular-nums text-ink">
            {metrics.activeLinks}
          </div>
          <div className="mt-1 text-[9px] text-ink-faint">
            {metrics.satelliteGroundLinks} sat-ground · {metrics.interSatelliteLinks} inter-sat
          </div>
        </div>
        <div className="rounded border border-line/70 bg-panel/40 px-2.5 py-2">
          <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            <GitBranch aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
            Components
          </div>
          <div className="mt-1 font-mono text-base leading-none tabular-nums text-ink">
            {metrics.connectedComponents}
          </div>
          <div className="mt-1 text-[9px] text-ink-faint">
            {metrics.isolatedNodes} isolated nodes
          </div>
        </div>
        <div className="rounded border border-line/70 bg-panel/40 px-2.5 py-2">
          <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            <Unplug aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
            No ground path
          </div>
          <div className="mt-1 font-mono text-base leading-none tabular-nums text-ink">
            {metrics.satellitesWithoutGroundConnection}
          </div>
          <div className="mt-1 text-[9px] text-ink-faint">satellites</div>
        </div>
        <div className="rounded border border-line/70 bg-panel/40 px-2.5 py-2">
          <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            <RadioTower aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
            Reachable stations
          </div>
          <div className="mt-1 font-mono text-base leading-none tabular-nums text-ink">
            {metrics.reachableOperationalGroundStations}
          </div>
          <div className="mt-1 text-[9px] text-ink-faint">
            of {metrics.operationalGroundStations} operational
          </div>
        </div>
      </div>

      <dl className="mt-3 space-y-1.5 rounded-md border border-line/70 bg-void/30 px-3 py-2.5 text-[10px]">
        <MetricRow term="Total satellites" value={String(metrics.totalSatellites)} />
        <MetricRow term="Operational satellites" value={String(metrics.operationalSatellites)} />
        <MetricRow term="Total ground stations" value={String(metrics.totalGroundStations)} />
        <MetricRow
          term="Operational ground stations"
          value={String(metrics.operationalGroundStations)}
        />
        <MetricRow term="Active links" value={String(metrics.activeLinks)} />
        <MetricRow term="Failed links" value={String(metrics.failedLinks)} />
        <MetricRow term="Satellite-ground links" value={String(metrics.satelliteGroundLinks)} />
        <MetricRow term="Inter-satellite links" value={String(metrics.interSatelliteLinks)} />
        <MetricRow
          term="Ground-reachable satellites"
          value={String(metrics.groundReachableSatellites)}
        />
        <MetricRow
          term="Available link capacity"
          value={formatMegabitsPerSecond(metrics.availableLinkCapacityMbps)}
        />
        <MetricRow
          term="Allocated demand"
          value={formatMegabitsPerSecond(metrics.totalAllocatedDemandMbps)}
        />
        <MetricRow
          term="Unserved demand"
          value={formatMegabitsPerSecond(metrics.unservedDemandMbps)}
        />
        <MetricRow
          term="Overloaded links / nodes"
          value={`${metrics.overloadedLinkCount} / ${metrics.overloadedNodeCount}`}
        />
        <MetricRow
          term="Avg sat-ground visibility"
          value={formatPercent(metrics.averageSatelliteGroundVisibilityFraction, 1)}
        />
        <MetricRow term="Network density" value={formatFixed(metrics.networkDensity, 3)} />
        <MetricRow term="Average node degree" value={formatFixed(metrics.averageNodeDegree, 2)} />
        <MetricRow
          term="Largest component"
          value={`${metrics.largestComponentSize} nodes`}
        />
        <MetricRow
          term="Avg link utilization"
          value={formatPercent(metrics.averageLinkUtilization, 1)}
        />
      </dl>

      <div className="mt-3 border-t border-line/70 pt-2.5" data-tutorial-id="network-connections">
        <div className="flex items-center gap-1.5">
          <h4 className={SECTION_LABEL_CLASS}>Connections</h4>
          <ExplanationButton explanationId="communication-links" />
        </div>
        {links.length === 0 ? (
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
            No links pass visibility, range, and operational rules at this simulated time.
          </p>
        ) : (
          <ul className="mt-1.5 max-h-44 space-y-1 overflow-y-auto pr-1">
            {links.map((link) => {
              const sourceLabel = labelForRef(link.source);
              const destinationLabel = labelForRef(link.destination);
              const isSatGround = link.type === "satellite-ground";
              const failed = link.status === "failed";
              const isSelected =
                selectedEntity?.kind === "communication-link" && selectedEntity.id === link.id;
              return (
                <li key={link.id}>
                  <button
                    type="button"
                    onClick={() => selectEntity({ kind: "communication-link", id: link.id })}
                    aria-pressed={isSelected}
                    title="Inspect link"
                    className={cn(
                      "w-full cursor-pointer rounded border px-2 py-1.5 text-left transition-colors",
                      isSelected
                        ? "border-accent/40 bg-accent/10"
                        : "border-line/70 bg-panel/30 hover:border-line-strong hover:bg-white/[0.03]",
                      failed && "border-danger/30 bg-danger/[0.05]",
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: failed
                            ? "#f87171"
                            : isSatGround
                              ? SATELLITE_GROUND_LINK_COLOR
                              : INTER_SATELLITE_LINK_COLOR,
                        }}
                      />
                      <span className="min-w-0 flex-1 truncate font-mono text-ink-muted">
                        {sourceLabel} ↔ {destinationLabel}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-[9px]",
                          failed ? "text-danger" : "text-ink-faint",
                        )}
                      >
                        {failed ? "failed" : LINK_TYPE_LABELS[link.type]}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[9px] tabular-nums text-ink-faint">
                      <span>
                        {formatMegabitsPerSecond(link.capacityMbps)} · {formatPercent(link.utilization)}{" "}
                        used{failed ? " · unavailable" : ""}
                      </span>
                      <span>{link.latencyMs === null ? "—" : `${link.latencyMs.toFixed(2)} ms`}</span>
                    </div>
                    {link.unservedDemandMbps > 0 ? (
                      <div className="mt-1 text-[9px] text-warn">
                        Unserved {formatMegabitsPerSecond(link.unservedDemandMbps)} · offered{" "}
                        {formatMegabitsPerSecond(link.offeredDemandMbps)}
                      </div>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-3 border-t border-line/70 pt-2.5">
        <div className="flex items-center gap-1.5">
          <h4 className={SECTION_LABEL_CLASS}>Connected components</h4>
          <ExplanationButton explanationId="connected-components" />
        </div>
        <ul className="mt-1.5 space-y-1 text-[10px]">
          {analysis.components.map((component, index) => (
            <li key={component.id} className="rounded border border-line/70 bg-panel/30 px-2 py-1.5">
              <div className="flex items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                <span>Component {index + 1}</span>
                <span className="tabular-nums">
                  {component.size} {component.size === 1 ? "node" : "nodes"}
                </span>
              </div>
              <div className="mt-1 text-[10px] leading-relaxed text-ink-muted">
                {component.nodes.map(labelForRef).join(", ")}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 border-t border-line/70 pt-2.5">
        <h4 className={SECTION_LABEL_CLASS}>Isolated infrastructure</h4>
        {analysis.isolatedNodes.length === 0 ? (
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
            Every node has at least one active link.
          </p>
        ) : (
          <ul className="mt-1.5 flex flex-wrap gap-1">
            {analysis.isolatedNodes.map((ref) => (
              <li
                key={nodeKey(ref)}
                className="rounded border border-line/70 bg-panel/30 px-1.5 py-1 font-mono text-[9px] text-ink-muted"
              >
                {labelForRef(ref)}
              </li>
            ))}
          </ul>
        )}
      </div>

      <details className="mt-3 border-t border-line/70 pt-2.5">
        <summary
          className={cn(
            "cursor-pointer select-none list-none text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint transition-colors hover:text-ink-muted",
          )}
        >
          Nodes · {totalNodes}
        </summary>
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1 text-[10px]">
          {[...satellites.map((satellite) => ({ kind: "satellite" as const, id: satellite.id, name: satellite.name, status: satellite.status })), ...groundStations.map((station) => ({ kind: "ground-station" as const, id: station.id, name: station.name, status: station.status }))].map(
            (node) => {
              const key = nodeKey({ kind: node.kind, id: node.id });
              return (
                <li
                  key={key}
                  className="flex items-center justify-between gap-2 rounded border border-line/60 px-2 py-1"
                >
                  <span className="min-w-0 truncate font-mono text-ink-muted">{node.name}</span>
                  <span className="shrink-0 font-mono text-[9px] text-ink-faint">
                    {node.kind === "satellite" ? "sat" : "station"} · {node.status} · degree{" "}
                    {analysis.degreeByNodeKey[key] ?? 0}
                  </span>
                </li>
              );
            },
          )}
        </ul>
      </details>
    </section>
  );
}
