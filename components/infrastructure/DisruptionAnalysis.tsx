"use client";

import { useMemo } from "react";
import { Scale } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { formatMegabitsPerSecond, formatPercent } from "@/lib/format/geo";
import {
  buildDisruptionComparison,
  formatSignedNumber,
  type DisruptionComparisonRow,
} from "@/lib/simulation/failures/comparison";
import { analyzeNodeRemovalImpact } from "@/lib/simulation/failures/impact";
import { getGroundConnectivityHighlight } from "@/lib/simulation/network/connectivityHighlight";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint";

function formatMetricValue(row: DisruptionComparisonRow, value: number): string {
  return row.unit === "Mbps" ? formatMegabitsPerSecond(value) : String(value);
}

function formatChange(row: DisruptionComparisonRow): string {
  const absolute =
    row.unit === "Mbps"
      ? `${formatSignedNumber(row.absoluteChange, 1)} Mbps`
      : formatSignedNumber(row.absoluteChange);
  const percent = row.percentChange === null ? "—" : formatPercent(row.percentChange, 1);
  return `${absolute} · ${percent}`;
}

/**
 * Before-and-after disruption analysis. Baseline metrics are captured when the
 * scenario is initialized or reset and never change during a run. Also shows a
 * pure hypothetical single-node removal calculation for the selected node.
 */
