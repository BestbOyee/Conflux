"use client";

import { useEffect, useState } from "react";
import { FolderOpen, Save, SlidersHorizontal } from "lucide-react";
import { useSimulationClock } from "@/hooks/useSimulationClock";
import { formatElapsedSeconds, formatUtcTimestamp } from "@/lib/format/time";
import {
  configurationFromSavedScenario,
  savedScenarioFromSimulation,
} from "@/lib/storage/savedScenarioConfiguration";
import { cn } from "@/lib/utils/cn";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useScenarioStore } from "@/store/scenarioStore";
import { useSimulationStore } from "@/store/simulationStore";
import { SimulationControls } from "./SimulationControls";

/**
 * Compact Simulation top bar: current simulation name and status, save/load
 * controls, simulation time, pause/resume/step/reset, speed, and the tool
 * panel toggle. All actions call existing store actions.
 */
export function SimulationTopBar({
  toolPanelOpen,
  onToggleTools,
}: {
  toolPanelOpen: boolean;
  onToggleTools: () => void;
}) {
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const simulationState = useSimulationStore((state) => state.simulationState);
  const clockState = useSimulationClock();
  const loadWorkingScenario = useSimulationStore((state) => state.loadWorkingScenario);
  const isWorkingScenarioActive = useSimulationStore((state) => state.isWorkingScenarioActive);
  const savedScenarios = useScenarioStore((state) => state.savedScenarios);
  const saveScenario = useScenarioStore((state) => state.saveScenario);
  const refreshSavedScenarios = useScenarioStore((state) => state.refreshSavedScenarios);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const clearAnalysisVisuals = useInterfaceStore((state) => state.clearAnalysisVisuals);
  const notify = useFeedbackStore((state) => state.notify);
  const [loadSelection, setLoadSelection] = useState("");

  useEffect(() => {
    refreshSavedScenarios();
  }, [refreshSavedScenarios]);

  const statusLabel = clockState.running
    ? "Running"
    : clockState.timeSeconds > 0
      ? "Paused"
      : "Standby";

  const handleSave = (): void => {
    const saved = savedScenarioFromSimulation({
      scenario: activeScenario,
      state: simulationState,
      epochUnixSeconds: clockState.epochUnixSeconds,
      fixedStepSeconds: clockState.fixedStepSeconds,
    });
    if (!saveScenario(saved)) {
      notify({
        kind: "error",
        message: "Simulation could not be saved.",
        detail: "Browser storage is unavailable or rejected the write.",
      });
      return;
    }
    notify({
      kind: "success",
      message: `Saved "${saved.name}".`,
      detail: "Initial definitions were saved to this browser. Existing scenarios and designs are unchanged.",
    });
  };

  const handleLoad = (savedId: string): void => {
    setLoadSelection("");
    const saved = savedScenarios.find((entry) => entry.id === savedId);
    if (saved === undefined) return;
    if (
      isWorkingScenarioActive() &&
      typeof window !== "undefined" &&
      !window.confirm(
        `Load saved scenario "${saved.name}"? The current working scenario and its edits will be replaced.`,
      )
    ) {
      return;
    }
    loadWorkingScenario(configurationFromSavedScenario(saved), saved.name);
    selectEntity(null);
    clearAnalysisVisuals();
    notify({
      kind: "info",
      message: `Loaded saved scenario "${saved.name}".`,
      detail: "The saved scenario opened as a separate working scenario. Time reset to T+00:00:00.",
    });
  };

  return (
    <div
      data-tutorial-id="simulation-top-bar"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-panel/70 px-3 py-1.5 sm:px-4"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="truncate text-[11px] font-semibold text-ink" title={activeScenario.name}>
          {activeScenario.name}
        </span>
        <span
          className={cn(
            "cf-badge",
            clockState.running
              ? "cf-badge-operational"
              : clockState.timeSeconds > 0
                ? "cf-badge-degraded"
                : "cf-badge-inactive",
          )}
        >
          {statusLabel}
        </span>
        {isWorkingScenarioActive() ? <span className="cf-badge cf-badge-selected">Working</span> : null}
      </div>

      <SimulationControls />

      <div
        className="hidden items-center gap-2 font-mono text-[10px] tabular-nums text-ink-faint md:flex"
        title={`Clock epoch ${formatUtcTimestamp(clockState.epochUnixSeconds)} · fixed step ${clockState.fixedStepSeconds} s`}
      >
        <span>{formatElapsedSeconds(clockState.timeSeconds)}</span>
        <span aria-hidden="true">·</span>
        <span>{formatUtcTimestamp(clockState.epochUnixSeconds + clockState.timeSeconds)}</span>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleSave}
          className="cf-btn h-8 px-2.5 text-[10px]"
          title="Save the current simulation definitions to this browser"
        >
          <Save aria-hidden="true" className="h-3.5 w-3.5" />
          Save
        </button>
        <label className="relative inline-flex items-center">
          <FolderOpen
            aria-hidden="true"
            className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-ink-faint"
          />
          <select
            aria-label="Load saved scenario"
            value={loadSelection}
            onChange={(event) => handleLoad(event.target.value)}
            disabled={savedScenarios.length === 0}
            title={
              savedScenarios.length === 0
                ? "No saved scenarios yet. Use Save first."
                : "Load a saved scenario as a working scenario"
            }
            className="cf-input h-8 max-w-[160px] cursor-pointer pl-7 text-[10px] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="">
              {savedScenarios.length === 0 ? "No saved" : `Load saved (${savedScenarios.length})`}
            </option>
            {savedScenarios.map((scenario) => (
              <option key={scenario.id} value={scenario.id}>
                {scenario.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={onToggleTools}
          aria-expanded={toolPanelOpen}
          aria-controls="simulation-tool-panel"
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[10px] font-medium transition-colors",
            toolPanelOpen
              ? "border-accent/50 bg-accent/15 text-accent-strong"
              : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
          )}
          title="Layers, scenario controls, disruptions, and settings"
        >
          <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
          Tools
        </button>
      </div>
    </div>
  );
}
