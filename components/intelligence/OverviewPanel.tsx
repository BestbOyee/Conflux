"use client";

import { ArrowRight, CircleAlert, ExternalLink, GitBranch, Info, ShieldAlert } from "lucide-react";
import { primaryAffectedSelection, useInspectInSimulation } from "@/hooks/useInspectInSimulation";
import { RecommendationList } from "./RecommendationList";
import type {
  InfrastructureIntelligenceReport,
  IntelligenceWorkspaceTab,
} from "@/types/intelligence";
import type { NetworkNodeRef } from "@/types/network";

function MetricCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel/35 px-3 py-2.5">
      <div className="text-[10px] font-medium uppercase tracking-wide text-ink-faint">{label}</div>
      <div className="mt-1 font-mono text-[17px] leading-none text-ink">{value}</div>
      {hint !== undefined ? <div className="mt-1 text-[10px] leading-snug text-ink-faint">{hint}</div> : null}
    </div>
  );
}

export function OverviewPanel({
  report,
  onOpenTab,
  onSelectNode,
  showRecommendations = true,
}: {
  report: InfrastructureIntelligenceReport;
  onOpenTab: (tab: IntelligenceWorkspaceTab) => void;
  onSelectNode: (ref: NetworkNodeRef) => void;
  showRecommendations?: boolean;
}) {
  const inspectInSimulation = useInspectInSimulation();
  const topology = report.topology;
  const operationalNodes = topology.nodes.filter((node) => node.operational);
  const operationalSatellites = operationalNodes.filter((node) => node.kind === "satellite").length;
  const totalSatellites = topology.nodes.filter((node) => node.kind === "satellite").length;
  const operationalStations = operationalNodes.filter((node) => node.kind === "ground-station").length;
  const totalStations = topology.nodes.filter((node) => node.kind === "ground-station").length;
  const groundReachable = topology.nodes.filter(
    (node) => node.kind === "satellite" && node.operational && node.groundReachable,
  ).length;
  const activeLinks = topology.links.filter((link) => link.status === "active").length;
  const topCritical = report.criticality.nodes.slice(0, 4);
  const topLinks = report.criticality.links.slice(0, 3);
  const vulnerabilities = report.vulnerabilities.vulnerabilities;
  const topVulnerabilities = vulnerabilities.slice(0, 4);
  const bottlenecks = report.dependencies.sharedBottleneckGroups.slice(0, 4);

  return (
    <div className="space-y-4">
      <section aria-label="Infrastructure health" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <MetricCard
          label="Operational satellites"
          value={`${operationalSatellites}/${totalSatellites}`}
          hint={totalSatellites > 0 ? `${((operationalSatellites / totalSatellites) * 100).toFixed(0)}% available` : "No satellites"}
        />
        <MetricCard
          label="Operational stations"
          value={`${operationalStations}/${totalStations}`}
          hint="Includes connected and idle stations"
        />
        <MetricCard
          label="Ground-reachable"
          value={`${groundReachable}/${operationalSatellites}`}
          hint="Operational satellites with a path to a station"
        />
        <MetricCard label="Active links" value={String(activeLinks)} hint={`${topology.bridgeLinkIds.length} bridge link(s)`} />
        <MetricCard
          label="Connected components"
          value={String(topology.componentCount)}
          hint={topology.fragmentation === null ? "No nodes" : `${(topology.fragmentation * 100).toFixed(0)}% fragmentation`}
        />
        <MetricCard
          label="Vulnerabilities"
          value={String(vulnerabilities.length)}
          hint={`${report.vulnerabilities.countsBySeverity.critical} critical · ${report.vulnerabilities.countsBySeverity.high} high`}
        />
      </section>

      <p className="rounded-md border border-line/70 bg-void/30 px-3 py-2 text-[10px] leading-relaxed text-ink-faint">
        Snapshot analysis at T+{report.generatedAtSimSeconds.toFixed(1)}s. Connectivity at this instant depends on orbital geometry; criticality, vulnerabilities, and recommendations change as the simulation changes. These are model findings, not real-world engineering predictions.
      </p>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">Most critical components</h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Ranked by the documented composite score. Open a component to see every individual measure and removal consequence.
              </p>
            </div>
            <button type="button" onClick={() => onOpenTab("dependencies")} className="cf-btn h-7 shrink-0 text-[10px]">
              Dependency Explorer
              <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
          <ol className="mt-2.5 space-y-1.5">
            {topCritical.map((entry) => (
              <li key={entry.key} className="flex items-stretch gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectNode(entry.ref);
                    onOpenTab("dependencies");
                  }}
                  className="flex min-w-0 flex-1 items-start justify-between gap-3 rounded-md border border-line/70 px-2.5 py-2 text-left transition-colors hover:border-accent/40 hover:bg-white/[0.03]"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-medium text-ink">
                      #{entry.rank} {entry.name}
                      <span className="ml-1.5 text-[10px] font-normal text-ink-faint">
                        {entry.kind === "satellite" ? "satellite" : "ground station"}
                        {entry.operational ? "" : " · offline"}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-snug text-ink-muted">
                      {entry.explanation[0]}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-[13px] text-amber-200">{entry.criticalityScore.toFixed(2)}</span>
                    <span className="block text-[9px] text-ink-faint">score</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => inspectInSimulation({ kind: entry.ref.kind, id: entry.ref.id })}
                  aria-label={`Inspect ${entry.name} in Simulation`}
                  title="Inspect in Simulation"
                  className="cf-btn h-auto shrink-0 px-2 text-[10px]"
                >
                  <ExternalLink aria-hidden="true" className="h-3 w-3" />
                </button>
              </li>
            ))}
            {topCritical.length === 0 ? <li className="text-[11px] text-ink-faint">No infrastructure present.</li> : null}
          </ol>
          {topLinks.length > 0 ? (
            <div className="mt-3 border-t border-line/60 pt-2.5">
              <div className="cf-section-label">Critical communication links</div>
              <div className="mt-1.5 space-y-1">
                {topLinks.map((link) => (
                  <div key={link.linkId} className="flex items-start justify-between gap-2 text-[10px]">
                    <span className="min-w-0 text-ink-muted">
                      <span className="font-medium text-ink">{link.label}</span>
                      {link.isBridge ? " · bridge" : ""} · score {link.criticalityScore.toFixed(2)}
                    </span>
                    <span className="shrink-0 font-mono text-ink-faint">
                      {(link.utilization * 100).toFixed(0)}% · {link.unservedDemandMbps.toFixed(0)} Mbps unserved
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">Main vulnerabilities</h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Highest-severity findings from measured evidence. Each has a documented threshold and mitigation options.
              </p>
            </div>
            <button type="button" onClick={() => onOpenTab("vulnerabilities")} className="cf-btn h-7 shrink-0 text-[10px]">
              All findings
              <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
          <ul className="mt-2.5 space-y-1.5">
            {topVulnerabilities.map((vulnerability) => (
              <li key={vulnerability.id} className="rounded-md border border-line/70 px-2.5 py-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 text-[12px] font-medium leading-snug text-ink">
                    {vulnerability.name}
                  </span>
                  <span
                    className={
                      vulnerability.severity === "critical"
                        ? "shrink-0 rounded border border-red-400/40 bg-red-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-red-200"
                        : vulnerability.severity === "high"
                          ? "shrink-0 rounded border border-orange-400/40 bg-orange-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-orange-200"
                          : vulnerability.severity === "medium"
                            ? "shrink-0 rounded border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-200"
                            : "shrink-0 rounded border border-line bg-white/[0.03] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-ink-faint"
                    }
                  >
                    {vulnerability.severity}
                  </span>
                </div>
                <p className="mt-1 text-[10px] leading-snug text-ink-muted">{vulnerability.evidence[0]}</p>
                {(() => {
                  const affected = primaryAffectedSelection(vulnerability);
                  return affected === null ? null : (
                    <button
                      type="button"
                      onClick={() => inspectInSimulation(affected)}
                      className="mt-1.5 inline-flex cursor-pointer items-center gap-1 text-[10px] text-accent-strong hover:text-accent"
                    >
                      <ExternalLink aria-hidden="true" className="h-3 w-3" />
                      Inspect in Simulation
                    </button>
                  );
                })()}
              </li>
            ))}
            {topVulnerabilities.length === 0 ? (
              <li className="flex items-center gap-1.5 text-[11px] text-ink-faint">
                <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
                No vulnerability met its documented criteria at this instant.
              </li>
            ) : null}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <div className="flex items-center gap-1.5">
            <GitBranch aria-hidden="true" className="h-3.5 w-3.5 text-ink-faint" />
            <h2 className="text-[13px] font-semibold text-ink">Capacity bottlenecks</h2>
          </div>
          {bottlenecks.length === 0 ? (
            <p className="mt-2 text-[11px] text-ink-muted">
              No active link is at or above 75% modeled utilization, has unserved demand, or has zero capacity at this instant.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {bottlenecks.map((group) => (
                <li key={group.linkId} className="rounded-md border border-line/70 px-2.5 py-2">
                  <div className="flex items-start justify-between gap-2 text-[11px]">
                    <span className="font-medium text-ink">{group.label}</span>
                    <span className="shrink-0 font-mono text-[10px] text-fuchsia-200">
                      {(group.utilization * 100).toFixed(0)}% · {group.unservedDemandMbps.toFixed(1)} Mbps unserved
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-ink-faint">
                    Link {group.linkId} · shared by {group.affectedNodeKeys.length} node profile(s), including {group.affectedSatelliteIds.length} satellite(s)
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <div className="flex items-center gap-1.5">
            <Info aria-hidden="true" className="h-3.5 w-3.5 text-ink-faint" />
            <h2 className="text-[13px] font-semibold text-ink">Network connectivity &amp; topology</h2>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
            {topology.componentCount === 1
              ? "The active graph is a single connected component."
              : `The active graph has ${topology.componentCount} connected component(s); the largest holds ${topology.largestComponentSize} node(s)${topology.fragmentation === null ? "" : ` and ${(topology.fragmentation * 100).toFixed(0)}% of nodes sit outside it`}.`}{" "}
            {topology.articulationPointKeys.length} articulation point(s) and {topology.bridgeLinkIds.length} bridge link(s) were found. Network density {topology.networkDensity.toFixed(3)}; average active degree {topology.averageDegree.toFixed(2)}.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => onOpenTab("topology")} className="cf-btn h-7 text-[10px]">
              Open network topology
              <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </button>
            <button type="button" onClick={() => onOpenTab("stress")} className="cf-btn h-7 text-[10px]">
              <CircleAlert aria-hidden="true" className="h-3 w-3" />
              Stress test a failure
            </button>
          </div>
        </section>
      </div>

      {showRecommendations ? (
        <RecommendationList
          recommendations={report.recommendations.recommendations}
          testedCount={report.recommendations.testedCount}
          untestedCount={report.recommendations.untestedCount}
          limitations={report.recommendations.limitations}
        />
      ) : null}
    </div>
  );
}
