"use client";

import { useMemo, useState } from "react";
import { CalendarClock, X } from "lucide-react";
import {
  OPERATIONS_EVENT_METADATA,
  USER_SCHEDULABLE_OPERATIONS_EVENT_TYPES,
} from "@/lib/operations/core/OperationsEvent";
import {
  OPERATIONS_DEFAULT_DURATION_SECONDS,
  OPERATIONS_DEFAULT_BUDGET_UNITS,
  OPERATIONS_DURATION_PRESETS_HOURS,
  OPERATIONS_REPOSITIONING_DEFAULT_DURATION_SECONDS,
  OPERATIONS_REPOSITIONING_DEFAULT_POWER_COST_WH,
  OPERATIONS_UPGRADE_COST_PER_MBPS,
} from "@/lib/operations/core/OperationsConfig";
import { computeMaintenanceCostUnits } from "@/lib/operations/core/OperationsEventScheduler";
import { getStationDependencies } from "@/lib/operations/maintenance/MaintenanceScheduler";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { formatTimelineValue } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type {
  OperationsEventParameters,
  OperationsEventTargetKind,
  OperationsEventType,
  OperationsScheduledEvent,
} from "@/types/operations";
import type { DemandPriority } from "@/types/network";
import { EmptyNote, InlineNotice, SectionCard, StatusBadge, formatMbps, simClock } from "./ui";

const PRIORITIES: DemandPriority[] = [
  "emergency",
  "critical-infrastructure",
  "navigation-timing",
  "scientific",
  "general",
];

const PRIORITY_LABELS: Record<DemandPriority, string> = {
  emergency: "Emergency",
  "critical-infrastructure": "Critical infrastructure",
  "navigation-timing": "Navigation / timing",
  scientific: "Scientific",
  general: "General",
};

function defaultTargetKind(type: OperationsEventType): OperationsEventTargetKind {
  return OPERATIONS_EVENT_METADATA[type].targetKind;
}

function defaultTargetId(
  type: OperationsEventType,
  targetKind: OperationsEventTargetKind,
  satellites: readonly { id: string }[],
  stations: readonly { id: string }[],
): string {
  if (type === "space-weather") return "network";
  if (targetKind === "ground-station") return stations[0]?.id ?? "";
  return satellites[0]?.id ?? "";
}

function describeParameters(event: OperationsScheduledEvent): string[] {
  const lines: string[] = [];
  const p = event.parameters as Record<string, unknown>;
  if ("durationSeconds" in p) lines.push(`Duration: ${formatTimelineValue(Number(p.durationSeconds))}`);
  if ("capacityMbps" in p) lines.push(`Capacity: ${Number(p.capacityMbps).toFixed(0)} Mbps`);
  if ("note" in p && typeof p.note === "string" && p.note.length > 0) lines.push(`Note: ${p.note}`);
  if ("reason" in p && typeof p.reason === "string" && p.reason.length > 0) lines.push(`Reason: ${p.reason}`);
  if ("powerCostWh" in p) lines.push(`Battery cost at start: ${Number(p.powerCostWh).toFixed(0)} Wh`);
  if ("orbit" in p) {
    const orbit = p.orbit as { semiMajorAxisMeters: number; inclinationRad: number } | undefined;
    if (orbit !== undefined) {
      const altKm = (orbit.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS) / 1_000;
      lines.push(`Target circular orbit: ${altKm.toFixed(0)} km altitude, ${((orbit.inclinationRad * 180) / Math.PI).toFixed(1)}° inclination`);
    }
  }
  if ("node" in p && "priority" in p) {
    const node = p.node as { kind: string; id: string };
    lines.push(`Demand: ${node.kind}:${node.id}, ${String(p.priority)} → ${Number(p.demandMbps).toFixed(0)} Mbps`);
  }
  if ("powerGenerationMultiplier" in p) {
    lines.push(
      `Power generation ×${Number(p.powerGenerationMultiplier).toFixed(2)}, consumption ×${Number(p.powerConsumptionMultiplier).toFixed(2)}, capacity ×${Number(p.communicationCapacityMultiplier).toFixed(2)}`,
    );
    lines.push(
      `Affected satellites: ${Array.isArray(p.affectedSatelliteIds) ? (p.affectedSatelliteIds as string[]).join(", ") : "all"}`,
    );
  }
  return lines;
}

