"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { buildOperationsAnalytics } from "@/lib/operations/analytics/OperationalMetrics";
import { buildMissionPerformanceSeries, buildMissionPerformanceSummaries } from "@/lib/operations/analytics/MissionPerformance";
import { formatTimelineValue } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationsAnalyticsSeries } from "@/types/operations";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { EmptyNote, InlineNotice, SectionCard, StatusBadge, formatPercent, simClock } from "./ui";

const SERIES_COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#f87171", "#a78bfa", "#f472b6"];

function seriesColor(id: string, index: number): string {
  if (id === "demand-served") return "#34d399";
  if (id === "demand-unserved") return "#f87171";
  if (id === "link-capacity") return "#38bdf8";
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? "#38bdf8";
}

function chartData(seriesList: readonly OperationsAnalyticsSeries[]) {
  const rows = new Map<number, Record<string, number | string | null>>();
  for (const series of seriesList) {
    for (const point of series.points) {
      const key = point.atSimSeconds;
      const existing = rows.get(key) ?? { atSimSeconds: key };
      existing[series.id] = point.value;
      rows.set(key, existing);
    }
  }
  return [...rows.values()].sort((a, b) => Number(a.atSimSeconds) - Number(b.atSimSeconds));
}

function valueLabel(unit: string): (value: number) => string {
  if (unit === "fraction") return (value) => formatPercent(value, 0);
  if (unit === "Mbps") return (value) => `${value.toFixed(0)}`;
  if (unit === "Wh") return (value) => `${(value / 1_000).toFixed(2)}k`;
  return (value) => `${value.toFixed(0)}`;
}

