"use client";

import { useMemo } from "react";
import { ExternalLink } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { useInspectInSimulation } from "@/hooks/useInspectInSimulation";
import { Collapsible } from "@/components/ui/Collapsible";
import type { EntitySelection } from "@/types/simulation";
import type { CoverageRegionId } from "@/types/analysis";
import type { InfrastructureIntelligenceReport } from "@/types/intelligence";
import type { NetworkNodeRef } from "@/types/network";

const REGION_LABELS: Readonly<Record<CoverageRegionId, string>> = {
  global: "Global",
  "north-america": "North America",
  "south-america": "South America",
  europe: "Europe",
  africa: "Africa",
  asia: "Asia",
  oceania: "Oceania",
  polar: "Polar regions",
};

function MeasureRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <dt className="text-[10px] text-ink-faint">{label}</dt>
      <dd className="text-right font-mono text-[10px] tabular-nums text-ink-muted">{value}</dd>
    </div>
  );
}

export function DependencyExplorerPanel({
  report,
  selectedEntity,
  onSelectEntity,
}: {
  report: InfrastructureIntelligenceReport;
  selectedEntity: EntitySelection | null;
  onSelectEntity: (selection: EntitySelection | null) => void;
}) {
  const inspectInSimulation = useInspectInSimulation();
  const nodes = report.criticality.nodes;
  const selectedNodeKey =
    selectedEntity !== null &&
    (selectedEntity.kind === "satellite" || selectedEntity.kind === "ground-station")
      ? `${selectedEntity.kind}:${selectedEntity.id}`
      : null;
  const activeKey =
    selectedNodeKey !== null && report.dependencies.nodeProfiles[selectedNodeKey] !== undefined
      ? selectedNodeKey
      : (nodes[0]?.key ?? Object.keys(report.dependencies.nodeProfiles)[0] ?? null);
  const profile = activeKey === null ? undefined : report.dependencies.nodeProfiles[activeKey];
  const criticalEntry = useMemo(
    () => report.criticality.nodes.find((entry) => entry.key === activeKey) ?? null,
    [report, activeKey],
  );
  const selectedEdges = useMemo(
    () =>
      activeKey === null
        ? []
        : report.dependencies.edges.filter(
            (edge) =>
              `${edge.from.kind}:${edge.from.id}` === activeKey ||
              `${edge.to.kind}:${edge.to.id}` === activeKey,
          ),
    [report, activeKey],
  );

  if (profile === undefined) {
    return (
      <p className="rounded-lg border border-line bg-panel/35 p-4 text-[11px] text-ink-muted">
        No infrastructure components are present in the current snapshot, so there are no dependencies to inspect.
      </p>
    );
  }

  const handleSelect = (value: string): void => {
    const separator = value.indexOf(":");
    const kind = value.slice(0, separator);
    const id = value.slice(separator + 1);
    if (kind === "satellite" || kind === "ground-station") {
      onSelectEntity({ kind, id });
    }
  };

  const selectRef = (ref: NetworkNodeRef): void => {
    onSelectEntity({ kind: ref.kind, id: ref.id });
  };

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-line bg-panel/35 p-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="min-w-0 flex-1">
            <span className="cf-section-label">Select an infrastructure component</span>
            <select
              aria-label="Select infrastructure component for dependency analysis"
              value={profile.key}
              onChange={(event) => handleSelect(event.target.value)}
              className="mt-1 h-8 w-full max-w-md cursor-pointer rounded-md border border-line bg-void/60 px-2 text-[12px] text-ink"
            >
              {nodes.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.name} · {entry.kind === "satellite" ? "satellite" : "ground station"} · #{entry.rank} criticality {entry.criticalityScore.toFixed(2)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-1.5 text-[10px] text-ink-faint">
            <ExplanationButton explanationId="infrastructure-dependencies" mode="chip" />
            <ExplanationButton explanationId="network-centrality" mode="chip" />
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold text-ink">{profile.name}</h2>
              <span className="rounded border border-line bg-white/[0.03] px-1.5 py-0.5 text-[9px] uppercase text-ink-faint">
                {profile.kind === "satellite" ? "satellite" : "ground station"}
              </span>
              {!profile.operational ? (
                <span className="rounded border border-red-400/35 bg-red-400/10 px-1.5 py-0.5 text-[9px] text-red-200">
                  offline
                </span>
              ) : null}
              {profile.singlePointOfFailure ? (
                <span className="rounded border border-amber-400/35 bg-amber-400/10 px-1.5 py-0.5 text-[9px] text-amber-200">
                  single point of failure
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => inspectInSimulation({ kind: profile.ref.kind, id: profile.ref.id })}
                className="cf-btn cf-btn-primary h-7 text-[10px]"
                title="Open Simulation with this component selected"
              >
                <ExternalLink aria-hidden="true" className="h-3 w-3" />
                Inspect in Simulation
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
              {profile.operationalDependencies.length > 0
                ? profile.kind === "satellite"
                  ? `This satellite has ${profile.operationalDependencies.length} modeled operational ground route(s) and ${profile.alternativeRouteCount} alternative route(s).`
                  : `${profile.operationalDependencies.length} operational satellite(s) can reach this station through the active graph; ${profile.dependentNodeKeys.length} depend on it with no other ground route.`
                : profile.kind === "satellite"
                  ? "This satellite has no modeled operational ground route in the current active graph."
                  : "No operational satellite currently reaches this station through the active graph."}
              {profile.geographicRegionsServed.length > 0
                ? ` It serves sampled points in ${profile.geographicRegionsServed.map((region) => REGION_LABELS[region]).join(", ")}.`
                : " It serves no sampled geographic points at this instant."}
            </p>
          </div>
          <dl className="rounded-md border border-line/70 bg-void/30 px-3 py-2">
            <MeasureRow label="Direct active links" value={String(profile.directLinkIds.length)} />
            <MeasureRow label="Direct neighbor nodes" value={String(profile.directNeighborKeys.length)} />
            <MeasureRow label="Dependent nodes (lose ground access if removed)" value={String(profile.dependentNodeKeys.length)} />
            <MeasureRow label="Shared bottleneck links" value={String(profile.sharedBottleneckLinkIds.length)} />
            <MeasureRow label="Geographic sample points served" value={String(profile.geographicServicePointCount)} />
            <MeasureRow label="Articulation point" value={profile.articulationPoint ? "yes" : "no"} />
          </dl>
        </div>
      </section>

      {criticalEntry !== null ? (
        <section className="rounded-lg border border-amber-400/25 bg-amber-400/[0.03] p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-amber-100">
                Why it was identified as critical
              </h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Rank #{criticalEntry.rank} of {report.criticality.nodes.length} · composite score{" "}
                <span className="font-mono text-amber-200">{criticalEntry.criticalityScore.toFixed(2)}</span>. Individual measures are shown before the composite.
              </p>
            </div>
            <ExplanationButton explanationId="network-centrality" mode="chip" />
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <dl className="rounded-md border border-line/70 bg-void/30 px-3 py-2">
              <MeasureRow label="Degree centrality (active neighbors)" value={String(criticalEntry.measures.degree)} />
              <MeasureRow label="Normalized degree" value={criticalEntry.measures.normalizedDegree.toFixed(3)} />
              <MeasureRow label="Betweenness (Brandes, undirected pairs)" value={criticalEntry.measures.betweenness.toFixed(3)} />
              <MeasureRow label="Normalized betweenness" value={criticalEntry.measures.normalizedBetweenness.toFixed(3)} />
              <MeasureRow label="Articulation point" value={criticalEntry.measures.articulationPoint ? "yes" : "no"} />
              <MeasureRow label="Dependent operational nodes" value={String(criticalEntry.measures.dependentNodeCount)} />
              <MeasureRow label="Reachable / alternative ground routes" value={`${criticalEntry.measures.reachableGroundStations} / ${criticalEntry.measures.alternativeRouteCount}`} />
              <MeasureRow label="Geographic service sample points" value={String(criticalEntry.measures.geographicServicePointCount)} />
              <MeasureRow label="Node communication capacity" value={`${criticalEntry.measures.capacityMbps.toFixed(0)} Mbps`} />
              <MeasureRow
                label="Incident offered demand / capacity"
                value={criticalEntry.measures.utilization === null ? "n/a" : `${(criticalEntry.measures.utilization * 100).toFixed(0)}%`}
              />
              {criticalEntry.measures.removalImpact !== null ? (
                <>
                  <MeasureRow
                    label="Removal: ground access loss"
                    value={`${(criticalEntry.measures.removalImpact.groundReachableLossFraction * 100).toFixed(0)}% (${criticalEntry.measures.removalImpact.groundReachableSatellitesBefore} → ${criticalEntry.measures.removalImpact.groundReachableSatellitesAfter})`}
                  />
                  <MeasureRow
                    label="Removal: largest component loss"
                    value={`${(criticalEntry.measures.removalImpact.largestComponentLossFraction * 100).toFixed(0)}% (${criticalEntry.measures.removalImpact.largestComponentBefore} → ${criticalEntry.measures.removalImpact.largestComponentAfter})`}
                  />
                  <MeasureRow
                    label="Removal: allocated demand loss"
                    value={`${(criticalEntry.measures.removalImpact.allocatedDemandLossFraction * 100).toFixed(0)}% (${criticalEntry.measures.removalImpact.allocatedDemandBeforeMbps.toFixed(0)} → ${criticalEntry.measures.removalImpact.allocatedDemandAfterMbps.toFixed(0)} Mbps)`}
                  />
                  <MeasureRow
                    label="Removal: unserved demand increase"
                    value={`${criticalEntry.measures.removalImpact.unservedDemandIncreaseMbps.toFixed(1)} Mbps`}
                  />
                </>
              ) : null}
            </dl>
            <div>
              <div className="cf-section-label">Composite components, each from 0 to 1</div>
              <dl className="mt-1 rounded-md border border-line/70 bg-void/30 px-3 py-2">
                <MeasureRow label="Removal consequence (weight 0.35)" value={`${criticalEntry.components.removalConsequence.toFixed(3)}`} />
                <MeasureRow label="Normalized betweenness (weight 0.15)" value={`${criticalEntry.components.betweenness.toFixed(3)}`} />
                <MeasureRow label="Normalized dependents (weight 0.15)" value={`${criticalEntry.components.dependents.toFixed(3)}`} />
                <MeasureRow label="Normalized degree (weight 0.10)" value={`${criticalEntry.components.degree.toFixed(3)}`} />
                <MeasureRow label="Service importance (weight 0.10)" value={`${criticalEntry.components.serviceImportance.toFixed(3)}`} />
                <MeasureRow label="Lack of alternatives (weight 0.15)" value={`${criticalEntry.components.lackOfAlternatives.toFixed(3)}`} />
              </dl>
              <ul className="mt-2 list-inside list-disc space-y-0.5 text-[10px] leading-relaxed text-ink-muted">
                {criticalEntry.explanation.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">{report.criticality.formula}</p>
          <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">{report.criticality.normalization}</p>
        </section>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <h2 className="text-[13px] font-semibold text-ink">Operational dependencies</h2>
          {profile.operationalDependencies.length === 0 ? (
            <p className="mt-2 text-[11px] text-ink-muted">
              No operational ground-access dependency was found through active links. Direct communication links (if any) are listed separately below and are not treated as operational ground dependencies by themselves.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {profile.operationalDependencies.map((dependency) => {
                const targetKey = `${dependency.target.kind}:${dependency.target.id}`;
                return (
                  <li key={targetKey} className="rounded-md border border-line/70 px-2.5 py-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => selectRef(dependency.target)}
                        className="cursor-pointer text-left text-[12px] font-medium text-ink underline decoration-line underline-offset-2 hover:text-accent-strong"
                      >
                        {dependency.targetName}
                        <span className="ml-1.5 text-[10px] font-normal text-ink-faint">
                          {dependency.target.kind === "satellite" ? "satellite" : "ground station"}
                        </span>
                      </button>
                      <span
                        className={
                          dependency.isOnlyRoute
                            ? "rounded border border-violet-400/40 bg-violet-400/10 px-1.5 py-0.5 text-[9px] text-violet-200"
                            : "rounded border border-sky-400/30 bg-sky-400/10 px-1.5 py-0.5 text-[9px] text-sky-200"
                        }
                      >
                        {dependency.isOnlyRoute ? "sole route" : `${dependency.alternativeRouteCount} alternative route(s)`}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] leading-snug text-ink-muted">
                      Route links: {dependency.routeLinkIds.length > 0 ? dependency.routeLinkIds.join(" → ") : "none (direct node)"}; latency {dependency.totalLatencyMs === null ? "n/a" : `${dependency.totalLatencyMs.toFixed(1)} ms`}.
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <h2 className="text-[13px] font-semibold text-ink">Affected infrastructure &amp; shared bottlenecks</h2>
          <div className="mt-2 space-y-2 text-[11px]">
            <div>
              <div className="cf-section-label">Dependent nodes (would lose ground access if this component is removed)</div>
              {profile.dependentNodeKeys.length === 0 ? (
                <p className="mt-1 text-[10px] text-ink-muted">None in the current active graph.</p>
              ) : (
                <div className="mt-1 flex flex-wrap gap-1">
                  {profile.dependentNodeKeys.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        const separator = key.indexOf(":");
                        onSelectEntity({
                          kind: key.slice(0, separator) === "satellite" ? "satellite" : "ground-station",
                          id: key.slice(separator + 1),
                        });
                      }}
                      className="cursor-pointer rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-muted hover:border-accent/40 hover:text-ink"
                    >
                      {key}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <div className="cf-section-label">Shared bottleneck links</div>
              {profile.sharedBottleneckLinkIds.length === 0 ? (
                <p className="mt-1 text-[10px] text-ink-muted">No near-capacity or overloaded link on this component&apos;s direct links or operational routes.</p>
              ) : (
                <ul className="mt-1 space-y-0.5 font-mono text-[10px] text-ink-muted">
                  {profile.sharedBottleneckLinkIds.map((linkId) => (
                    <li key={linkId}>{linkId}</li>
                  ))}
                </ul>
              )}
              {profile.sharedBottleneckNodeKeys.length > 0 ? (
                <p className="mt-1 text-[10px] leading-snug text-ink-faint">
                  Shares those bottlenecks with: {profile.sharedBottleneckNodeKeys.join(", ")}.
                </p>
              ) : null}
            </div>
            <div>
              <div className="cf-section-label">Alternative route / direct communication summary</div>
              <p className="mt-1 text-[10px] leading-snug text-ink-muted">
                {profile.kind === "satellite"
                  ? `${profile.alternativeRouteCount} alternative operational ground route(s) from ${profile.operationalDependencies.length} reachable station(s).`
                  : `${profile.operationalDependencies.filter((dependency) => !dependency.isOnlyRoute).length} satellite route(s) to this station have an alternative; ${profile.operationalDependencies.filter((dependency) => dependency.isOnlyRoute).length} are sole routes.`}
              </p>
            </div>
          </div>
        </section>
      </div>

      <Collapsible
        title={`Typed dependency edges touching this component (${selectedEdges.length})`}
        description="Direct communication, operational ground access, alternative routes, and shared-bottleneck resource dependencies are separate types."
      >
        <ul className="space-y-1">
          {selectedEdges.map((edge) => (
            <li key={edge.id} className="rounded border border-line/70 px-2.5 py-2 text-[10px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-line bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] text-ink-faint">
                  {edge.kind}
                </span>
                <span className="text-ink-muted">{edge.label}</span>
              </div>
              <p className="mt-1 leading-snug text-ink-faint">{edge.description}</p>
              {edge.routeLinkIds.length > 0 ? (
                <p className="mt-0.5 font-mono text-[9px] text-ink-faint">route: {edge.routeLinkIds.join(" → ")}</p>
              ) : null}
              {edge.sharedBottleneckLinkIds.length > 0 ? (
                <p className="mt-0.5 font-mono text-[9px] text-fuchsia-200/80">shared bottleneck: {edge.sharedBottleneckLinkIds.join(", ")}</p>
              ) : null}
            </li>
          ))}
          {selectedEdges.length === 0 ? (
            <li className="text-[10px] text-ink-faint">No typed dependency edges touch this component.</li>
          ) : null}
        </ul>
      </Collapsible>

      <div className="grid gap-4 xl:grid-cols-2">
        <Collapsible
          title={`Geographic service dependencies (${report.dependencies.geographicDependencies.length} regions)`}
          description={`Sampled at ${report.dependencies.sampleStepDeg}° grid step. Shows which regions rely on which satellites and stations.`}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-[10px]">
              <thead className="text-ink-faint">
                <tr>
                  <th className="py-1 pr-3 font-medium">Region</th>
                  <th className="py-1 pr-3 font-medium">Ground access</th>
                  <th className="py-1 pr-3 font-medium">Covering satellites</th>
                  <th className="py-1 font-medium">Serving stations</th>
                </tr>
              </thead>
              <tbody className="text-ink-muted">
                {report.dependencies.geographicDependencies.map((region) => (
                  <tr key={region.region} className="border-t border-line/50">
                    <td className="py-1 pr-3">{REGION_LABELS[region.region]}</td>
                    <td className="py-1 pr-3 font-mono">
                      {region.groundAccessPoints}/{region.sampledPoints}
                      {region.groundAccessFraction === null ? "" : ` (${(region.groundAccessFraction * 100).toFixed(0)}%)`}
                    </td>
                    <td className="py-1 pr-3 font-mono">{region.coveringSatelliteIds.length > 0 ? region.coveringSatelliteIds.join(", ") : "—"}</td>
                    <td className="py-1 font-mono">{region.servingStationIds.length > 0 ? region.servingStationIds.join(", ") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Collapsible>

        <Collapsible
          title={`Shared capacity bottleneck groups (${report.dependencies.sharedBottleneckGroups.length})`}
          description="Which infrastructure components share the same modeled bottleneck link."
        >
          {report.dependencies.sharedBottleneckGroups.length === 0 ? (
            <p className="text-[10px] text-ink-muted">No shared capacity bottleneck groups at this instant.</p>
          ) : (
            <ul className="space-y-1.5">
              {report.dependencies.sharedBottleneckGroups.map((group) => (
                <li key={group.linkId} className="rounded border border-line/70 px-2.5 py-2 text-[10px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-ink">{group.label}</span>
                    <span className="font-mono text-fuchsia-200">
                      {(group.utilization * 100).toFixed(0)}% · {group.unservedDemandMbps.toFixed(1)} Mbps unserved
                    </span>
                  </div>
                  <p className="mt-1 leading-snug text-ink-muted">
                    Shared by {group.affectedNodeKeys.length} node(s): {group.affectedNodeKeys.join(", ") || "none"}.
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Collapsible>
      </div>
      <p className="text-[10px] leading-relaxed text-ink-faint">{report.dependencies.limitations}</p>
    </div>
  );
}