export function DisruptionAnalysis() {
  const baseline = useSimulationStore((state) => state.simulationState.baselineMetrics);
  const current = useSimulationStore((state) => state.simulationState.metrics);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const activeDisruptions = useSimulationStore((state) => state.simulationState.activeDisruptions);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);

  const rows = useMemo(
    () => (baseline !== null && current !== null ? buildDisruptionComparison(baseline, current) : null),
    [baseline, current],
  );

  const connectivity = useMemo(
    () => getGroundConnectivityHighlight(satellites, groundStations, links),
    [satellites, groundStations, links],
  );
  const operationalSatellites = useMemo(
    () => satellites.filter((satellite) => satellite.status === "operational" || satellite.status === "degraded"),
    [satellites],
  );
  const operationalStations = useMemo(
    () => groundStations.filter((station) => station.status === "operational" || station.status === "degraded"),
    [groundStations],
  );
  const unreachableSatellites = useMemo(
    () => operationalSatellites.filter((satellite) => !connectivity.satelliteIds.has(satellite.id)),
    [operationalSatellites, connectivity],
  );
  const reachableStationCount = useMemo(
    () => operationalStations.filter((station) => connectivity.groundStationIds.has(station.id)).length,
    [operationalStations, connectivity],
  );
  const reachableSatelliteCount = operationalSatellites.length - unreachableSatellites.length;

  const beforeAfterDescription = useMemo(() => {
    if (rows === null) {
      return "Baseline vs current metrics and hypothetical node removal";
    }
    const hasChanges = rows.some((row) => row.absoluteChange !== 0);
    if (!hasChanges) {
      return "Baseline vs current metrics and hypothetical node removal";
    }
    const activeLinks = rows.find((row) => row.key === "activeLinks");
    const groundReachable = rows.find((row) => row.key === "groundReachableSatellites");
    const unservedDemand = rows.find((row) => row.key === "unservedDemandMbps");
    const parts: string[] = [];
    if (activeLinks !== undefined) {
      parts.push(`Active links ${activeLinks.baseline}→${activeLinks.current}`);
    }
    if (groundReachable !== undefined) {
      parts.push(`Ground-reachable ${groundReachable.baseline}→${groundReachable.current}`);
    }
    if (unservedDemand !== undefined && unservedDemand.absoluteChange !== 0) {
      parts.push(
        `Unserved ${formatMegabitsPerSecond(unservedDemand.baseline)}→${formatMegabitsPerSecond(unservedDemand.current)}`,
      );
    }
    return parts.join(" · ");
  }, [rows]);

  const selectedNodeRef = useMemo(
    () =>
      selectedEntity !== null &&
      (selectedEntity.kind === "satellite" || selectedEntity.kind === "ground-station")
        ? { kind: selectedEntity.kind, id: selectedEntity.id }
        : null,
    [selectedEntity],
  );

  const impact = useMemo(
    () =>
      selectedNodeRef === null
        ? null
        : analyzeNodeRemovalImpact(satellites, groundStations, links, selectedNodeRef),
    [satellites, groundStations, links, selectedNodeRef],
  );

  const nameByNodeKey = useMemo(() => {
    const names = new Map<string, string>();
    for (const satellite of satellites) {
      names.set(`satellite:${satellite.id}`, satellite.name);
    }
    for (const station of groundStations) {
      names.set(`ground-station:${station.id}`, station.name);
    }
    return names;
  }, [satellites, groundStations]);

  return (
    <section
      className="border-b border-line px-4 py-3"
      aria-label="Before-and-after analysis"
      data-explain-id="before-after-analysis"
    >
      <Collapsible
        title={
          <span className="inline-flex items-center gap-1.5">
            <Scale aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            Before / after
          </span>
        }
        description={beforeAfterDescription}
        headerRight={<ExplanationButton explanationId="baseline-performance" />}
      >
      <div>
      {rows === null ? (
        <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
          No baseline and current metrics are available for this state.
        </p>
      ) : (
        <>
          <div className="mt-2 overflow-hidden rounded-md border border-line/70">
            <div className="grid grid-cols-[1.4fr_0.65fr_0.65fr_1fr] gap-1 border-b border-line/70 bg-void/40 px-2 py-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
              <span>Metric</span>
              <span className="text-right">Base</span>
              <span className="text-right">Now</span>
              <span className="text-right">Δ · %</span>
            </div>
            <ul className="divide-y divide-line/50">
              {rows.map((row) => (
                <li
                  key={row.key}
                  className="grid grid-cols-[1.4fr_0.65fr_0.65fr_1fr] items-baseline gap-1 px-2 py-1 text-[10px]"
                >
                  <span className="min-w-0 truncate text-ink-muted" title={row.label}>
                    {row.label}
                  </span>
                  <span className="text-right font-mono text-[9px] tabular-nums text-ink-faint">
                    {formatMetricValue(row, row.baseline)}
                  </span>
                  <span className="text-right font-mono text-[9px] tabular-nums text-ink">
                    {formatMetricValue(row, row.current)}
                  </span>
                  <span
                    className={`text-right font-mono text-[9px] tabular-nums ${
                      row.absoluteChange === 0
                        ? "text-ink-faint"
                        : row.direction === "higher-better"
                          ? row.absoluteChange > 0
                            ? "text-signal"
                            : "text-danger"
                          : row.direction === "higher-worse"
                            ? row.absoluteChange > 0
                              ? "text-danger"
                              : "text-signal"
                            : "text-ink-muted"
                    }`}
                  >
                    {formatChange(row)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
            Baseline is captured at scenario load or reset. Percent change is shown as “—” when
            the baseline is zero. “Reset experiment” in Disruption controls restores both baseline
            and state. Active disruptions: {activeDisruptions.length}.
          </p>
        </>
      )}

      <div className="mt-3 rounded-md border border-line/70 bg-void/30 px-2.5 py-2">
        <h4 className={SECTION_LABEL_CLASS}>Connectivity response</h4>
        <p className="mt-1.5 text-[10px] leading-relaxed text-ink-muted">
          Links are recalculated automatically after each event. {reachableSatelliteCount} of{" "}
          {operationalSatellites.length} operational satellites keep a path to an operational ground
          station; {reachableStationCount} of {operationalStations.length} operational stations remain
          reachable.
        </p>
        {unreachableSatellites.length > 0 ? (
          <p
            className={`mt-1.5 text-[9px] leading-relaxed ${
              operationalSatellites.length > 0 && reachableSatelliteCount === 0 ? "text-danger" : "text-warn"
            }`}
          >
            {operationalSatellites.length > 0 && reachableSatelliteCount === 0
              ? `No alternate ground path remains — all ${operationalSatellites.length} operational satellites lost ground connectivity.`
              : `No alternate ground path for ${unreachableSatellites.length} satellite${
                  unreachableSatellites.length === 1 ? "" : "s"
                }: ${unreachableSatellites
                  .map((satellite) => satellite.name)
                  .join(", ")}.`}
          </p>
        ) : operationalSatellites.length > 0 ? (
          <p className="mt-1.5 text-[9px] leading-relaxed text-signal">
            All operational satellites keep a ground path through the recalculated network.
          </p>
        ) : null}
      </div>

      <div className="mt-3 border-t border-line/70 pt-2.5">
        <h4 className={SECTION_LABEL_CLASS}>Hypothetical node removal</h4>
        {impact === null || selectedNodeRef === null ? (
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
            Select a satellite or ground station to calculate how removing it would change
            connectivity. This calculation never changes the simulation.
          </p>
        ) : (
          <div className="mt-1.5 rounded-md border border-line/70 bg-void/30 px-2.5 py-2 text-[10px]">
            <div className="font-mono text-[10px] text-ink">
              {nameByNodeKey.get(`${selectedNodeRef.kind}:${selectedNodeRef.id}`) ?? selectedNodeRef.id}
            </div>
            <dl className="mt-1.5 space-y-1 text-ink-muted">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Ground-reachable satellites</dt>
                <dd className="font-mono tabular-nums">
                  {impact.baseline.groundReachableSatellites} → {impact.withoutNode.groundReachableSatellites}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Connected components</dt>
                <dd className="font-mono tabular-nums">
                  {impact.baseline.connectedComponents} → {impact.withoutNode.connectedComponents}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Isolated nodes</dt>
                <dd className="font-mono tabular-nums">
                  {impact.baseline.isolatedNodes} → {impact.withoutNode.isolatedNodes}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Satellites losing ground access</dt>
                <dd className="font-mono tabular-nums">
                  {impact.satellitesLosingGroundAccessIds.length}
                </dd>
              </div>
            </dl>
            {impact.satellitesLosingGroundAccessIds.length > 0 ? (
              <p className="mt-1.5 text-[9px] leading-relaxed text-warn">
                Losing ground access:{" "}
                {impact.satellitesLosingGroundAccessIds
                  .map((id) => nameByNodeKey.get(`satellite:${id}`) ?? id)
                  .join(", ")}
              </p>
            ) : null}
            {impact.newlyIsolatedNodeKeys.length > 0 ? (
              <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
                Newly isolated:{" "}
                {impact.newlyIsolatedNodeKeys.map((key) => nameByNodeKey.get(key) ?? key).join(", ")}
              </p>
            ) : null}
            {!impact.currentlyPresent ? (
              <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
                This node is not present in the current graph.
              </p>
            ) : null}
          </div>
        )}
      </div>
      </div>
      </Collapsible>
    </section>
  );
}