function SeriesChart({
  seriesList,
  unit,
  height = 190,
}: {
  seriesList: readonly OperationsAnalyticsSeries[];
  unit: string;
  height?: number;
}) {
  const data = chartData(seriesList);
  const formatter = valueLabel(unit);
  if (seriesList.length === 0 || data.length === 0) {
    return <EmptyNote>No telemetry samples yet for this chart.</EmptyNote>;
  }
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 6, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid stroke="rgba(148,163,184,0.12)" vertical={false} />
          <XAxis
            dataKey="atSimSeconds"
            tickFormatter={(value) => formatTimelineValue(Number(value))}
            tick={{ fill: "var(--color-ink-faint)", fontSize: 9 }}
            stroke="rgba(148,163,184,0.25)"
            minTickGap={24}
          />
          <YAxis
            tickFormatter={(value) => formatter(Number(value))}
            tick={{ fill: "var(--color-ink-faint)", fontSize: 9 }}
            stroke="rgba(148,163,184,0.25)"
            width={46}
          />
          <Tooltip
            contentStyle={{
              background: "var(--color-panel)",
              border: "1px solid var(--color-line)",
              fontSize: 10,
              borderRadius: 6,
            }}
            labelFormatter={(value) => `Simulated ${simClock(Number(value))}`}
            formatter={(value) => [
              value === null || value === undefined ? "—" : formatter(Number(value)),
            ]}
          />
          {seriesList.map((series, index) => (
            <Line
              key={series.id}
              type="monotone"
              dataKey={series.id}
              name={series.label}
              stroke={seriesColor(series.id, index)}
              strokeWidth={1.75}
              dot={data.length <= 12 ? { r: 2, strokeWidth: 0, fill: seriesColor(series.id, index) } : false}
              isAnimationActive={false}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AnalyticsPanel() {
  const state = useSimulationStore((s) => s.simulationState);
  const [selectedSeriesId, setSelectedSeriesId] = useState("network-availability");
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);

  const operations = state.operations ?? null;
  const bundle = useMemo(() => buildOperationsAnalytics(state), [state]);
  const missionSummaries = useMemo(() => buildMissionPerformanceSummaries(state), [state]);

  const seriesById = useMemo(
    () => new Map(bundle.series.map((series) => [series.id, series])),
    [bundle.series],
  );
  const selectedSeries = seriesById.get(selectedSeriesId) ?? bundle.series[0] ?? null;
  const selectedMission =
    operations?.missions.find((mission) => mission.id === selectedMissionId) ?? operations?.missions[0] ?? null;
  const missionSeries = useMemo(
    () => (selectedMission === null ? [] : buildMissionPerformanceSeries(state, selectedMission)),
    [state, selectedMission],
  );

  const seriesValues = selectedSeries?.points.map((point) => point.value).filter((value): value is number => value !== null) ?? [];
  const first = seriesValues[0];
  const last = seriesValues[seriesValues.length - 1];
  const min = seriesValues.length > 0 ? Math.min(...seriesValues) : null;
  const max = seriesValues.length > 0 ? Math.max(...seriesValues) : null;

  if (operations === null) {
    return (
      <SectionCard title="Operational analytics" subtitle="Analytics need an active operations run and recorded telemetry.">
        <EmptyNote>Start an operations run in Schedule to begin recording telemetry samples.</EmptyNote>
      </SectionCard>
    );
  }


  const metricGroups: { title: string; ids: string[]; unit: string; note: string }[] = [
    {
      title: "Network availability over simulated time",
      ids: ["network-availability"],
      unit: "fraction",
      note: "Fraction of operational satellites with an active path to an operational ground station.",
    },
    {
      title: "Communication demand versus capacity",
      ids: ["demand-served", "link-capacity", "demand-unserved"],
      unit: "Mbps",
      note: "Allocated demand, active link capacity, and unserved demand over time (Mbps).",
    },
    {
      title: "Power reserves over time",
      ids: ["total-power-wh"],
      unit: "Wh",
      note: "Total satellite battery energy under the simplified battery model (kWh axis ticks).",
    },
    {
      title: "Infrastructure utilization",
      ids: ["link-utilization"],
      unit: "fraction",
      note: "Mean allocated demand over capacity across active links.",
    },
    {
      title: "Unserved demand and maintenance impact",
      ids: ["demand-unserved", "active-maintenance"],
      unit: "Mbps",
      note: "Unserved demand (Mbps) and active maintenance window count share the time axis; read each unit from its tooltip.",
    },
    {
      title: "Priority services",
      ids: ["emergency-served", "critical-served", "general-served", "emergency-unserved"],
      unit: "Mbps",
      note: "Served demand by priority class, plus emergency unserved demand (Mbps).",
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        title="Operational analytics"
        subtitle="All series come from recorded telemetry samples and the live simulated state. No synthetic chart values."
        right={<span className="cf-badge">{bundle.sampleCount} samples · every {operations.telemetryIntervalSeconds} s</span>}
      >
        <p className="text-[10px] leading-relaxed text-ink-muted">
          Telemetry is recorded every {operations.telemetryIntervalSeconds} simulated seconds plus the live state.
          {bundle.sampleCount < 2
            ? " Advance simulated time to collect more samples; with fewer than two samples charts show the live snapshot only."
            : " Changes between samples are not shown."}
        </p>
      </SectionCard>

      <div className="grid gap-3">
        {metricGroups.map((group) => {
          const groupSeries = group.ids
            .map((id) => seriesById.get(id))
            .filter((series): series is OperationsAnalyticsSeries => series !== undefined);
          return (
            <SectionCard key={group.title} title={group.title} subtitle={group.note}>
              <SeriesChart seriesList={groupSeries} unit={group.unit} />
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-ink-faint">
                {groupSeries.map((series, index) => (
                  <span key={series.id} className="inline-flex items-center gap-1">
                    <span
                      aria-hidden="true"
                      className="inline-block h-1.5 w-3 rounded-full"
                      style={{ backgroundColor: seriesColor(series.id, index) }}
                    />
                    {series.label} ({series.unit})
                  </span>
                ))}
              </div>
            </SectionCard>
          );
        })}
      </div>

      <SectionCard
        title="Mission performance"
        subtitle="Served demand compared with required mission capacity, from recorded telemetry in each mission window."
      >
        {operations.missions.length === 0 ? (
          <EmptyNote>No missions configured. Create one in Missions to chart mission performance.</EmptyNote>
        ) : (
          <>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {operations.missions.map((mission) => (
                <button
                  key={mission.id}
                  type="button"
                  onClick={() => setSelectedMissionId(mission.id)}
                  className={cn(
                    "cf-btn h-7 text-[10px]",
                    selectedMission?.id === mission.id && "border-accent/50 bg-accent/[0.08] text-accent-strong",
                  )}
                >
                  {mission.name}
                </button>
              ))}
            </div>
            {selectedMission !== null ? (
              <>
                <SeriesChart seriesList={missionSeries} unit="Mbps" height={200} />
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-ink-faint">
                  {missionSeries.map((series, index) => (
                    <span key={series.id} className="inline-flex items-center gap-1">
                      <span
                        aria-hidden="true"
                        className="inline-block h-1.5 w-3 rounded-full"
                        style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
                      />
                      {series.label}
                    </span>
                  ))}
                </div>
                <ul className="mt-2 flex flex-col gap-1 text-[10px]">
                  {missionSummaries
                    .filter((summary) => summary.mission.id === selectedMission.id)
                    .map((summary) => (
                      <li key={summary.mission.id} className="flex flex-wrap items-center gap-2 rounded border border-line/70 px-2 py-1.5">
                        <StatusBadge status={summary.evaluation.status} />
                        <span className="text-ink">{summary.evaluation.summary}</span>
                        <span className="ml-auto text-[9px] text-ink-faint">
                          {summary.points.length} point(s) · uptime{" "}
                          {summary.evaluation.metrics.missionUptimeFraction === null
                            ? "unavailable"
                            : formatPercent(summary.evaluation.metrics.missionUptimeFraction)}
                        </span>
                      </li>
                    ))}
                </ul>
              </>
            ) : null}
          </>
        )}
      </SectionCard>

      <SectionCard
        title="Metric inspector"
        subtitle="Select a metric to understand what it measures, why it matters, what changed, and which infrastructure contributed."
        right={
          <div className="flex items-center gap-1">
            <ExplanationButton explanationId="resource-allocation" mode="chip" />
            <ExplanationButton explanationId="operations-control" mode="chip" />
          </div>
        }
      >
        <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
          Metric
          <select
            value={selectedSeries?.id ?? ""}
            onChange={(event) => setSelectedSeriesId(event.target.value)}
            className="cf-input h-8 w-full text-[11px]"
          >
            {bundle.series.map((series) => (
              <option key={series.id} value={series.id}>
                {series.label} ({series.unit})
              </option>
            ))}
          </select>
        </label>
        {selectedSeries !== null ? (
          <div className="mt-2.5 flex flex-col gap-2 text-[10px]">
            <div className="rounded border border-line/70 bg-void/25 p-2">
              <div className="font-medium text-ink">{selectedSeries.label}</div>
              <p className="mt-1 leading-relaxed text-ink-muted">
                <span className="font-semibold text-ink">What it measures: </span>
                {selectedSeries.description}
              </p>
              <p className="mt-1 leading-relaxed text-ink-muted">
                <span className="font-semibold text-ink">Why it matters: </span>
                {selectedSeries.whyItMatters}
              </p>
              <p className="mt-1 font-mono text-[9px] text-ink-faint">
                latest {last === undefined ? "—" : selectedSeries.unit === "fraction" ? formatPercent(last) : `${last.toFixed(2)} ${selectedSeries.unit}`} ·
                first {first === undefined ? "—" : selectedSeries.unit === "fraction" ? formatPercent(first) : `${first.toFixed(2)} ${selectedSeries.unit}`} ·
                min {min === null ? "—" : min.toFixed(2)} · max {max === null ? "—" : max.toFixed(2)} ·
                {selectedSeries.points.length} plotted point(s)
              </p>
            </div>
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">What caused changes (operational events on the timeline)</div>
              {bundle.events.length === 0 ? (
                <p className="mt-1 text-ink-faint">No operational events have executed or been scheduled yet.</p>
              ) : (
                <ul className="mt-1 flex max-h-40 flex-col gap-1 overflow-y-auto pr-1">
                  {bundle.events.map((marker) => (
                    <li key={marker.id} className="flex flex-wrap items-center gap-1.5 rounded border border-line/70 px-2 py-1">
                      <span className="font-mono text-[9px] tabular-nums text-accent-strong">{simClock(marker.atSimSeconds)}</span>
                      <StatusBadge status={marker.status} />
                      <span className="text-ink">{marker.label}</span>
                      <span className="text-[9px] text-ink-faint">{marker.eventType}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Infrastructure contributors at current time</div>
              <ul className="mt-1 list-disc pl-4 leading-relaxed text-ink-muted">
                {bundle.contributors.map((contributor) => (
                  <li key={`${contributor.label}-${contributor.detail}`}>
                    <span className="font-medium text-ink">{contributor.label}:</span> {contributor.detail}
                  </li>
                ))}
              </ul>
            </div>
            <InlineNotice tone="info">
              Causes are shown as the operational events recorded on the timeline plus current infrastructure
              contributors. Correlation is not proof: a change between samples can combine orbital visibility,
              demand, capacity, and event effects. Isolated testing in Decision Support shows measured effects without
              advancing time.
            </InlineNotice>
          </div>
        ) : null}
      </SectionCard>

      <SectionCard title="Recovery after disruptions" subtitle="Measured from recorded telemetry samples before and after disruptive operations events.">
        {bundle.recoveries.length === 0 ? (
          <EmptyNote>No disruptive operations events have executed yet.</EmptyNote>
        ) : (
          <ul className="flex flex-col gap-1.5 text-[10px]">
            {bundle.recoveries.map((record) => (
              <li key={record.eventId} className="flex flex-wrap items-center gap-2 rounded border border-line/70 px-2 py-1.5">
                <span className="font-mono text-[9px] text-ink-faint">{simClock(record.disruptionAtSimSeconds)}</span>
                <span className="font-medium text-ink">{record.description}</span>
                <span className="text-ink-muted">{record.targetKind}:{record.targetId}</span>
                <span className="ml-auto">
                  {record.recovered ? (
                    <span className="text-signal">
                      recovered in {record.recoverySeconds === null ? "—" : formatTimelineValue(record.recoverySeconds)}
                    </span>
                  ) : (
                    <span className="text-warn">not recovered in recorded samples</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-2">
          <summary className="cursor-pointer text-[10px] text-ink-muted hover:text-ink">Analytics limitations & assumptions</summary>
          <ul className="mt-1 list-disc pl-4 text-[9px] leading-relaxed text-ink-faint">
            {bundle.limitations.map((line) => (
              <li key={line}>{line}</li>
            ))}
            <li>Recovery compares operational asset counts and unserved demand with the last sample before the event; it is not a causal proof.</li>
          </ul>
        </details>
      </SectionCard>
    </div>
  );
}
