"use client";

import { useMemo, useState } from "react";
import { Power, Radio, RotateCw, Wrench } from "lucide-react";
import {
  OPERATIONS_POWER_WARNING_HOURS,
  OPERATIONS_POWER_CRITICAL_HOURS,
} from "@/lib/operations/core/OperationsConfig";
import { getStationDependencies } from "@/lib/operations/maintenance/MaintenanceScheduler";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { cn } from "@/lib/utils/cn";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationsEventType } from "@/types/operations";
import { EmptyNote, InlineNotice, SectionCard, StatusBadge, formatMbps, formatPercent, simClock } from "./ui";

export interface AssetScheduleRequest {
  type: OperationsEventType;
  targetKind: "satellite" | "ground-station";
  targetId: string;
  nonce: number;
}

interface AssetsPanelProps {
  onOpenSchedule: (request: AssetScheduleRequest) => void;
  onOpenMaintenance: (targetKind: "satellite" | "ground-station", targetId: string) => void;
}

export function AssetsPanel({ onOpenSchedule, onOpenMaintenance }: AssetsPanelProps) {
  const state = useSimulationStore((s) => s.simulationState);
  const restoreSatellitePower = useSimulationStore((s) => s.restoreSatellitePower);
  const selectedEntity = useInterfaceStore((s) => s.selectedEntity);
  const selectEntity = useInterfaceStore((s) => s.selectEntity);
  const scheduleEvent = useOperationsStore((s) => s.scheduleEvent);
  const updateMission = useOperationsStore((s) => s.updateMission);
  const notify = useFeedbackStore((s) => s.notify);

  const [missionChoice, setMissionChoice] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const operations = state.operations ?? null;
  const selectedSatellite =
    selectedEntity?.kind === "satellite"
      ? state.satellites.find((satellite) => satellite.id === selectedEntity.id) ?? null
      : null;
  const selectedStation =
    selectedEntity?.kind === "ground-station"
      ? state.groundStations.find((station) => station.id === selectedEntity.id) ?? null
      : null;

  const incidentLinks = useMemo(() => {
    if (selectedSatellite === null && selectedStation === null) return [];
    const key = selectedSatellite !== null ? `satellite:${selectedSatellite.id}` : `ground-station:${selectedStation?.id}`;
    return state.links.filter((link) => link.status === "active" && (nodeKey(link.source) === key || nodeKey(link.destination) === key));
  }, [selectedSatellite, selectedStation, state.links]);

  const upcomingForSelected = useMemo(() => {
    if (operations === null) return [];
    const targetId = selectedSatellite?.id ?? selectedStation?.id ?? null;
    if (targetId === null) return [];
    return operations.schedule
      .filter((entry) => entry.status === "scheduled" && (entry.targetId === targetId || entry.targetId.endsWith(`:${targetId}`)))
      .slice()
      .sort((a, b) => a.scheduledAtSimSeconds - b.scheduledAtSimSeconds || a.id.localeCompare(b.id));
  }, [operations, selectedSatellite, selectedStation]);

  const runImmediate = (
    type: OperationsEventType,
    targetKind: "satellite" | "ground-station",
    targetId: string,
    parameters: Record<string, unknown>,
    successMessage: string,
  ): void => {
    const result = scheduleEvent({
      type,
      targetKind,
      targetId,
      scheduledAtSimSeconds: state.simulationTimeSeconds,
      parameters: parameters as never,
    });
    setFeedback({
      ok: result.accepted,
      message: result.accepted ? successMessage : result.reason ?? "Operation failed.",
    });
    notify({
      kind: result.accepted ? "info" : "warning",
      message: result.accepted ? "Operational control applied" : "Operational control failed",
      detail: result.accepted ? successMessage : result.reason,
    });
  };

  const assignToMission = (missionId: string, satelliteId: string, assign: boolean): void => {
    const mission = operations?.missions.find((entry) => entry.id === missionId);
    if (mission === undefined) return;
    const nextIds = assign
      ? [...new Set([...mission.assignedSatelliteIds, satelliteId])]
      : mission.assignedSatelliteIds.filter((id) => id !== satelliteId);
    const result = updateMission({ ...mission, assignedSatelliteIds: nextIds });
    setFeedback({
      ok: result.accepted,
      message: result.accepted
        ? `${assign ? "Assigned" : "Unassigned"} satellite to ${mission.name}.`
        : result.reason ?? "Mission update failed.",
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <SectionCard title="Satellites" subtitle="Select a satellite to inspect its operational profile.">
        <div className="grid max-h-48 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
          {state.satellites.map((satellite) => {
            const selected = selectedSatellite?.id === satellite.id;
            const powerFraction =
              satellite.powerCapacityWh > 0 ? satellite.currentPowerWh / satellite.powerCapacityWh : 0;
            return (
              <button
                key={satellite.id}
                type="button"
                onClick={() => {
                  selectEntity({ kind: "satellite", id: satellite.id });
                  setFeedback(null);
                }}
                className={cn(
                  "flex min-w-0 items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-[10px] transition-colors",
                  selected
                    ? "border-accent/50 bg-accent/[0.08]"
                    : "border-line bg-void/25 hover:border-line-strong",
                )}
              >
                <span className="min-w-0 truncate">
                  <span className="block truncate font-medium text-ink">{satellite.name}</span>
                  <span className="block truncate font-mono text-[9px] text-ink-faint">{satellite.id}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={satellite.status} />
                  <span className="font-mono text-[9px] tabular-nums text-ink-faint">{formatPercent(powerFraction, 0)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="Ground stations" subtitle="Select a station to inspect links, capacity, and dependencies.">
        <div className="grid max-h-40 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
          {state.groundStations.map((station) => {
            const selected = selectedStation?.id === station.id;
            const links = state.links.filter(
              (link) => link.status === "active" && (nodeKey(link.source) === `ground-station:${station.id}` || nodeKey(link.destination) === `ground-station:${station.id}`),
            );
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => {
                  selectEntity({ kind: "ground-station", id: station.id });
                  setFeedback(null);
                }}
                className={cn(
                  "flex min-w-0 items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-[10px] transition-colors",
                  selected
                    ? "border-accent/50 bg-accent/[0.08]"
                    : "border-line bg-void/25 hover:border-line-strong",
                )}
              >
                <span className="min-w-0 truncate">
                  <span className="block truncate font-medium text-ink">{station.name}</span>
                  <span className="block truncate text-[9px] text-ink-faint">
                    {station.communicationCapacityMbps} Mbps · {links.length} link(s)
                  </span>
                </span>
                <StatusBadge status={station.status} />
              </button>
            );
          })}
        </div>
      </SectionCard>

      {feedback !== null ? <InlineNotice tone={feedback.ok ? "good" : "danger"}>{feedback.message}</InlineNotice> : null}

      {selectedSatellite === null && selectedStation === null ? (
        <EmptyNote>
          Select a satellite or ground station in the 3D viewport, or choose a row above, to open its operational
          controls. Any asset selection is shared with the Simulation and Infrastructure workspaces.
        </EmptyNote>
      ) : null}

      {selectedSatellite !== null ? (
        <SatelliteProfile
          satellite={selectedSatellite}
          state={state}
          incidentLinks={incidentLinks}
          upcoming={upcomingForSelected}
          missions={operations?.missions ?? []}
          missionChoice={missionChoice}
          setMissionChoice={setMissionChoice}
          onAssign={assignToMission}
          onOpenMaintenance={onOpenMaintenance}
          onOpenSchedule={onOpenSchedule}
          runImmediate={runImmediate}
          restoreSatellitePower={restoreSatellitePower}
          notify={notify}
        />
      ) : null}

      {selectedStation !== null ? (
        <StationProfile
          station={selectedStation}
          state={state}
          incidentLinks={incidentLinks}
          upcoming={upcomingForSelected}
          onOpenMaintenance={onOpenMaintenance}
          onOpenSchedule={onOpenSchedule}
          runImmediate={runImmediate}
        />
      ) : null}
    </div>
  );
}

function SatelliteProfile({
  satellite,
  state,
  incidentLinks,
  upcoming,
  missions,
  missionChoice,
  setMissionChoice,
  onAssign,
  onOpenMaintenance,
  onOpenSchedule,
  runImmediate,
  restoreSatellitePower,
  notify,
}: {
  satellite: NonNullable<ReturnType<typeof useSimulationStore.getState>["simulationState"]["satellites"][number]>;
  state: ReturnType<typeof useSimulationStore.getState>["simulationState"];
  incidentLinks: ReturnType<typeof useSimulationStore.getState>["simulationState"]["links"];
  upcoming: readonly import("@/types/operations").OperationsScheduledEvent[];
  missions: readonly import("@/types/operations").OperationsMission[];
  missionChoice: string;
  setMissionChoice: (value: string) => void;
  onAssign: (missionId: string, satelliteId: string, assign: boolean) => void;
  onOpenMaintenance: (targetKind: "satellite" | "ground-station", targetId: string) => void;
  onOpenSchedule: (request: AssetScheduleRequest) => void;
  runImmediate: (
    type: OperationsEventType,
    targetKind: "satellite" | "ground-station",
    targetId: string,
    parameters: Record<string, unknown>,
    successMessage: string,
  ) => void;
  restoreSatellitePower: (satelliteId: string, powerWh?: number) => { accepted: boolean; reason?: string };
  notify: (input: { kind: "info" | "warning" | "error" | "success"; message: string; detail?: string }) => void;
}) {
  const online = satellite.status === "operational" || satellite.status === "degraded";
  const netDrainW = satellite.powerConsumptionRateWatts - satellite.powerGenerationRateWatts;
  const reserveHours =
    satellite.status === "offline" ? null : netDrainW > 0 ? satellite.currentPowerWh / netDrainW : null;
  const powerFraction =
    satellite.powerCapacityWh > 0 ? satellite.currentPowerWh / satellite.powerCapacityWh : 0;
  const powerDepleted = state.activeDisruptions.some(
    (entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id,
  );
  const allocated = incidentLinks.reduce((sum, link) => sum + link.allocatedDemandMbps, 0);
  const unserved = incidentLinks.reduce((sum, link) => sum + link.unservedDemandMbps, 0);
  const nodeCapacity = satellite.communicationCapacityMbps;
  const utilization = nodeCapacity > 0 ? allocated / nodeCapacity : 0;
  const missionAssignments = missions.filter((mission) => mission.assignedSatelliteIds.includes(satellite.id));
  const altitudeKm = (satellite.orbit.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS) / 1_000;
  const activeMission = missions.find((mission) =>
    mission.assignedSatelliteIds.includes(satellite.id) &&
    mission.startAtSimSeconds <= state.simulationTimeSeconds &&
    mission.startAtSimSeconds + mission.durationSimSeconds >= state.simulationTimeSeconds,
  );

  const powerWarning =
    online && reserveHours !== null && reserveHours < OPERATIONS_POWER_CRITICAL_HOURS
      ? "critical"
      : online && reserveHours !== null && reserveHours < OPERATIONS_POWER_WARNING_HOURS
        ? "warning"
        : null;

  return (
    <>
      <SectionCard
        title={`Satellite · ${satellite.name}`}
        subtitle={`${satellite.id} · ${satellite.category} · ${satellite.status}`}
        right={<StatusBadge status={satellite.status} />}
      >
        <div className="grid gap-1.5 text-[10px] sm:grid-cols-2">
          <ProfileRow label="Current mission" value={activeMission?.name ?? "Unassigned"} />
          <ProfileRow label="Power status" value={`${satellite.currentPowerWh.toFixed(0)} / ${satellite.powerCapacityWh.toFixed(0)} Wh (${formatPercent(powerFraction)})`} />
          <ProfileRow label="Generation / consumption" value={`${satellite.powerGenerationRateWatts} W / ${satellite.powerConsumptionRateWatts} W`} />
          <ProfileRow label="Remaining reserve" value={satellite.status === "offline" ? "Offline (no drain or generation)" : reserveHours !== null ? `~${reserveHours.toFixed(1)} h to threshold model` : "Net charging / no drain in current model"} />
          <ProfileRow label="Power threshold" value={`${satellite.operationalPowerThresholdWh} Wh`} />
          <ProfileRow label="Orbit" value={`${altitudeKm.toFixed(0)} km · ${((satellite.orbit.inclinationRad * 180) / Math.PI).toFixed(1)}°`} />
          <ProfileRow label="Capacity" value={`${satellite.communicationCapacityMbps} Mbps`} />
          <ProfileRow label="Active links" value={String(incidentLinks.length)} />
          <ProfileRow label="Incident allocation" value={`${formatMbps(allocated)} · ${formatPercent(utilization)} of node capacity`} />
          <ProfileRow label="Unserved on incident links" value={formatMbps(unserved)} />
        </div>
        {powerWarning !== null ? (
          <div className="mt-2">
            <InlineNotice tone={powerWarning === "critical" ? "danger" : "warn"}>
              Power reserve alert: {reserveHours?.toFixed(1)} h of battery remains above the{" "}
              {OPERATIONS_POWER_WARNING_HOURS} h warning threshold. Charging is not modelled for offline satellites.
            </InlineNotice>
          </div>
        ) : null}
        <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
          Simplified power model: no eclipse, solar-panel geometry, or recharge while offline. Offline satellites do not
          drain or generate. Operational constraints: minimum battery threshold {satellite.operationalPowerThresholdWh} Wh and
          status must be available to hold links.
        </p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {online ? (
            <button
              type="button"
              onClick={() =>
                runImmediate(
                  "satellite-deactivation",
                  "satellite",
                  satellite.id,
                  { reason: "Operator deactivation" },
                  `${satellite.name} deactivated.`,
                )
              }
              className="cf-btn h-8 text-[10px]"
            >
              <Power aria-hidden="true" className="h-3.5 w-3.5" />
              Deactivate now
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                runImmediate(
                  "satellite-activation",
                  "satellite",
                  satellite.id,
                  { note: "Operator activation" },
                  `${satellite.name} activated.`,
                )
              }
              className="cf-btn cf-btn-primary h-8 text-[10px]"
            >
              <Power aria-hidden="true" className="h-3.5 w-3.5" />
              Activate now
            </button>
          )}
          {satellite.status === "offline" || powerDepleted ? (
            <button
              type="button"
              onClick={() => {
                const result = restoreSatellitePower(satellite.id);
                notify({
                  kind: result.accepted ? "info" : "warning",
                  message: result.accepted ? "Satellite power restored" : "Could not restore power",
                  detail: result.accepted ? `${satellite.name} battery restored.` : result.reason,
                });
              }}
              className="cf-btn h-8 text-[10px]"
            >
              Restore power
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onOpenMaintenance("satellite", satellite.id)}
            className="cf-btn h-8 text-[10px]"
          >
            <Wrench aria-hidden="true" className="h-3.5 w-3.5" />
            Plan maintenance
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenSchedule({
                type: "satellite-repositioning",
                targetKind: "satellite",
                targetId: satellite.id,
                nonce: Date.now(),
              })
            }
            className="cf-btn h-8 text-[10px]"
          >
            <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
            Plan repositioning
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenSchedule({
                type: "satellite-deactivation",
                targetKind: "satellite",
                targetId: satellite.id,
                nonce: Date.now(),
              })
            }
            className="cf-btn h-8 text-[10px]"
          >
            Schedule deactivation
          </button>
        </div>
      </SectionCard>

      <SectionCard title="Mission assignment" subtitle="Assign this satellite to an operational mission (metadata used by mission management).">
        {missions.length === 0 ? (
          <EmptyNote>No missions yet. Create one in Missions first.</EmptyNote>
        ) : (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-2">
              <select
                value={missionChoice || missions[0]?.id || ""}
                onChange={(event) => setMissionChoice(event.target.value)}
                className="cf-input h-8 min-w-0 flex-1 text-[11px]"
                aria-label="Mission to assign"
              >
                {missions.map((mission) => (
                  <option key={mission.id} value={mission.id}>
                    {mission.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onAssign(missionChoice || missions[0]?.id || "", satellite.id, true)}
                className="cf-btn h-8 text-[10px]"
              >
                Assign
              </button>
              <button
                type="button"
                onClick={() => onAssign(missionChoice || missions[0]?.id || "", satellite.id, false)}
                className="cf-btn h-8 text-[10px]"
              >
                Unassign
              </button>
            </div>
            {missionAssignments.length > 0 ? (
              <p className="text-[10px] text-ink-muted">
                Assigned to: {missionAssignments.map((mission) => mission.name).join(", ")}
              </p>
            ) : (
              <p className="text-[10px] text-ink-faint">Not assigned to any mission.</p>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Scheduled events affecting this satellite" subtitle="Upcoming operations events for the selected asset.">
        {upcoming.length === 0 ? (
          <EmptyNote>No upcoming scheduled events for {satellite.name}.</EmptyNote>
        ) : (
          <ul className="flex flex-col gap-1 text-[10px]">
            {upcoming.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded border border-line px-2 py-1.5">
                <span>
                  <span className="font-mono tabular-nums text-accent-strong">{simClock(entry.scheduledAtSimSeconds)}</span>{" "}
                  {entry.label}
                </span>
                <StatusBadge status={entry.status} />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}

function StationProfile({
  station,
  state,
  incidentLinks,
  upcoming,
  onOpenMaintenance,
  onOpenSchedule,
  runImmediate,
}: {
  station: NonNullable<ReturnType<typeof useSimulationStore.getState>["simulationState"]["groundStations"][number]>;
  state: ReturnType<typeof useSimulationStore.getState>["simulationState"];
  incidentLinks: ReturnType<typeof useSimulationStore.getState>["simulationState"]["links"];
  upcoming: readonly import("@/types/operations").OperationsScheduledEvent[];
  onOpenMaintenance: (targetKind: "satellite" | "ground-station", targetId: string) => void;
  onOpenSchedule: (request: AssetScheduleRequest) => void;
  runImmediate: (
    type: OperationsEventType,
    targetKind: "satellite" | "ground-station",
    targetId: string,
    parameters: Record<string, unknown>,
    successMessage: string,
  ) => void;
}) {
  const online = station.status === "operational" || station.status === "degraded";
  const dependencies = getStationDependencies(state, station.id);
  const allocated = incidentLinks.reduce((sum, link) => sum + link.allocatedDemandMbps, 0);
  const unserved = incidentLinks.reduce((sum, link) => sum + link.unservedDemandMbps, 0);
  const utilization = station.communicationCapacityMbps > 0 ? allocated / station.communicationCapacityMbps : 0;
  const outage = state.activeDisruptions.find(
    (entry) => entry.kind === "ground-station-disabled" && entry.targetId === station.id,
  );

  return (
    <>
      <SectionCard
        title={`Ground station · ${station.name}`}
        subtitle={`${station.id}${station.region !== undefined ? ` · ${station.region}` : ""} · ${station.status}`}
        right={<StatusBadge status={station.status} />}
      >
        <div className="grid gap-1.5 text-[10px] sm:grid-cols-2">
          <ProfileRow label="Location" value={`${((station.latitudeRad * 180) / Math.PI).toFixed(1)}°, ${((station.longitudeRad * 180) / Math.PI).toFixed(1)}°`} />
          <ProfileRow label="Communication capacity" value={`${station.communicationCapacityMbps} Mbps`} />
          <ProfileRow label="Current utilization" value={`${formatPercent(utilization)} · ${formatMbps(allocated)} allocated`} />
          <ProfileRow label="Available capacity" value={formatMbps(Math.max(0, station.communicationCapacityMbps - allocated))} />
          <ProfileRow label="Connected satellites" value={`${dependencies?.activeSatelliteIds.length ?? 0} · ${dependencies?.connectedSatelliteNames.join(", ") || "none"}`} />
          <ProfileRow label="Active links" value={String(incidentLinks.length)} />
          <ProfileRow label="Unserved on incident links" value={formatMbps(unserved)} />
          <ProfileRow label="Active outage" value={outage !== undefined ? `${outage.description ?? "outage"} since ${simClock(outage.startedAtSimSeconds)}` : "None"} />
        </div>
        <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
          A station is available only when operational. Outages and maintenance remove its active links on the next
          network recalculation; alternative paths depend on the remaining graph and satellite visibility.
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {online ? (
            <button
              type="button"
              onClick={() =>
                runImmediate(
                  "ground-station-outage",
                  "ground-station",
                  station.id,
                  { reason: "Operator outage" },
                  `${station.name} taken offline.`,
                )
              }
              className="cf-btn h-8 text-[10px]"
            >
              Take offline now
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                runImmediate(
                  "ground-station-restoration",
                  "ground-station",
                  station.id,
                  {},
                  `${station.name} restored.`,
                )
              }
              className="cf-btn cf-btn-primary h-8 text-[10px]"
            >
              <Radio aria-hidden="true" className="h-3.5 w-3.5" />
              Restore now
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenMaintenance("ground-station", station.id)}
            className="cf-btn h-8 text-[10px]"
          >
            <Wrench aria-hidden="true" className="h-3.5 w-3.5" />
            Plan maintenance
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenSchedule({
                type: "ground-station-outage",
                targetKind: "ground-station",
                targetId: station.id,
                nonce: Date.now(),
              })
            }
            className="cf-btn h-8 text-[10px]"
          >
            Schedule outage
          </button>
        </div>
      </SectionCard>

      <SectionCard title="Scheduled events affecting this station" subtitle="Upcoming operations events for the selected asset.">
        {upcoming.length === 0 ? (
          <EmptyNote>No upcoming scheduled events for {station.name}.</EmptyNote>
        ) : (
          <ul className="flex flex-col gap-1 text-[10px]">
            {upcoming.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded border border-line px-2 py-1.5">
                <span>
                  <span className="font-mono tabular-nums text-accent-strong">{simClock(entry.scheduledAtSimSeconds)}</span>{" "}
                  {entry.label}
                </span>
                <StatusBadge status={entry.status} />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}

function ProfileRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded border border-line/70 bg-void/20 px-2 py-1.5">
      <span className="text-[9px] uppercase tracking-[0.08em] text-ink-faint">{label}</span>
      <span className="break-words text-ink">{value}</span>
    </div>
  );
}
