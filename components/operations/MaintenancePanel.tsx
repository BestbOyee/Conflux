"use client";

import { useMemo, useState } from "react";
import { Wrench } from "lucide-react";
import {
  OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS,
  OPERATIONS_MAX_CONCURRENT_MAINTENANCE,
} from "@/lib/operations/core/OperationsConfig";
import {
  buildMaintenancePreview,
  findNextMaintenanceCandidateStart,
} from "@/lib/operations/maintenance/MaintenanceScheduler";
import { formatTimelineValue } from "@/lib/format/time";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type { OperationsIntervention } from "@/types/operations";
import { InterventionOutcomeCard, PredictedNote } from "./InterventionOutcomeCard";
import { EmptyNote, InlineNotice, SectionCard, StatusBadge, formatMbps, formatPercent, simClock } from "./ui";

interface MaintenancePanelProps {
  initialTarget: { targetKind: "satellite" | "ground-station"; targetId: string; nonce: number } | null;
}

export function MaintenancePanel({ initialTarget }: MaintenancePanelProps) {
  const state = useSimulationStore((s) => s.simulationState);
  const scheduleEvent = useOperationsStore((s) => s.scheduleEvent);
  const testIntervention = useOperationsStore((s) => s.testIntervention);
  const applyIntervention = useOperationsStore((s) => s.applyIntervention);
  const notify = useFeedbackStore((s) => s.notify);

  const [targetKind, setTargetKind] = useState<"satellite" | "ground-station">(
    initialTarget?.targetKind ?? "ground-station",
  );
  const [targetId, setTargetId] = useState(
    initialTarget?.targetId ?? state.groundStations[0]?.id ?? state.satellites[0]?.id ?? "",
  );
  const [durationMinutes, setDurationMinutes] = useState("120");
  const [startOffsetHours, setStartOffsetHours] = useState("0");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [testedAlt, setTestedAlt] = useState<{
    key: string;
    intervention: OperationsIntervention;
    outcome: import("@/types/operations").TestedInterventionOutcome;
  } | null>(null);

  const operations = state.operations ?? null;
  const now = state.simulationTimeSeconds;

  const durationSeconds = Math.max(60, (Number(durationMinutes) || 0) * 60);
  const startAt = now + Math.max(0, Number(startOffsetHours) || 0) * 3_600;

  const preview = useMemo(
    () =>
      buildMaintenancePreview(state, {
        targetKind,
        targetId,
        durationSeconds,
        startAtSimSeconds: startAt,
      }),
    [state, targetKind, targetId, durationSeconds, startAt],
  );

  const suggestedStart = useMemo(
    () =>
      findNextMaintenanceCandidateStart(
        state,
        durationSeconds,
        Math.max(now + OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS, startAt + durationSeconds),
      ),
    [state, durationSeconds, now, startAt],
  );

  const selectedSatellite =
    targetKind === "satellite" ? state.satellites.find((satellite) => satellite.id === targetId) ?? null : null;
  const selectedStation =
    targetKind === "ground-station" ? state.groundStations.find((station) => station.id === targetId) ?? null : null;

  const switchTargetKind = (kind: "satellite" | "ground-station"): void => {
    setTargetKind(kind);
    setTargetId(kind === "satellite" ? state.satellites[0]?.id ?? "" : state.groundStations[0]?.id ?? "");
    setTestedAlt(null);
    setFeedback(null);
  };

  const handleSchedule = (): void => {
    if (operations === null) {
      setFeedback({ ok: false, message: "Start an operations run before scheduling maintenance." });
      return;
    }
    if (!preview.feasible) {
      setFeedback({ ok: false, message: preview.reason ?? "Maintenance window is not feasible." });
      return;
    }
    const eventType = targetKind === "satellite" ? "satellite-maintenance" : "ground-station-maintenance";
    const result = scheduleEvent({
      type: eventType,
      targetKind,
      targetId,
      scheduledAtSimSeconds: startAt,
      parameters: { durationSeconds, note: "Planned maintenance window" },
    });
    if (!result.accepted) {
      setFeedback({ ok: false, message: result.reason ?? "Maintenance could not be scheduled." });
      notify({ kind: "warning", message: "Maintenance rejected", detail: result.reason });
      return;
    }
    const message = startAt <= now + 1e-6
      ? `Maintenance started now on ${preview.targetName}; completion is scheduled for ${simClock(startAt + durationSeconds)}.`
      : `Maintenance scheduled for ${preview.targetName} at ${simClock(startAt)}.`;
    setFeedback({ ok: true, message });
    useTutorialStore.getState().recordAction("schedule-event");
    notify({ kind: "info", message: "Maintenance planned", detail: message });
  };

  const handleApplyIntervention = (intervention: OperationsIntervention): void => {
    const result = applyIntervention(intervention);
    if (!result.supported) {
      setFeedback({ ok: false, message: result.reason ?? "Intervention is not supported in the current state." });
      notify({ kind: "warning", message: "Intervention not applied", detail: result.reason ?? undefined });
      return;
    }
    setFeedback({ ok: true, message: "Tested intervention applied to the active simulation." });
    useTutorialStore.getState().recordAction("respond-warning");
    notify({ kind: "info", message: "Intervention applied", detail: "The active simulation changed; inspect the updated state." });
  };

  const activeMaintenance = operations?.activeMaintenance ?? [];
  const linkedStations = selectedStation !== null ? preview.dependencies : null;

  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        title="Maintenance planner"
        subtitle="Inspect dependencies and consequences before taking infrastructure offline."
        right={<span className="cf-badge">{activeMaintenance.length}/{OPERATIONS_MAX_CONCURRENT_MAINTENANCE} windows active</span>}
      >
        {operations === null ? (
          <EmptyNote>Start an operations run in Schedule first. Maintenance needs an operational period and budget.</EmptyNote>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Target kind
                <select
                  value={targetKind}
                  onChange={(event) => switchTargetKind(event.target.value as "satellite" | "ground-station")}
                  className="cf-input h-8 w-full text-[11px]"
                >
                  <option value="ground-station">Ground station</option>
                  <option value="satellite">Satellite</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Target asset
                <select
                  value={targetId}
                  onChange={(event) => {
                    setTargetId(event.target.value);
                    setTestedAlt(null);
                    setFeedback(null);
                  }}
                  className="cf-input h-8 w-full text-[11px]"
                >
                  {(targetKind === "ground-station" ? state.groundStations : state.satellites).map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name} ({entry.status})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Duration (simulated minutes)
                <input
                  type="number"
                  min={1}
                  max={43_200}
                  value={durationMinutes}
                  onChange={(event) => {
                    setDurationMinutes(event.target.value);
                    setTestedAlt(null);
                  }}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                Start in (simulated hours from now)
                <input
                  type="number"
                  min={0}
                  step={0.25}
                  value={startOffsetHours}
                  onChange={(event) => {
                    setStartOffsetHours(event.target.value);
                    setTestedAlt(null);
                  }}
                  className="cf-input h-8 w-full text-[11px]"
                />
              </label>
            </div>

            <div className="mt-2.5 rounded-md border border-line bg-void/30 p-2.5 text-[10px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Wrench aria-hidden="true" className="h-3.5 w-3.5 text-accent-strong" />
                    <span className="font-medium text-ink">Window preview · {preview.targetName}</span>
                    <span className="cf-badge">
                      {preview.startsImmediately ? "starts now · tested below" : "future window · predicted only"}
                    </span>
                  </div>
                  <p className="mt-1 text-ink-muted">
                    {simClock(preview.startAtSimSeconds)} → {simClock(preview.endsAtSimSeconds)} (
                    {formatTimelineValue(preview.durationSeconds)}) · illustrative cost{" "}
                    {preview.costUnits} units · {preview.budgetRemainingUnits.toFixed(0)} remaining
                  </p>
                </div>
                <StatusBadge status={preview.feasible ? "operational" : "failed"} />
              </div>
              {preview.reason !== null ? (
                <div className="mt-2">
                  <InlineNotice tone="danger">{preview.reason ?? "Maintenance window is not feasible."}</InlineNotice>
                </div>
              ) : preview.startsImmediately && preview.testedOutcome !== null ? (
                <div className="mt-2">
                  <InterventionOutcomeCard outcome={preview.testedOutcome} />
                </div>
              ) : (
                <div className="mt-2">
                  <PredictedNote>
                    No isolated test is available for a future window without advancing simulated time. Live
                    preconditions and network consequences are evaluated when the scheduler executes the window.
                  </PredictedNote>
                </div>
              )}
              {preview.overlappingMaintenanceEventIds.length > 0 ? (
                <p className="mt-1.5 text-[9px] text-warn">
                  Overlaps existing maintenance: {preview.overlappingMaintenanceEventIds.join(", ")}.
                </p>
              ) : null}
              {preview.notes.length > 0 ? (
                <ul className="mt-1.5 list-disc pl-4 text-[9px] leading-relaxed text-ink-faint">
                  {preview.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSchedule}
                  disabled={!preview.feasible}
                  className="cf-btn cf-btn-primary h-8 text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Confirm & schedule maintenance
                </button>
                {suggestedStart !== null && suggestedStart > preview.startAtSimSeconds + 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStartOffsetHours(((suggestedStart - now) / 3_600).toFixed(2));
                      setFeedback({
                        ok: true,
                        message: `Rescheduled candidate window to ${simClock(suggestedStart)}. Review the preview, then confirm.`,
                      });
                    }}
                    className="cf-btn h-8 text-[10px]"
                  >
                    Reschedule to candidate {simClock(suggestedStart)}
                  </button>
                ) : null}
                <span className="text-[9px] text-ink-faint">
                  Active windows: {activeMaintenance.length}/{OPERATIONS_MAX_CONCURRENT_MAINTENANCE}
                </span>
              </div>
              {feedback !== null ? (
                <div className="mt-2">
                  <InlineNotice tone={feedback.ok ? "good" : "danger"}>{feedback.message}</InlineNotice>
                </div>
              ) : null}
            </div>
          </>
        )}
      </SectionCard>

      {selectedStation !== null && linkedStations !== null ? (
        <SectionCard
          title={`Dependencies · ${selectedStation.name}`}
          subtitle="Current active links and satellites that depend on this station."
        >
          <div className="grid gap-1.5 text-[10px] sm:grid-cols-2">
            <div className="rounded border border-line/70 px-2 py-1.5">
              <span className="text-ink-faint">Connected satellites: </span>
              <span className="text-ink">
                {linkedStations.connectedSatelliteNames.length > 0
                  ? linkedStations.connectedSatelliteNames.join(", ")
                  : "None at this simulated time"}
              </span>
            </div>
            <div className="rounded border border-line/70 px-2 py-1.5">
              <span className="text-ink-faint">Active links / capacity: </span>
              <span className="text-ink">
                {linkedStations.activeLinkIds.length} link(s) · {linkedStations.capacityMbps} Mbps
              </span>
            </div>
          </div>
          {linkedStations.activeLinkIds.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-1 text-[10px]">
              {state.links
                .filter((link) => linkedStations.activeLinkIds.includes(link.id))
                .map((link) => (
                  <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-line/70 px-2 py-1">
                    <span className="font-mono text-[9px] text-ink-muted">{link.id}</span>
                    <span className="text-ink">
                      {formatMbps(link.allocatedDemandMbps)} served · {formatMbps(link.unservedDemandMbps)} unserved ·{" "}
                      {formatPercent(link.utilization)} used
                    </span>
                  </li>
                ))}
            </ul>
          ) : null}
        </SectionCard>
      ) : selectedSatellite !== null ? (
        <SectionCard title={`Dependencies · ${selectedSatellite.name}`} subtitle="Current links and allocation on this satellite.">
          <div className="text-[10px] text-ink-muted">
            {state.links.filter(
              (link) =>
                link.status === "active" &&
                (nodeKey(link.source) === `satellite:${selectedSatellite.id}` ||
                  nodeKey(link.destination) === `satellite:${selectedSatellite.id}`),
            ).length}{" "}
            active link(s) incident at the current simulated time. A satellite maintenance window takes it offline and
            removes its links until automatic completion.
          </div>
        </SectionCard>
      ) : null}

      <SectionCard title="Alternatives" subtitle="Compare options before accepting a maintenance window.">
        {preview.alternatives.length === 0 ? (
          <EmptyNote>No alternatives are available for this window in the current state.</EmptyNote>
        ) : (
          <ul className="flex flex-col gap-2">
            {preview.alternatives.map((alternative) => {
              const intervention = alternative.intervention ?? null;
              const altKey = `${alternative.kind}-${alternative.label}`;
              const tested = testedAlt !== null && testedAlt.key === altKey ? testedAlt.outcome : null;
              return (
                <li key={`${alternative.kind}-${alternative.label}`} className="rounded-md border border-line bg-void/25 p-2.5 text-[10px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="cf-badge cf-badge-selected">{alternative.kind.replace(/-/g, " ")}</span>
                    <span className="font-medium text-ink">{alternative.label}</span>
                  </div>
                  <p className="mt-1 leading-relaxed text-ink-muted">{alternative.description}</p>
                  {alternative.testedOutcome !== undefined ? (
                    <div className="mt-2">
                      <InterventionOutcomeCard outcome={alternative.testedOutcome} />
                    </div>
                  ) : null}
                  {intervention !== null ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const outcome = testIntervention(intervention);
                          setTestedAlt({ key: altKey, intervention, outcome });
                        }}
                        className="cf-btn h-7 text-[10px]"
                      >
                        Test in isolation
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyIntervention(intervention)}
                        className="cf-btn h-7 text-[10px]"
                      >
                        Apply to active run
                      </button>
                    </div>
                  ) : null}
                  {tested !== null ? (
                    <div className="mt-2">
                      <InterventionOutcomeCard outcome={tested} onApply={() => handleApplyIntervention(intervention!)} />
                    </div>
                  ) : null}
                  {alternative.kind === "use-another-station" ? (
                    <p className="mt-1.5 text-[9px] text-ink-faint">
                      Tip: select that station as the target above to plan a symmetric window on it, or use the station
                      list in Assets to inspect its live links.
                    </p>
                  ) : null}
                  {alternative.kind === "accept-degradation" ? (
                    <p className="mt-1.5 text-[9px] text-ink-faint">
                      To accept degradation, confirm the window with the{" "}
                      <span className="text-ink-muted">Confirm &amp; schedule maintenance</span> button above.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Maintenance tradeoff" subtitle="How maintenance affects availability and network performance.">
        <p className="text-[10px] leading-relaxed text-ink-muted">
          A window removes the target from service for its duration: a station loses its active links and supported
          capacity; a satellite stops carrying links and stops draining or generating power. The simulation recalculates
          the network on the next step, so other visible stations or paths may pick up some demand, but unserved demand
          can rise. Budget is charged when the window starts, and only two windows can run concurrently. Maintenance
          reduces future operational risk conceptually, but no separate wear or reliability model is simulated.
        </p>
      </SectionCard>
    </div>
  );
}