export function SchedulePanel({
  initialRequest = null,
}: {
  initialRequest?: import("./AssetsPanel").AssetScheduleRequest | null;
}) {
  const state = useSimulationStore((s) => s.simulationState);
  const scheduleEvent = useOperationsStore((s) => s.scheduleEvent);
  const cancelEvent = useOperationsStore((s) => s.cancelEvent);
  const setDuration = useOperationsStore((s) => s.setDuration);
  const ensureOperationsRun = useOperationsStore((s) => s.ensureOperationsRun);
  const notify = useFeedbackStore((s) => s.notify);

  const operations = state.operations ?? null;
  const now = state.simulationTimeSeconds;

  const initialType = initialRequest?.type ?? "satellite-deactivation";
  const [eventType, setEventType] = useState<OperationsEventType>(initialType);
  const [targetKind, setTargetKind] = useState<OperationsEventTargetKind>(
    initialRequest?.targetKind ?? defaultTargetKind(initialType),
  );
  const [targetId, setTargetId] = useState(
    initialRequest?.targetId ??
      (targetKind === "ground-station" ? state.groundStations[0]?.id ?? "" : state.satellites[0]?.id ?? ""),
  );
  const [startInHours, setStartInHours] = useState("2");
  const [durationMinutes, setDurationMinutes] = useState("120");
  const [capacityMbps, setCapacityMbps] = useState("1200");
  const [demandNodeKey, setDemandNodeKey] = useState(`ground-station:${state.groundStations[0]?.id ?? ""}`);
  const [demandPriority, setDemandPriority] = useState<DemandPriority>("general");
  const [demandMbps, setDemandMbps] = useState("300");
  const [targetAltitudeKm, setTargetAltitudeKm] = useState("600");
  const [targetInclinationDeg, setTargetInclinationDeg] = useState("53");
  const [repositionDurationMinutes, setRepositionDurationMinutes] = useState("30");
  const [repositionPowerWh, setRepositionPowerWh] = useState(String(OPERATIONS_REPOSITIONING_DEFAULT_POWER_COST_WH));
  const [weatherDurationMinutes, setWeatherDurationMinutes] = useState("360");
  const [weatherGen, setWeatherGen] = useState("0.5");
  const [weatherLoad, setWeatherLoad] = useState("1.5");
  const [weatherCapacity, setWeatherCapacity] = useState("0.7");
  const [durationHours, setDurationHours] = useState("24");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const selectedTarget = useMemo(() => {
    if (targetKind === "satellite") {
      const sat = state.satellites.find((entry) => entry.id === targetId);
      return sat === undefined
        ? null
        : {
            name: sat.name,
            status: sat.status,
            capacity: sat.communicationCapacityMbps,
            orbit: sat.orbit,
          };
    }
    if (targetKind === "ground-station") {
      const station = state.groundStations.find((entry) => entry.id === targetId);
      return station === undefined
        ? null
        : {
            name: station.name,
            status: station.status,
            capacity: station.communicationCapacityMbps,
            dependencies: getStationDependencies(state, targetId),
          };
    }
    return null;
  }, [state, targetKind, targetId]);

  const changeType = (next: OperationsEventType): void => {
    setEventType(next);
    const nextKind = defaultTargetKind(next);
    setTargetKind(nextKind);
    setTargetId(defaultTargetId(next, nextKind, state.satellites, state.groundStations));
    setFeedback(null);
  };

  const changeTargetKind = (nextKind: OperationsEventTargetKind): void => {
    setTargetKind(nextKind);
    const nextId =
      nextKind === "ground-station"
        ? state.groundStations[0]?.id ?? ""
        : nextKind === "satellite"
          ? state.satellites[0]?.id ?? ""
          : "network";
    setTargetId(nextId);
  };

  const startAtSeconds = now + Math.max(0, Number(startInHours) || 0) * 3_600;

  const buildParameters = (): OperationsEventParameters | { error: string } => {
    switch (eventType) {
      case "satellite-activation":
        return { note: "Operator scheduled activation" };
      case "satellite-deactivation":
        return { reason: "Operator scheduled deactivation" };
      case "ground-station-outage":
        return { reason: "Operator scheduled outage" };
      case "ground-station-restoration":
        return {};
      case "power-depletion":
        return { reason: "Operator scheduled power depletion" };
      case "satellite-maintenance":
      case "ground-station-maintenance": {
        const seconds = Math.max(1, Number(durationMinutes) || 0) * 60;
        if (!Number.isFinite(seconds) || seconds <= 0) return { error: "Maintenance duration must be greater than zero minutes." };
        return { durationSeconds: seconds, note: "Scheduled maintenance" };
      }
      case "communication-capacity-change":
      case "infrastructure-upgrade": {
        const value = Number(capacityMbps);
        if (!Number.isFinite(value) || value <= 0) return { error: "Capacity must be a positive number of Mbps." };
        if (eventType === "infrastructure-upgrade" && targetKind !== "network" && selectedTarget !== null) {
          if (value <= selectedTarget.capacity) {
            return { error: `Upgrade capacity must be above the current ${selectedTarget.capacity} Mbps.` };
          }
        }
        return { capacityMbps: value };
      }
      case "increased-communication-demand": {
        const [kind, ...rest] = demandNodeKey.split(":");
        const id = rest.join(":");
        const value = Number(demandMbps);
        if ((kind !== "satellite" && kind !== "ground-station") || id.length === 0) {
          return { error: "Choose a valid demand node." };
        }
        if (!Number.isFinite(value) || value < 0) return { error: "Demand must be zero or greater." };
        return { node: { kind, id }, priority: demandPriority, demandMbps: value };
      }
      case "satellite-repositioning": {
        const sat = state.satellites.find((entry) => entry.id === targetId);
        if (sat === undefined) return { error: "Choose a target satellite." };
        const altitudeKm = Number(targetAltitudeKm);
        const inclinationDeg = Number(targetInclinationDeg);
        const minutes = Number(repositionDurationMinutes);
        const powerWh = Number(repositionPowerWh);
        if (!Number.isFinite(altitudeKm) || altitudeKm < 160 || altitudeKm > 100_000) {
          return { error: "Target altitude must be between 160 km and 100,000 km." };
        }
        if (!Number.isFinite(inclinationDeg) || inclinationDeg < 0 || inclinationDeg > 180) {
          return { error: "Target inclination must be between 0° and 180°." };
        }
        if (!Number.isFinite(minutes) || minutes < 1) return { error: "Maneuver duration must be at least 1 minute." };
        if (!Number.isFinite(powerWh) || powerWh < 0) return { error: "Power cost must be zero or greater." };
        return {
          orbit: {
            semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + altitudeKm * 1_000,
            eccentricity: 0,
            inclinationRad: (inclinationDeg * Math.PI) / 180,
            raanRad: sat.orbit.raanRad,
            argumentOfPeriapsisRad: 0,
            meanAnomalyAtEpochRad: sat.orbit.meanAnomalyAtEpochRad,
            epochUnixSeconds: sat.orbit.epochUnixSeconds,
          },
          durationSeconds: minutes * 60,
          powerCostWh: powerWh,
        };
      }
      case "space-weather": {
        const seconds = Math.max(1, Number(weatherDurationMinutes) || 0) * 60;
        const gen = Number(weatherGen);
        const load = Number(weatherLoad);
        const cap = Number(weatherCapacity);
        if (!Number.isFinite(gen) || !Number.isFinite(load) || !Number.isFinite(cap)) {
          return { error: "Space-weather multipliers must be numbers." };
        }
        return {
          durationSeconds: seconds,
          affectedSatelliteIds: null,
          powerGenerationMultiplier: gen,
          powerConsumptionMultiplier: load,
          communicationCapacityMultiplier: cap,
          degradeAvailability: cap < 1,
          label: "Scheduled space weather",
        };
      }
      default:
        return { error: "This event type cannot be scheduled directly." };
    }
  };

  const handleSchedule = (): void => {
    if (operations === null) {
      setFeedback({ ok: false, message: "Start an operations run before scheduling events." });
      return;
    }
    const params = buildParameters();
    if ("error" in params) {
      setFeedback({ ok: false, message: params.error });
      return;
    }
    if (eventType !== "increased-communication-demand" && eventType !== "space-weather" && targetId.trim().length === 0) {
      setFeedback({ ok: false, message: "Choose a target for the event." });
      return;
    }
    const effectiveTargetId =
      eventType === "space-weather"
        ? "network"
        : eventType === "increased-communication-demand"
          ? demandNodeKey
          : targetId;
    const result = scheduleEvent({
      type: eventType,
      targetKind: eventType === "increased-communication-demand" ? "network" : targetKind,
      targetId: effectiveTargetId,
      scheduledAtSimSeconds: startAtSeconds,
      parameters: params,
    });
    if (!result.accepted) {
      setFeedback({ ok: false, message: result.reason ?? "Event was rejected." });
      notify({ kind: "warning", message: "Scheduled event rejected", detail: result.reason });
      return;
    }
    const atNow = startAtSeconds <= now + 1e-6;
    setFeedback({
      ok: true,
      message: atNow
        ? `Executed ${OPERATIONS_EVENT_METADATA[eventType].label.toLowerCase()} now.`
        : `Scheduled ${OPERATIONS_EVENT_METADATA[eventType].label.toLowerCase()} for ${simClock(startAtSeconds)}.`,
    });
    if (result.eventId !== undefined) setSelectedEventId(result.eventId);
    useTutorialStore.getState().recordAction("schedule-event");
    notify({
      kind: "info",
      message: atNow ? "Operational event executed" : "Operational event scheduled",
      detail: `${OPERATIONS_EVENT_METADATA[eventType].label} at ${simClock(startAtSeconds)}.`,
    });
  };

  const handleCancel = (eventId: string): void => {
    const result = cancelEvent(eventId);
    if (!result.accepted) {
      notify({ kind: "warning", message: "Could not cancel event", detail: result.reason });
      return;
    }
    notify({ kind: "info", message: "Scheduled event cancelled", detail: eventId });
  };

  const handleSetDuration = (): void => {
    const hours = Number(durationHours);
    if (!Number.isFinite(hours) || hours <= 0) {
      setFeedback({ ok: false, message: "Operational duration must be greater than zero hours." });
      return;
    }
    const result = setDuration(now + hours * 3_600);
    setFeedback({
      ok: result.accepted,
      message: result.accepted
        ? `Operational period now ends at ${simClock(now + hours * 3_600)} (${hours} h from now).`
        : result.reason ?? "Could not update duration.",
    });
  };

  const schedule = operations?.schedule ?? [];
  const sortedSchedule = schedule.slice().sort((a, b) => {
    const aKey = a.executedAtSimSeconds ?? a.scheduledAtSimSeconds;
    const bKey = b.executedAtSimSeconds ?? b.scheduledAtSimSeconds;
    return aKey - bKey || a.id.localeCompare(b.id);
  });
  const upcoming = sortedSchedule.filter((entry) => entry.status === "scheduled");
  const past = sortedSchedule.filter((entry) => entry.status !== "scheduled").reverse();
  const selected = schedule.find((entry) => entry.id === selectedEventId) ?? null;
  const activeMaintenance = operations?.activeMaintenance ?? [];
  const activeEffects = state.environmentalEffects;

  return (
    <div className="flex flex-col gap-3">
      {operations === null ? (
        <SectionCard title="Operational period" subtitle="Operations layer is not active for this scenario run yet.">
          <button
            type="button"
            className="cf-btn cf-btn-primary h-8"
            onClick={() => {
              const result = ensureOperationsRun();
              if (!result.accepted) {
                notify({ kind: "warning", message: "Could not start operations", detail: result.reason });
              }
            }}
          >
            Start operations
          </button>
        </SectionCard>
      ) : (
        <SectionCard
          title="Operational period"
          subtitle={`${operations.label} · budget ${Math.max(0, operations.budget.totalUnits - operations.budget.spentUnits).toFixed(0)} / ${operations.budget.totalUnits.toFixed(0)} units remaining`}
          right={<StatusBadge status={operations.completed ? "completed" : "active"} />}
        >
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[11rem] flex-1 flex-col gap-1 text-[10px] text-ink-muted">
              Period ends at
              <span className="font-mono text-[11px] tabular-nums text-ink">
                {simClock(operations.durationSimSeconds)}
                {operations.completed ? " · complete" : ` · ${formatTimelineValue(Math.max(0, operations.durationSimSeconds - now))} left`}
              </span>
            </label>
            <label className="flex w-24 flex-col gap-1 text-[10px] text-ink-muted">
              Extend by (h)
              <input
                type="number"
                min={1}
                max={720}
                value={durationHours}
                onChange={(event) => setDurationHours(event.target.value)}
                className="cf-input h-8 w-full text-[11px]"
              />
            </label>
            <button type="button" onClick={handleSetDuration} className="cf-btn h-8 text-[11px]">
              Set end from now
            </button>
          </div>
          <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
            Finish presets set an absolute end time of T+now + selected duration. Max concurrent maintenance{" "}
            {operations.activeMaintenance.length}/{2}. Auto-pause occurs when the operational period ends.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {OPERATIONS_DURATION_PRESETS_HOURS.map((hours) => (
              <button
                key={hours}
                type="button"
                onClick={() => {
                  setDurationHours(String(hours));
                  const result = setDuration(now + hours * 3_600);
                  setFeedback({
                    ok: result.accepted,
                    message: result.accepted
                      ? `Operational period set to ${simClock(now + hours * 3_600)}.`
                      : result.reason ?? "Could not update duration.",
                  });
                }}
                className="cf-btn h-7 px-2 text-[10px]"
              >
                +{hours}h
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[9px] text-ink-faint">
            Default run length {OPERATIONS_DEFAULT_DURATION_SECONDS / 3_600} h · budget {OPERATIONS_DEFAULT_BUDGET_UNITS} units ·
            inputs use simulated seconds, Mbps, Wh, and illustrative budget units.
          </p>
        </SectionCard>
      )}

      <SectionCard
        title="Schedule an operational event"
        subtitle="Events execute once at their simulated time. Same-time events run in deterministic id order."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Event type
            <select
              value={eventType}
              onChange={(event) => changeType(event.target.value as OperationsEventType)}
              className="cf-input h-8 w-full text-[11px]"
            >
              {USER_SCHEDULABLE_OPERATIONS_EVENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {OPERATIONS_EVENT_METADATA[type].label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Start in (simulated hours from now)
            <input
              type="number"
              min={0}
              step={0.25}
              value={startInHours}
              onChange={(event) => setStartInHours(event.target.value)}
              className="cf-input h-8 w-full text-[11px]"
            />
            <span className="font-mono text-[9px] text-ink-faint">Executes at {simClock(startAtSeconds)}</span>
          </label>

          {eventType !== "space-weather" && eventType !== "increased-communication-demand" ? (
            <>
              {(eventType === "communication-capacity-change" || eventType === "infrastructure-upgrade") && (
                <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                  Target kind
                  <select
                    value={targetKind}
                    onChange={(event) => changeTargetKind(event.target.value as OperationsEventTargetKind)}
                    className="cf-input h-8 w-full text-[11px]"
                  >
                    <option value="satellite">Satellite</option>
                    <option value="ground-station">Ground station</option>
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                {targetKind === "ground-station" ? "Ground station" : "Satellite"}
                <select
                  value={targetId}
                  onChange={(event) => setTargetId(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                >
                  {(targetKind === "ground-station" ? state.groundStations : state.satellites).map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name} ({entry.id}) · {entry.status}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}

          {eventType === "satellite-maintenance" || eventType === "ground-station-maintenance" ? (
            <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
              Duration (simulated minutes)
              <input
                type="number"
                min={1}
                max={43_200}
                value={durationMinutes}
                onChange={(event) => setDurationMinutes(event.target.value)}
                className="cf-input h-8 w-full text-[11px]"
              />
              <span className="text-[9px] text-ink-faint">
                Cost {computeMaintenanceCostUnits((Number(durationMinutes) || 0) * 60).toFixed(0)} units · takes target offline during the window
              </span>
            </label>
          ) : null}

          {eventType === "communication-capacity-change" || eventType === "infrastructure-upgrade" ? (
            <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
              New capacity (Mbps)
              <input
                type="number"
                min={1}
                value={capacityMbps}
                onChange={(event) => setCapacityMbps(event.target.value)}
                className="cf-input h-8 w-full text-[11px]"
              />
              {eventType === "infrastructure-upgrade" && selectedTarget !== null ? (
                <span className="text-[9px] text-ink-faint">
                  Current {selectedTarget.capacity} Mbps · estimated cost{" "}
                  {Math.max(1, (Number(capacityMbps) - selectedTarget.capacity) * OPERATIONS_UPGRADE_COST_PER_MBPS).toFixed(1)} units
                </span>
              ) : null}
            </label>
          ) : null}

          {eventType === "increased-communication-demand" ? (
            <>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Demand node
                <select
                  value={demandNodeKey}
                  onChange={(event) => setDemandNodeKey(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                >
                  {state.groundStations.map((station) => (
                    <option key={`gs-${station.id}`} value={`ground-station:${station.id}`}>
                      {station.name} (ground station)
                    </option>
                  ))}
                  {state.satellites.map((satellite) => (
                    <option key={`sat-${satellite.id}`} value={`satellite:${satellite.id}`}>
                      {satellite.name} (satellite)
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Priority class
                <select
                  value={demandPriority}
                  onChange={(event) => setDemandPriority(event.target.value as DemandPriority)}
                  className="cf-input h-8 w-full text-[11px]"
                >
                  {PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {PRIORITY_LABELS[priority]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Demand (Mbps)
                <input
                  type="number"
                  min={0}
                  value={demandMbps}
                  onChange={(event) => setDemandMbps(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
            </>
          ) : null}

          {eventType === "satellite-repositioning" ? (
            <>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Target altitude (km)
                <input
                  type="number"
                  min={160}
                  max={100_000}
                  value={targetAltitudeKm}
                  onChange={(event) => setTargetAltitudeKm(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Target inclination (deg)
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={targetInclinationDeg}
                  onChange={(event) => setTargetInclinationDeg(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Maneuver duration (minutes)
                <input
                  type="number"
                  min={1}
                  max={360}
                  value={repositionDurationMinutes}
                  onChange={(event) => setRepositionDurationMinutes(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Battery cost at start (Wh)
                <input
                  type="number"
                  min={0}
                  value={repositionPowerWh}
                  onChange={(event) => setRepositionPowerWh(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <p className="sm:col-span-2 rounded-md border border-line bg-void/35 px-2.5 py-2 text-[9px] leading-relaxed text-ink-faint">
                Simplified maneuver, not a delta-v solver: the satellite goes offline for the maneuver, pays{" "}
                {repositionPowerWh || "0"} Wh and 60 budget units at start, and applies the target circular orbit at
                completion. Default maneuver duration {OPERATIONS_REPOSITIONING_DEFAULT_DURATION_SECONDS / 60} min.
              </p>
            </>
          ) : null}

          {eventType === "space-weather" ? (
            <>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Duration (simulated minutes)
                <input
                  type="number"
                  min={1}
                  value={weatherDurationMinutes}
                  onChange={(event) => setWeatherDurationMinutes(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Power generation multiplier
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={weatherGen}
                  onChange={(event) => setWeatherGen(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Power consumption multiplier
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.1}
                  value={weatherLoad}
                  onChange={(event) => setWeatherLoad(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Communication capacity multiplier
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={weatherCapacity}
                  onChange={(event) => setWeatherCapacity(event.target.value)}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <p className="sm:col-span-2 text-[9px] leading-relaxed text-ink-faint">
                Simplified space-weather effect: multiplies power generation, power consumption, and communication
                capacity for the window; values below 1 on capacity degrade links on all satellites.
              </p>
            </>
          ) : null}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleSchedule} className="cf-btn cf-btn-primary h-8 text-[11px]">
            <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" />
            Schedule event
          </button>
          <span className="text-[9px] text-ink-faint">
            {OPERATIONS_EVENT_METADATA[eventType].description}
          </span>
        </div>
        {feedback !== null ? (
          <div className="mt-2">
            <InlineNotice tone={feedback.ok ? "good" : "danger"}>{feedback.message}</InlineNotice>
          </div>
        ) : null}
      </SectionCard>

      <SectionCard title="Active operational conditions" subtitle="Current outages, maintenance windows, and environmental effects.">
        {activeMaintenance.length === 0 && state.activeDisruptions.length === 0 && activeEffects.length === 0 ? (
          <EmptyNote>No active outages, maintenance windows, or environmental effects.</EmptyNote>
        ) : (
          <ul className="flex flex-col gap-1.5 text-[10px]">
            {activeMaintenance.map((entry) => (
              <li key={entry.eventId} className="flex items-center justify-between gap-2 rounded border border-line px-2 py-1.5">
                <span>
                  Maintenance active: <span className="font-medium text-ink">{entry.targetKind === "satellite" ? "Satellite" : "Station"} {entry.targetId}</span>{" "}
                  until {simClock(entry.endsAtSimSeconds)}
                </span>
                <StatusBadge status="active" />
              </li>
            ))}
            {state.activeDisruptions.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded border border-line px-2 py-1.5">
                <span>
                  Disruption: {entry.kind} on {entry.targetId} since {simClock(entry.startedAtSimSeconds)}
                </span>
                <StatusBadge status="offline" />
              </li>
            ))}
            {activeEffects.map((effect) => (
              <li key={effect.id} className="flex items-center justify-between gap-2 rounded border border-line px-2 py-1.5">
                <span>
                  Environmental effect: {effect.label} active at {simClock(state.simulationTimeSeconds)} (started {simClock(effect.startedAtSimSeconds)}, ends {simClock(effect.endsAtSimSeconds)})
                </span>
                <StatusBadge status="degraded" />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Event timeline" subtitle="Upcoming, completed, failed, and cancelled operations events.">
        <div className="flex flex-col gap-3">
          <div>
            <div className="cf-section-label mb-1.5">Upcoming ({upcoming.length})</div>
            {upcoming.length === 0 ? (
              <EmptyNote>No scheduled events. Schedule one above to execute on simulated time.</EmptyNote>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {upcoming.map((entry) => (
                  <li
                    key={entry.id}
                    className={cn(
                      "rounded-md border px-2.5 py-2 text-[10px]",
                      selectedEventId === entry.id ? "border-accent/45 bg-accent/[0.06]" : "border-line bg-void/25",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedEventId(entry.id)}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono tabular-nums text-accent-strong">{simClock(entry.scheduledAtSimSeconds)}</span>
                          <span className="font-medium text-ink">{entry.label}</span>
                          <StatusBadge status="scheduled" />
                          {entry.source !== "user" ? <span className="cf-badge cf-badge-inactive">{entry.source}</span> : null}
                        </div>
                        <div className="mt-0.5 text-ink-faint">
                          {entry.targetKind}: {entry.targetId} · id {entry.id}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(entry.id)}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-line px-2 text-[10px] text-ink-muted hover:border-danger/40 hover:text-danger"
                      >
                        <X aria-hidden="true" className="h-3 w-3" />
                        Cancel
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <div className="cf-section-label mb-1.5">History ({past.length})</div>
            {past.length === 0 ? (
              <EmptyNote>No events have executed yet. Advance simulated time to run scheduled events.</EmptyNote>
            ) : (
              <ul className="flex max-h-80 flex-col gap-1.5 overflow-y-auto pr-1">
                {past.map((entry) => (
                  <li
                    key={entry.id}
                    className={cn(
                      "rounded-md border px-2.5 py-2 text-[10px]",
                      selectedEventId === entry.id ? "border-accent/45 bg-accent/[0.06]" : "border-line bg-void/25",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedEventId(entry.id)}
                      className="w-full cursor-pointer text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono tabular-nums text-ink-muted">
                          {simClock(entry.executedAtSimSeconds ?? entry.cancelledAtSimSeconds ?? entry.scheduledAtSimSeconds)}
                        </span>
                        <span className="font-medium text-ink">{entry.label}</span>
                        <StatusBadge status={entry.status} />
                        {entry.generatedByEventId !== null ? (
                          <span className="cf-badge cf-badge-inactive">auto</span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-ink-faint">
                        {entry.targetKind}: {entry.targetId}
                        {entry.result !== null ? ` · ${entry.result.summary}` : ""}
                        {entry.failureReason !== null ? ` · ${entry.failureReason}` : ""}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {selected !== null ? (
            <div className="rounded-md border border-line bg-void/35 p-2.5 text-[10px]">
              <div className="cf-section-label mb-1.5">Inspector · {selected.id}</div>
              <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <div>
                  <dt className="text-ink-faint">Type</dt>
                  <dd className="text-ink">{OPERATIONS_EVENT_METADATA[selected.type].label}</dd>
                </div>
                <div>
                  <dt className="text-ink-faint">Scheduled</dt>
                  <dd className="font-mono tabular-nums text-ink">{simClock(selected.scheduledAtSimSeconds)}</dd>
                </div>
                <div>
                  <dt className="text-ink-faint">Target</dt>
                  <dd className="text-ink">{selected.targetKind}: {selected.targetId}</dd>
                </div>
                <div>
                  <dt className="text-ink-faint">Validation</dt>
                  <dd className="text-ink">
                    {selected.validation.valid ? "Valid at scheduling" : selected.validation.reason} at {simClock(selected.validation.checkedAtSimSeconds)}
                  </dd>
                </div>
              </dl>
              {describeParameters(selected).length > 0 ? (
                <ul className="mt-1.5 list-disc pl-4 text-ink-muted">
                  {describeParameters(selected).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {selected.status === "failed" ? (
                <div className="mt-2">
                  <InlineNotice tone="danger">Failed: {selected.failureReason}</InlineNotice>
                </div>
              ) : null}
              {selected.result !== null ? (
                <div className="mt-2">
                  <div className="font-medium text-ink">{selected.result.summary}</div>
                  {selected.result.effects.length > 0 ? (
                    <ul className="mt-1 list-disc pl-4 text-ink-muted">
                      {selected.result.effects.map((effect) => (
                        <li key={effect}>{effect}</li>
                      ))}
                    </ul>
                  ) : null}
                  {selected.result.metricsAfter !== null ? (
                    <p className="mt-1 text-ink-faint">
                      After: {selected.result.metricsAfter.operationalSatellites} sats · {selected.result.metricsAfter.operationalGroundStations} stations ·{" "}
                      {selected.result.metricsAfter.activeLinks} links · {formatMbps(selected.result.metricsAfter.totalAllocatedDemandMbps)} served ·{" "}
                      {formatMbps(selected.result.metricsAfter.unservedDemandMbps)} unserved
                    </p>
                  ) : null}
                </div>
              ) : null}
              {selected.failureReason === null && selected.status === "scheduled" ? (
                <p className="mt-1.5 text-ink-faint">
                  This event has not executed yet. Live preconditions are revalidated when the simulation reaches its
                  scheduled time.
                </p>
              ) : null}
            </div>
          ) : (
            <EmptyNote>Select any timeline entry to inspect its parameters, validation, and consequences.</EmptyNote>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
