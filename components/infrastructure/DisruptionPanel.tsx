"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, RotateCcw, Zap } from "lucide-react";
import { MAX_NODE_DEMAND_MBPS } from "@/lib/simulation/shared/constants";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";

interface Feedback {
  tone: "ok" | "error";
  message: string;
}

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint";

const INPUT_CLASS =
  "h-8 w-full rounded border border-line bg-void/60 px-2 font-mono text-[11px] text-ink focus:border-accent/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50";

const BUTTON_CLASS =
  "inline-flex h-7 cursor-pointer items-center justify-center rounded border px-2 text-[10px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Disruption control panel. Every button dispatches a typed engine event;
 * validation and consequences live in the simulation engine. Controls are
 * disabled when the action is not valid for the selected target.
 */
export function DisruptionPanel() {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const failedLinkIds = useSimulationStore((state) => state.simulationState.failedLinkIds);
  const activeDisruptions = useSimulationStore((state) => state.simulationState.activeDisruptions);
  const demandByNodeKey = useSimulationStore((state) => state.simulationState.demandByNodeKey);
  const disableSatellite = useSimulationStore((state) => state.disableSatellite);
  const enableSatellite = useSimulationStore((state) => state.enableSatellite);
  const setSatellitePower = useSimulationStore((state) => state.setSatellitePower);
  const restoreSatellitePower = useSimulationStore((state) => state.restoreSatellitePower);
  const disableGroundStation = useSimulationStore((state) => state.disableGroundStation);
  const enableGroundStation = useSimulationStore((state) => state.enableGroundStation);
  const failCommunicationLink = useSimulationStore((state) => state.failCommunicationLink);
  const restoreCommunicationLink = useSimulationStore((state) => state.restoreCommunicationLink);
  const setDemand = useSimulationStore((state) => state.setDemand);
  const reset = useSimulationStore((state) => state.reset);
  const eventHistory = useSimulationStore((state) => state.simulationState.eventHistory);
  const highlightAffected = useInterfaceStore((state) => state.highlightAffected);
  const setHighlightAffected = useInterfaceStore((state) => state.setHighlightAffected);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const clearAnalysisVisuals = useInterfaceStore((state) => state.clearAnalysisVisuals);
  const notify = useFeedbackStore((state) => state.notify);

  const [selectedSatelliteId, setSelectedSatelliteId] = useState("");
  const [selectedStationId, setSelectedStationId] = useState("");
  const [selectedLinkId, setSelectedLinkId] = useState("");
  const [demandNodeKey, setDemandNodeKey] = useState("");
  const [demandInput, setDemandInput] = useState("");
  const [powerInput, setPowerInput] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [syncedSelectionKey, setSyncedSelectionKey] = useState<string | null>(null);

  // Selecting an object in the 3D scene or lists preselects the matching
  // disruption target, so the workflow starts from the user's selection.
  const selectionKey =
    selectedEntity === null ? null : `${selectedEntity.kind}:${selectedEntity.id}`;
  if (selectionKey !== syncedSelectionKey) {
    setSyncedSelectionKey(selectionKey);
    if (selectedEntity !== null) {
      if (selectedEntity.kind === "satellite" && satellites.some((entry) => entry.id === selectedEntity.id)) {
        setSelectedSatelliteId(selectedEntity.id);
      } else if (
        selectedEntity.kind === "ground-station" &&
        groundStations.some((entry) => entry.id === selectedEntity.id)
      ) {
        setSelectedStationId(selectedEntity.id);
      } else if (selectedEntity.kind === "communication-link") {
        setSelectedLinkId(selectedEntity.id);
      }
    }
  }

  const latestEvent = eventHistory.length > 0 ? eventHistory[eventHistory.length - 1]! : null;
  const satellite = satellites.find((entry) => entry.id === selectedSatelliteId) ?? satellites[0];
  const station = groundStations.find((entry) => entry.id === selectedStationId) ?? groundStations[0];

  const linkOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const link of links) ids.add(link.id);
    for (const id of failedLinkIds) ids.add(id);
    return [...ids].sort();
  }, [links, failedLinkIds]);
  const linkId = linkOptions.includes(selectedLinkId) ? selectedLinkId : (linkOptions[0] ?? "");
  const link = links.find((entry) => entry.id === linkId);
  const linkIsActive = link?.status === "active";
  const linkIsFailed = failedLinkIds.includes(linkId);

  const demandNodeOptions = useMemo(
    () => [
      ...satellites.map((entry) => ({
        key: nodeKey({ kind: "satellite", id: entry.id }),
        label: `${entry.name} · satellite`,
      })),
      ...groundStations.map((entry) => ({
        key: nodeKey({ kind: "ground-station", id: entry.id }),
        label: `${entry.name} · ground station`,
      })),
    ],
    [satellites, groundStations],
  );
  const activeDemandKey = demandNodeOptions.some((option) => option.key === demandNodeKey)
    ? demandNodeKey
    : (demandNodeOptions[0]?.key ?? "");
  const parsedDemand = demandInput.trim() === "" ? Number.NaN : Number(demandInput);
  const demandValid =
    Number.isFinite(parsedDemand) && parsedDemand >= 0 && parsedDemand <= MAX_NODE_DEMAND_MBPS;
  const parsedPower = powerInput.trim() === "" ? Number.NaN : Number(powerInput);
  const powerValid =
    satellite !== undefined &&
    Number.isFinite(parsedPower) &&
    parsedPower >= 0 &&
    parsedPower <= satellite.powerCapacityWh;

  const satelliteOffline = satellite?.status === "offline";
  const satellitePowerDepleted =
    satellite !== undefined &&
    activeDisruptions.some(
      (entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id,
    );
  const stationOffline = station?.status === "offline";

  const report = (outcome: SimulationEventOutcome, success: string, kind: "warning" | "success" | "info" = "warning"): void => {
    if (outcome.accepted) {
      setFeedback({ tone: "ok", message: success });
      notify({ kind, message: success, detail: "See Event history for direct effects and consequences." });
    } else {
      setFeedback({ tone: "error", message: `Rejected: ${outcome.reason}` });
      notify({ kind: "error", message: "Disruption event rejected.", detail: outcome.reason });
    }
  };

  return (
    <section
      className="border-b border-line px-4 py-4"
      aria-label="Disruption controls"
      data-explain-id="disruption-controls"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className={SECTION_LABEL_CLASS}>Disruption controls</h3>
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="inline-flex cursor-pointer items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-accent-strong"
        >
          <AlertTriangle aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
          {expanded ? "Hide" : "Show"}
          <ChevronDown
            aria-hidden="true"
            className={`h-3 w-3 transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {expanded ? (
        <div className="mt-3 space-y-3">
          <p className="text-[10px] leading-relaxed text-ink-faint">
            Workflow: select a target → configure or choose a disruption → apply it → inspect Event
            history and consequences below → restore or reset.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <ExplanationButton explanationId="cascading-failures" mode="chip" />
            <ExplanationButton explanationId="redundancy" mode="chip" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[10px] text-ink-muted">
            <input
              type="checkbox"
              checked={highlightAffected}
              onChange={(event) => setHighlightAffected(event.target.checked)}
              className="h-3.5 w-3.5 accent-sky-400"
            />
            Highlight infrastructure affected by the latest event
          </label>

          <div className="rounded-md border border-line/70 bg-void/30 p-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Satellite failure and power
            </div>
            <select
              aria-label="Disruption satellite target"
              value={satellite?.id ?? ""}
              onChange={(event) => setSelectedSatelliteId(event.target.value)}
              className={`${INPUT_CLASS} mt-1.5`}
              disabled={satellites.length === 0}
            >
              {satellites.length === 0 ? <option value="">No satellites</option> : null}
              {satellites.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} · {entry.status} · {entry.currentPowerWh.toFixed(0)} Wh
                </option>
              ))}
            </select>
            {satellite !== undefined ? (
              <p className="mt-1.5 text-[10px] text-ink-faint">
                {satellite.currentPowerWh.toFixed(1)} / {satellite.powerCapacityWh.toFixed(0)} Wh ·
                threshold {satellite.operationalPowerThresholdWh.toFixed(0)} Wh ·{" "}
                {satellitePowerDepleted ? "power-depleted" : satellite.status}
              </p>
            ) : null}
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-tutorial-id="disruption-disable-satellite"
                disabled={satellite === undefined || satelliteOffline}
                onClick={() => {
                  if (satellite === undefined) return;
                  report(
                    disableSatellite(satellite.id, "Satellite failure applied from the disruption panel."),
                    `${satellite.name} disabled.`,
                  );
                }}
                className={`${BUTTON_CLASS} border-danger/35 bg-danger/10 text-danger hover:bg-danger/15`}
              >
                Disable satellite
              </button>
              <button
                type="button"
                disabled={
                  satellite === undefined || !satelliteOffline || satellitePowerDepleted
                }
                onClick={() => {
                  if (satellite === undefined) return;
                  report(enableSatellite(satellite.id), `${satellite.name} restored.`, "success");
                }}
                className={`${BUTTON_CLASS} border-signal/35 bg-signal/10 text-signal hover:bg-signal/15`}
              >
                Restore satellite
              </button>
              <button
                type="button"
                disabled={satellite === undefined || satellitePowerDepleted}
                onClick={() => {
                  if (satellite === undefined) return;
                  report(
                    setSatellitePower(satellite.id, 0),
                    `${satellite.name} battery set to 0 Wh; power depletion processed.`,
                  );
                }}
                className={`${BUTTON_CLASS} border-danger/35 bg-danger/10 text-danger hover:bg-danger/15`}
              >
                Deplete power
              </button>
              <button
                type="button"
                disabled={satellite === undefined}
                onClick={() => {
                  if (satellite === undefined) return;
                  report(
                    restoreSatellitePower(satellite.id),
                    `${satellite.name} power restored to full capacity.`,
                    "success",
                  );
                }}
                className={`${BUTTON_CLASS} border-accent/35 bg-accent/10 text-accent-strong hover:bg-accent/15`}
              >
                Restore power
              </button>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <input
                aria-label="Satellite battery Wh"
                type="number"
                min={0}
                max={satellite?.powerCapacityWh ?? 0}
                step="1"
                value={powerInput}
                onChange={(event) => setPowerInput(event.target.value)}
                placeholder="Battery Wh"
                className={INPUT_CLASS}
              />
              <button
                type="button"
                disabled={!powerValid}
                onClick={() => {
                  if (satellite === undefined || !powerValid) return;
                  report(
                    setSatellitePower(satellite.id, parsedPower),
                    `${satellite.name} battery set to ${parsedPower.toFixed(1)} Wh.`,
                  );
                }}
                className={`${BUTTON_CLASS} shrink-0 border-line text-ink-muted hover:border-line-strong hover:text-ink`}
              >
                <Zap aria-hidden="true" className="mr-1 h-3 w-3" strokeWidth={1.75} />
                Set battery
              </button>
            </div>
            {powerInput.trim() !== "" && !powerValid ? (
              <p className="mt-1 text-[9px] text-danger">
                Enter a value between 0 and {satellite?.powerCapacityWh ?? 0} Wh.
              </p>
            ) : null}
          </div>

          <div className="rounded-md border border-line/70 bg-void/30 p-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Ground station outage
            </div>
            <select
              aria-label="Disruption ground station target"
              value={station?.id ?? ""}
              onChange={(event) => setSelectedStationId(event.target.value)}
              className={`${INPUT_CLASS} mt-1.5`}
              disabled={groundStations.length === 0}
            >
              {groundStations.length === 0 ? <option value="">No ground stations</option> : null}
              {groundStations.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} · {entry.status}
                </option>
              ))}
            </select>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={station === undefined || stationOffline}
                onClick={() => {
                  if (station === undefined) return;
                  report(
                    disableGroundStation(
                      station.id,
                      "Ground station outage applied from the disruption panel.",
                    ),
                    `${station.name} disabled.`,
                  );
                }}
                className={`${BUTTON_CLASS} border-danger/35 bg-danger/10 text-danger hover:bg-danger/15`}
              >
                Disable station
              </button>
              <button
                type="button"
                disabled={station === undefined || !stationOffline}
                onClick={() => {
                  if (station === undefined) return;
                  report(enableGroundStation(station.id), `${station.name} restored.`, "success");
                }}
                className={`${BUTTON_CLASS} border-signal/35 bg-signal/10 text-signal hover:bg-signal/15`}
              >
                Restore station
              </button>
            </div>
          </div>

          <div className="rounded-md border border-line/70 bg-void/30 p-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Communication link failure
            </div>
            <select
              aria-label="Disruption link target"
              value={linkId}
              onChange={(event) => setSelectedLinkId(event.target.value)}
              className={`${INPUT_CLASS} mt-1.5`}
              disabled={linkOptions.length === 0}
            >
              {linkOptions.length === 0 ? <option value="">No links</option> : null}
              {linkOptions.map((id) => (
                <option key={id} value={id}>
                  {id} · {failedLinkIds.includes(id) ? "failed" : "active"}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[10px] text-ink-faint">
              {link === undefined
                ? failedLinkIds.includes(linkId)
                  ? "Link is failed and not geometrically available. Restoring it will not create an active edge until visibility returns."
                  : "Select an active link."
                : `${link.type === "satellite-ground" ? "Satellite-ground" : "Inter-satellite"} · ${link.status}`}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!linkIsActive}
                onClick={() => {
                  report(
                    failCommunicationLink(
                      linkId,
                      "Communication link failure applied from the disruption panel.",
                    ),
                    `Link ${linkId} marked failed.`,
                    "warning",
                  );
                }}
                className={`${BUTTON_CLASS} border-danger/35 bg-danger/10 text-danger hover:bg-danger/15`}
              >
                Interrupt link
              </button>
              <button
                type="button"
                disabled={!linkIsFailed}
                onClick={() => {
                  report(restoreCommunicationLink(linkId), `Link ${linkId} restored.`, "success");
                }}
                className={`${BUTTON_CLASS} border-signal/35 bg-signal/10 text-signal hover:bg-signal/15`}
              >
                Restore link
              </button>
            </div>
          </div>

          <div className="rounded-md border border-line/70 bg-void/30 p-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Communication demand
            </div>
            <select
              aria-label="Demand node target"
              value={activeDemandKey}
              onChange={(event) => setDemandNodeKey(event.target.value)}
              className={`${INPUT_CLASS} mt-1.5`}
              disabled={demandNodeOptions.length === 0}
            >
              {demandNodeOptions.length === 0 ? <option value="">No nodes</option> : null}
              {demandNodeOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[10px] text-ink-faint">
              Current:{" "}
              {Object.prototype.hasOwnProperty.call(demandByNodeKey, activeDemandKey)
                ? `${(demandByNodeKey[activeDemandKey] ?? 0).toFixed(0)} Mbps`
                : "default link demand (120 sat-ground / 30 inter-sat)"}
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <input
                aria-label="Demand Mbps"
                type="number"
                min={0}
                max={MAX_NODE_DEMAND_MBPS}
                step="10"
                value={demandInput}
                onChange={(event) => setDemandInput(event.target.value)}
                placeholder="Demand Mbps"
                className={INPUT_CLASS}
              />
              <button
                type="button"
                disabled={!demandValid || activeDemandKey === ""}
                onClick={() => {
                  const separator = activeDemandKey.indexOf(":");
                  const kind = activeDemandKey.slice(0, separator);
                  const id = activeDemandKey.slice(separator + 1);
                  if ((kind !== "satellite" && kind !== "ground-station") || id.length === 0) return;
                  report(
                    setDemand({ kind, id }, parsedDemand),
                    `Demand applied: ${parsedDemand.toFixed(1)} Mbps on ${id}.`,
                    "info",
                  );
                }}
                className={`${BUTTON_CLASS} shrink-0 border-line text-ink-muted hover:border-line-strong hover:text-ink`}
              >
                Apply demand
              </button>
            </div>
            {demandInput.trim() !== "" && !demandValid ? (
              <p className="mt-1 text-[9px] text-danger">
                Enter demand from 0 to {MAX_NODE_DEMAND_MBPS.toLocaleString("en-US")} Mbps.
              </p>
            ) : null}
          </div>

          {feedback !== null ? (
            <p
              role={feedback.tone === "error" ? "alert" : "status"}
              className={`rounded border px-2 py-1.5 text-[10px] leading-relaxed ${
                feedback.tone === "error"
                  ? "border-danger/35 bg-danger/10 text-danger"
                  : "border-signal/30 bg-signal/10 text-signal"
              }`}
            >
              {feedback.message}
            </p>
          ) : null}

          {latestEvent !== null ? (
            <div className="cf-panel-inset p-2.5" aria-label="Latest change summary">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                  Latest change
                </span>
                <span
                  className={`cf-badge ${
                    latestEvent.source === "user"
                      ? "cf-badge-selected"
                      : latestEvent.source === "automatic"
                        ? "cf-badge-failed"
                        : "cf-badge-degraded"
                  }`}
                >
                  {latestEvent.source === "user"
                    ? "User-initiated"
                    : latestEvent.source === "automatic"
                      ? "Automatic consequence"
                      : "Scenario event"}
                </span>
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-muted">
                {latestEvent.description}
              </p>
              <p className="mt-1 font-mono text-[9px] text-ink-faint">
                {latestEvent.directEffects.length} direct {"effect" + (latestEvent.directEffects.length === 1 ? "" : "s")} ·{" "}
                {latestEvent.consequences.length} indirect {"consequence" + (latestEvent.consequences.length === 1 ? "" : "s")} ·{" "}
                {latestEvent.affectedLinkIds.length} affected link(s)
              </p>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line text-[11px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            Reset experiment
          </button>
          <p className="text-[10px] leading-relaxed text-ink-faint">
            Every control dispatches a typed simulation event. Failed links stay unavailable until
            restored. Disconnected nodes remain operational and appear as consequences, not as
            failed infrastructure. Blue tags mark user actions; amber/red tags mark scenario or
            automatic events.
          </p>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmReset}
        title="Reset experiment?"
        description="This restores the active scenario's initial infrastructure, clears all disruption events, and sets simulated time to T+00:00:00. It cannot be undone."
        confirmLabel="Reset experiment"
        onConfirm={() => {
          reset();
          selectEntity(null);
          clearAnalysisVisuals();
          setConfirmReset(false);
          setFeedback({ tone: "ok", message: "Experiment reset to its initial scenario state." });
          notify({ kind: "info", message: "Experiment reset to initial scenario state." });
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </section>
  );
}
