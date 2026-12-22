"use client";

import { useMemo, useState } from "react";
import { Cable, Power, PowerOff, X } from "lucide-react";
import { LINK_TYPE_LABELS } from "@/components/space/networkVisuals";
import {
  formatAngleDeg,
  formatKilometers,
  formatMegabitsPerSecond,
  formatPercent,
} from "@/lib/format/geo";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { useSimulationStore } from "@/store/simulationStore";

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line/70 bg-panel/40 px-2 py-1.5">
      <div className="text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">{label}</div>
      <div className="mt-1 font-mono text-[11px] leading-none tabular-nums text-ink">{value}</div>
    </div>
  );
}

function DataRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] leading-relaxed tabular-nums text-ink-muted">
        {value}
      </dd>
    </div>
  );
}

/**
 * Inspector for a selected communication link. Links are selected from the 3D
 * scene or from the network inspector list. Active links can be interrupted;
 * failed links stay unavailable until restored.
 */
export function LinkInspector({ linkId, onClear }: { linkId: string; onClear: () => void }) {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const failedLinkIds = useSimulationStore((state) => state.simulationState.failedLinkIds);
  const activeDisruptions = useSimulationStore((state) => state.simulationState.activeDisruptions);
  const failCommunicationLink = useSimulationStore((state) => state.failCommunicationLink);
  const restoreCommunicationLink = useSimulationStore((state) => state.restoreCommunicationLink);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const link = links.find((entry) => entry.id === linkId);
  const failed = failedLinkIds.includes(linkId);
  const active = link?.status === "active";
  const failureRecord = activeDisruptions.find(
    (entry) => entry.kind === "communication-failure" && entry.targetId === linkId,
  );

  const labelByKey = useMemo(() => {
    const labels = new Map<string, string>();
    for (const satellite of satellites) {
      labels.set(`satellite:${satellite.id}`, satellite.name);
    }
    for (const station of groundStations) {
      labels.set(`ground-station:${station.id}`, station.name);
    }
    return labels;
  }, [satellites, groundStations]);

  const endpointLabel = (ref: { kind: string; id: string }): string =>
    labelByKey.get(`${ref.kind}:${ref.id}`) ?? ref.id;

  const statusLabel = active
    ? "Active"
    : failed
      ? "Failed — disabled by disruption"
      : "Geometrically unavailable";
  const statusClass = active
    ? "border-signal/30 bg-signal/10 text-signal"
    : failed
      ? "border-danger/30 bg-danger/10 text-danger"
      : "border-line bg-void/40 text-ink-faint";

  return (
    <div
      className="mt-3 overflow-hidden rounded-md border border-line bg-void/40"
      data-explain-id="link-inspector"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[12px] font-semibold text-ink">
              {link?.type === "inter-satellite" ? "Inter-satellite link" : "Satellite-ground link"}
            </span>
            <span
              className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] ${statusClass}`}
            >
              {active ? "Active" : failed ? "Failed" : "Unavailable"}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 truncate font-mono text-[9px] text-ink-faint">
            <Cable aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={1.75} />
            {linkId}
          </div>
        </div>
        <button
          type="button"
          aria-label="Clear selection"
          title="Clear selection"
          onClick={onClear}
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/[0.05] hover:text-ink"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-3 px-3 py-3">
        <p className="text-[10px] leading-relaxed text-ink-muted">{statusLabel}.</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <ExplanationButton explanationId="communication-links" mode="chip" />
          <ExplanationButton explanationId="line-of-sight" mode="chip" />
        </div>

        {link !== undefined ? (
          <>
            <dl className="space-y-1.5 text-[11px]">
              <DataRow
                term="Endpoints"
                value={`${endpointLabel(link.source)} ↔ ${endpointLabel(link.destination)}`}
              />
              <DataRow term="Type" value={LINK_TYPE_LABELS[link.type]} />
              {failureRecord?.description !== undefined ? (
                <DataRow term="Failure" value={failureRecord.description} />
              ) : null}
            </dl>

            <div className="grid grid-cols-2 gap-2">
              <MetricTile label="Capacity" value={formatMegabitsPerSecond(link.capacityMbps)} />
              <MetricTile label="Utilization" value={formatPercent(link.utilization, 1)} />
              <MetricTile label="Offered" value={formatMegabitsPerSecond(link.offeredDemandMbps)} />
              <MetricTile label="Allocated" value={formatMegabitsPerSecond(link.allocatedDemandMbps)} />
              <MetricTile label="Unserved" value={formatMegabitsPerSecond(link.unservedDemandMbps)} />
              <MetricTile label="Remaining" value={formatMegabitsPerSecond(link.remainingCapacityMbps)} />
            </div>

            <dl className="space-y-1.5 border-t border-line/70 pt-2.5 text-[11px]">
              <DataRow term="Distance" value={formatKilometers(link.distanceMeters, 1)} />
              <DataRow
                term="Elevation"
                value={link.elevationRad === null ? "—" : formatAngleDeg(link.elevationRad, 2)}
              />
              <DataRow
                term="Latency"
                value={link.latencyMs === null ? "—" : `${link.latencyMs.toFixed(2)} ms`}
              />
            </dl>
          </>
        ) : (
          <p className="text-[10px] leading-relaxed text-ink-faint">
            {failed
              ? "This link is marked failed, but its endpoints are offline or its geometry is not currently available. Restoring it removes the failure mark; a new active link appears only when visibility and endpoint status permit it."
              : "No active or failed link with this id exists at the current simulated time. It may have passed beyond range or an endpoint may be offline."}
          </p>
        )}

        <div className="border-t border-line/70 pt-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!active}
              onClick={() => {
                const outcome = failCommunicationLink(
                  linkId,
                  "Communication link interrupted from the link inspector.",
                );
                setMessage(
                  outcome.accepted
                    ? { tone: "ok", text: "Link marked failed. Visibility rebuilds will not recreate it until restored." }
                    : { tone: "error", text: `Event rejected: ${outcome.reason}` },
                );
              }}
              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-danger/35 bg-danger/10 text-[11px] font-medium text-danger transition-colors hover:bg-danger/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PowerOff aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              Interrupt link
            </button>
            <button
              type="button"
              disabled={!failed}
              onClick={() => {
                const outcome = restoreCommunicationLink(linkId);
                setMessage(
                  outcome.accepted
                    ? {
                        tone: "ok",
                        text: active
                          ? "Link restored and active at the current simulated time."
                          : "Link restored. It becomes active only if visibility permits.",
                      }
                    : { tone: "error", text: `Event rejected: ${outcome.reason}` },
                );
              }}
              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-signal/35 bg-signal/10 text-[11px] font-medium text-signal transition-colors hover:bg-signal/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Power aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              Restore link
            </button>
          </div>
          {message !== null ? (
            <p
              role={message.tone === "error" ? "alert" : "status"}
              className={`mt-2 text-[10px] leading-relaxed ${
                message.tone === "error" ? "text-danger" : "text-signal"
              }`}
            >
              {message.text}
            </p>
          ) : null}
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
            A failed link is removed from the active graph but its failure mark persists across
            visibility rebuilds. Restoring checks current visibility and endpoint status.
          </p>
        </div>
      </div>
    </div>
  );
}
