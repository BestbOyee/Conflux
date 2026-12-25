"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ExternalLink } from "lucide-react";
import { useInterfaceStore } from "@/store/interfaceStore";
import { cn } from "@/lib/utils/cn";
import type {
  InfrastructureIntelligenceReport,
  IntelligenceWorkspaceTab,
  TopologyNode,
} from "@/types/intelligence";

const COMPONENT_COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#fb7185", "#22d3ee", "#f472b6", "#94a3b8"];

function shortLabel(label: string): string {
  return label.length > 14 ? `${label.slice(0, 13)}…` : label;
}

function TopologyMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line/70 bg-void/30 px-2.5 py-2">
      <div className="text-[9px] font-medium uppercase tracking-wide text-ink-faint">{label}</div>
      <div className="mt-1 font-mono text-[13px] leading-none text-ink">{value}</div>
    </div>
  );
}

export function TopologyPanel({
  report,
  onOpenTab,
}: {
  report: InfrastructureIntelligenceReport;
  onOpenTab: (tab: IntelligenceWorkspaceTab) => void;
}) {
  const router = useRouter();
  const topology = report.topology;
  const positions = topology.layout.positions;
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const selectedNodeKey =
    selectedEntity !== null &&
    (selectedEntity.kind === "satellite" || selectedEntity.kind === "ground-station")
      ? `${selectedEntity.kind}:${selectedEntity.id}`
      : null;
  const selectedNode = useMemo(
    () => topology.nodes.find((node) => node.key === selectedNodeKey) ?? null,
    [topology, selectedNodeKey],
  );
  const criticalEntry = useMemo(
    () => (selectedNodeKey === null ? null : (report.criticality.nodes.find((entry) => entry.key === selectedNodeKey) ?? null)),
    [report, selectedNodeKey],
  );
  const nodeVulnerabilities = useMemo(
    () =>
      selectedNodeKey === null
        ? []
        : report.vulnerabilities.vulnerabilities.filter((vulnerability) =>
            vulnerability.affectedNodeKeys.includes(selectedNodeKey),
          ),
    [report, selectedNodeKey],
  );

  const handleSelectNode = (node: TopologyNode): void => {
    selectEntity({ kind: node.ref.kind, id: node.ref.id });
  };

  const openInspector = (): void => {
    if (selectedNode === null) return;
    setInspectorTab("inspect");
    setWorkspaceMode("infrastructure");
    router.push("/simulation");
  };

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-line bg-panel/35 p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">Network topology analysis</h2>
            <p className="mt-0.5 max-w-3xl text-[11px] leading-relaxed text-ink-muted">
              Optional graph view of the active network, synchronized with the current simulated snapshot. Positions are deterministic diagram coordinates, not geographic or orbital positions. Click a node to select it and inspect its evidence.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[10px]">
            <button type="button" onClick={() => onOpenTab("dependencies")} className="cf-btn h-7 text-[10px]">
              Dependency Explorer
              <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <TopologyMetric label="Nodes" value={String(topology.nodes.length)} />
          <TopologyMetric label="Connected components" value={String(topology.componentCount)} />
          <TopologyMetric label="Largest component" value={`${topology.largestComponentSize} nodes`} />
          <TopologyMetric
            label="Fragmentation"
            value={topology.fragmentation === null ? "n/a" : `${(topology.fragmentation * 100).toFixed(1)}%`}
          />
          <TopologyMetric label="Diameter (hops)" value={topology.diameter === null ? "n/a" : String(topology.diameter)} />
          <TopologyMetric
            label="Avg path length"
            value={topology.averagePathLength === null ? "n/a" : topology.averagePathLength.toFixed(2)}
          />
          <TopologyMetric label="Network density" value={topology.networkDensity.toFixed(3)} />
          <TopologyMetric label="Avg active degree" value={topology.averageDegree.toFixed(2)} />
          <TopologyMetric label="Articulation points" value={String(topology.articulationPointKeys.length)} />
          <TopologyMetric label="Bridge links" value={String(topology.bridgeLinkIds.length)} />
          <TopologyMetric label="Isolated nodes" value={String(topology.isolatedNodeKeys.length)} />
          <TopologyMetric label="Offline nodes" value={String(topology.failedNodeKeys.length)} />
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
          Diameter and average path length are unweighted hop counts and are shown for the whole network only when it is a single connected component; per-component values are listed below. Offline nodes remain as isolated vertices.
        </p>
      </section>

      <section className="rounded-lg border border-line bg-panel/35 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 pb-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-ink-faint">
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full bg-sky-400" /> satellite</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-2 bg-pink-400" /> ground station</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full border-2 border-amber-300" /> critical</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full border border-dashed border-rose-400" /> vulnerable</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-sky-400" /> active</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-amber-400" /> degraded / critical link</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-rose-500" /> failed</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-fuchsia-400" /> capacity bottleneck</span>
          </div>
          {selectedNode !== null ? (
            <span className="font-mono text-[9px] text-ink-faint">Selected: {selectedNode.key}</span>
          ) : (
            <span className="text-[9px] text-ink-faint">Click a node to inspect it.</span>
          )}
        </div>
        <div className="cf-scroll-region overflow-x-auto rounded border border-line/70 bg-[#040a12]">
          <svg
            viewBox={`0 0 ${topology.layout.width} ${topology.layout.height}`}
            className="h-auto w-full min-w-[680px]"
            role="img"
            aria-label={`Network topology graph with ${topology.nodes.length} nodes, ${topology.links.length} links, and ${topology.componentCount} connected components`}
          >
            <defs>
              <pattern id="intel-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(148,163,184,0.07)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width={topology.layout.width} height={topology.layout.height} fill="url(#intel-grid)" />
            {topology.links.map((link) => {
              const source = positions[`${link.source.kind}:${link.source.id}`];
              const destination = positions[`${link.destination.kind}:${link.destination.id}`];
              if (source === undefined || destination === undefined) return null;
              const bottleneck = link.status === "active" && (link.unservedDemandMbps > 1e-9 || link.utilization >= 0.75);
              const stroke =
                link.status === "failed"
                  ? "#fb7185"
                  : link.critical
                    ? "#fbbf24"
                    : bottleneck
                      ? "#e879f9"
                      : link.degraded
                        ? "#fbbf24"
                        : "#38bdf8";
              return (
                <line
                  key={link.linkId}
                  x1={source.x}
                  y1={source.y}
                  x2={destination.x}
                  y2={destination.y}
                  stroke={stroke}
                  strokeWidth={link.critical || bottleneck ? 2 : 1.2}
                  strokeOpacity={link.status === "failed" ? 0.7 : 0.65}
                  strokeDasharray={link.status === "failed" ? "5 4" : link.degraded ? "3 3" : undefined}
                >
                  <title>
                    {link.linkId} · {link.status}
                    {link.degraded ? " · degraded" : ""} · {(link.utilization * 100).toFixed(0)}% utilized · {link.unservedDemandMbps.toFixed(1)} Mbps unserved
                  </title>
                </line>
              );
            })}
            {topology.nodes.map((node) => {
              const position = positions[node.key];
              if (position === undefined) return null;
              const componentColor = COMPONENT_COLORS[node.componentIndex % COMPONENT_COLORS.length] ?? "#38bdf8";
              const baseColor = !node.operational
                ? "#ef4444"
                : node.kind === "satellite"
                  ? componentColor
                  : "#f472b6";
              const selected = node.key === selectedNodeKey;
              return (
                <g
                  key={node.key}
                  transform={`translate(${position.x} ${position.y})`}
                  onClick={() => handleSelectNode(node)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      handleSelectNode(node);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`Select ${node.label}, ${node.kind}, ${node.operational ? "operational" : "offline"}${node.critical ? ", critical" : ""}${node.vulnerable ? ", vulnerable" : ""}`}
                  className="cursor-pointer outline-none focus-visible:opacity-80"
                >
                  <title>
                    {node.label} · {node.kind} · {node.status} · degree {node.degree}
                    {node.groundReachable ? " · ground reachable" : ""}
                    {node.critical ? " · critical" : ""}
                    {node.vulnerable ? " · vulnerable" : ""}
                    {" · component "}
                    {node.componentIndex + 1}
                  </title>
                  {selected ? <circle r={13} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={1.5} /> : null}
                  {node.critical ? <circle r={11} fill="none" stroke="#fbbf24" strokeWidth={2} /> : null}
                  {node.vulnerable ? (
                    <circle r={14} fill="none" stroke="#fb7185" strokeWidth={1.5} strokeDasharray="3 2" />
                  ) : null}
                  {node.kind === "satellite" ? (
                    <circle
                      r={5.5}
                      fill={node.operational ? baseColor : "#1f2937"}
                      stroke={baseColor}
                      strokeWidth={node.operational ? 1 : 1.6}
                      fillOpacity={node.operational ? 0.92 : 0.8}
                    />
                  ) : (
                    <rect
                      x={-6}
                      y={-6}
                      width={12}
                      height={12}
                      rx={2}
                      fill={node.operational ? "#881337" : "#1f2937"}
                      stroke={baseColor}
                      strokeWidth={1.6}
                      fillOpacity={0.95}
                    />
                  )}
                  {node.operational && !node.groundReachable ? (
                    <circle r={2} fill="#f8fafc" fillOpacity={0.85} />
                  ) : null}
                  <text
                    y={22}
                    textAnchor="middle"
                    fill={node.operational ? "#cbd5e1" : "#94a3b8"}
                    fontSize={8.5}
                    style={{ pointerEvents: "none", userSelect: "none" }}
                  >
                    {shortLabel(node.label)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {selectedNode !== null ? (
        <section className="rounded-lg border border-accent/30 bg-accent/[0.03] p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="cf-section-label">Selected topology node</div>
              <h2 className="mt-0.5 text-[14px] font-semibold text-ink">
                {selectedNode.label}
                <span className="ml-2 text-[10px] font-normal uppercase tracking-wide text-ink-faint">
                  {selectedNode.kind === "satellite" ? "satellite" : "ground station"} · {selectedNode.status}
                </span>
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onOpenTab("dependencies")} className="cf-btn h-7 text-[10px]">
                Dependency profile
                <ArrowRight aria-hidden="true" className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={openInspector}
                title="Inspect in Simulation (state is preserved)"
                className="cf-btn cf-btn-primary h-7 text-[10px]"
              >
                <ExternalLink aria-hidden="true" className="h-3 w-3" />
                Open infrastructure inspector
              </button>
            </div>
          </div>
          <div className="mt-2 grid gap-3 lg:grid-cols-2">
            <dl className="space-y-0.5 rounded-md border border-line/70 bg-void/30 px-3 py-2 font-mono text-[10px] text-ink-muted">
              <div className="flex justify-between gap-3"><dt className="text-ink-faint">Active degree</dt><dd>{selectedNode.degree}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-faint">Ground reachable</dt><dd>{selectedNode.groundReachable ? "yes" : "no"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-faint">Component</dt><dd>#{selectedNode.componentIndex + 1}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-faint">Critical / vulnerable / single point</dt><dd>{selectedNode.critical ? "critical" : "—"} / {selectedNode.vulnerable ? "vulnerable" : "—"} / {selectedNode.singlePointOfFailure ? "SPOF" : "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-faint">Geographic region</dt><dd>{selectedNode.geographicRegion ?? "—"}</dd></div>
              {criticalEntry !== null ? (
                <>
                  <div className="flex justify-between gap-3"><dt className="text-ink-faint">Criticality rank / score</dt><dd>#{criticalEntry.rank} / {criticalEntry.criticalityScore.toFixed(2)}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-ink-faint">Degree / betweenness / dependents</dt><dd>{criticalEntry.measures.degree} / {criticalEntry.measures.betweenness.toFixed(2)} / {criticalEntry.measures.dependentNodeCount}</dd></div>
                </>
              ) : null}
            </dl>
            <div>
              <div className="cf-section-label">Evidence summary</div>
              {criticalEntry !== null ? (
                <ul className="mt-1 list-inside list-disc space-y-0.5 text-[10px] leading-relaxed text-ink-muted">
                  {criticalEntry.explanation.slice(0, 4).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[10px] text-ink-faint">No criticality entry for this node.</p>
              )}
              {nodeVulnerabilities.length > 0 ? (
                <p className="mt-1.5 text-[10px] leading-snug text-rose-200/90">
                  Named by {nodeVulnerabilities.length} vulnerability finding(s):{" "}
                  {nodeVulnerabilities.slice(0, 3).map((vulnerability) => `${vulnerability.name} (${vulnerability.severity})`).join("; ")}
                  {nodeVulnerabilities.length > 3 ? "; …" : ""}
                </p>
              ) : (
                <p className="mt-1.5 text-[10px] text-ink-faint">Not named by any current vulnerability finding.</p>
              )}
            </div>
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <h2 className="text-[13px] font-semibold text-ink">Connected components</h2>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Component colors in the graph match this list. Each component reports its size, active nodes, active internal links, diameter, and average path length.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-[10px]">
              <thead className="text-ink-faint">
                <tr>
                  <th className="py-1 pr-3 font-medium">#</th>
                  <th className="py-1 pr-3 font-medium">Nodes</th>
                  <th className="py-1 pr-3 font-medium">Operational sats / stations</th>
                  <th className="py-1 pr-3 font-medium">Internal active links</th>
                  <th className="py-1 pr-3 font-medium">Diameter</th>
                  <th className="py-1 font-medium">Avg path</th>
                </tr>
              </thead>
              <tbody className="font-mono text-ink-muted">
                {topology.components.map((component) => (
                  <tr key={component.index} className="border-t border-line/50">
                    <td className="py-1 pr-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: COMPONENT_COLORS[component.index % COMPONENT_COLORS.length] }}
                        />
                        {component.index + 1}
                      </span>
                    </td>
                    <td className="py-1 pr-3">{component.size}</td>
                    <td className="py-1 pr-3">{component.operationalSatellites} / {component.operationalGroundStations}</td>
                    <td className="py-1 pr-3">{component.edgeCount}</td>
                    <td className="py-1 pr-3">{component.diameter}</td>
                    <td className="py-1">{component.averagePathLength === null ? "n/a" : component.averagePathLength.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <h2 className="text-[13px] font-semibold text-ink">Redundancy &amp; isolation distribution</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <TopologyMetric label="Degree 0 (isolated)" value={String(topology.redundancyDistribution.degreeZero)} />
            <TopologyMetric label="Degree 1" value={String(topology.redundancyDistribution.degreeOne)} />
            <TopologyMetric label="Degree 2" value={String(topology.redundancyDistribution.degreeTwo)} />
            <TopologyMetric label="Degree 3 or more" value={String(topology.redundancyDistribution.degreeThreeOrMore)} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {Object.entries(topology.redundancyDistribution.degreeCounts)
              .sort(([left], [right]) => Number(left) - Number(right))
              .map(([degree, count]) => (
                <span key={degree} className={cn("rounded border border-line px-1.5 py-0.5 font-mono text-[9px] text-ink-muted")}>
                  {count} node(s) with degree {degree}
                </span>
              ))}
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">{topology.limitations}</p>
          <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">{report.limitations}</p>
        </section>
      </div>
    </div>
  );
}
