"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  FlaskConical,
  Layers,
  Orbit,
  Play,
  RotateCcw,
  Satellite,
  Save,
  Target,
  Trash2,
} from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { LayerControls } from "@/components/simulation/LayerControls";
import { useDesignEvaluation } from "@/hooks/useDesignEvaluation";
import { useDesignOptimization } from "@/hooks/useDesignOptimization";
import {
  addDesignGroundStation,
  createBlankDesign,
  createDesignFromScenario,
  designFingerprint,
  designToConfiguration,
  isDesignDirty,
} from "@/lib/simulation/design/designConfig";
import { getDesignChallenge } from "@/lib/simulation/design/designChallenges";
import { createGlobalGroundNetworkScenario } from "@/lib/scenarios/globalGroundNetwork";
import { useDesignStore } from "@/store/designStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { formatUtcTimestamp } from "@/lib/format/time";
import type {
  DesignChallengeId,
  DesignEvaluationReport,
  DesignOptimizationResult,
  DesignOptimizationSettings,
  EngineeringDesign,
} from "@/types/design";
import type { DesignSceneSelection } from "./DesignScene";
import { EvaluateCompareStage } from "./EvaluateCompareStage";
import { InfrastructureStage } from "./InfrastructureStage";
import { ObjectivesStage } from "./ObjectivesStage";
import { OrbitalNetworkStage } from "./OrbitalNetworkStage";
import { SimulateStage } from "./SimulateStage";
import { Badge } from "./ui";
import { cn } from "@/lib/utils/cn";

const DesignScene = dynamic(() => import("./DesignScene").then((module) => module.default), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#03060c] text-[10px] text-ink-faint">
      Loading 3D design preview…
    </div>
  ),
});

type StageId = "objectives" | "build" | "orbital" | "simulate" | "evaluate";

const STAGES: readonly {
  id: StageId;
  index: number;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof Target;
}[] = [
  {
    id: "objectives",
    index: 1,
    label: "Define Objectives",
    shortLabel: "Objectives",
    description: "Name the design, choose an engineering objective, budget, constraints, targets, and challenges.",
    icon: Target,
  },
  {
    id: "build",
    index: 2,
    label: "Build Infrastructure",
    shortLabel: "Build",
    description: "Add, remove, duplicate, and configure satellites and ground stations, including interactive geographic placement.",
    icon: Satellite,
  },
  {
    id: "orbital",
    index: 3,
    label: "Orbital & Network",
    shortLabel: "Orbital & Network",
    description: "Configure circular orbital parameters, presets, plane distribution, inter-satellite links, and network update interval.",
    icon: Orbit,
  },
  {
    id: "simulate",
    index: 4,
    label: "Simulate & Test",
    shortLabel: "Simulate & Test",
    description: "Validate the configuration, choose disruption tests, evaluate in an isolated engine, and run the heuristic optimizer.",
    icon: FlaskConical,
  },
  {
    id: "evaluate",
    index: 5,
    label: "Evaluate & Compare",
    shortLabel: "Evaluate & Compare",
    description: "Inspect the measured engineering report, save it, and compare saved designs under equivalent conditions.",
    icon: FileText,
  },
];

function baselineForDesign(design: EngineeringDesign): EngineeringDesign {
  if (design.baseScenarioId === null) {
    return createBlankDesign({ id: "baseline-blank", name: "Blank baseline" });
  }
  if (design.challengeId !== null) {
    return getDesignChallenge(design.challengeId).createInitialDesign();
  }
  return createDesignFromScenario(createGlobalGroundNetworkScenario(), {
    id: "baseline-global",
    name: "Global Ground Network baseline",
  });
}

function useOptionalRouter(): ReturnType<typeof useRouter> | null {
  try {
    // Design Laboratory can be rendered in isolation without a Next.js app router (component tests).
    return useRouter();
  } catch {
    return null;
  }
}

export function DesignLaboratory() {
  const router = useOptionalRouter();
  const notify = useFeedbackStore((state) => state.notify);
  const designs = useDesignStore((state) => state.designs);
  const reports = useDesignStore((state) => state.reports);
  const currentDesign = useDesignStore((state) => state.currentDesign);
  const savedFingerprint = useDesignStore((state) => state.savedFingerprint);
  const evaluationReport = useDesignStore((state) => state.evaluationReport);
  const proposedOptimization = useDesignStore((state) => state.proposedOptimization);

  const [stage, setStage] = useState<StageId>("objectives");
  const [selection, setSelection] = useState<DesignSceneSelection | null>(null);
  const [placementMode, setPlacementMode] = useState(false);
  const [previewTimeSeconds, setPreviewTimeSeconds] = useState(0);
  const [sceneCollapsed, setSceneCollapsed] = useState(false);
  const sceneRef = useRef<HTMLDivElement | null>(null);

  const evaluation = useDesignEvaluation();
  const optimizer = useDesignOptimization();

  useEffect(() => {
    useDesignStore.getState().refresh();
    if (useDesignStore.getState().currentDesign === null) {
      useDesignStore.getState().startFromBaseline();
    }
  }, []);

  const activeSelection = useMemo<DesignSceneSelection | null>(() => {
    if (selection === null || currentDesign === null) return null;
    const exists =
      selection.kind === "satellite"
        ? currentDesign.satellites.some((entry) => entry.id === selection.id)
        : currentDesign.groundStations.some((entry) => entry.id === selection.id);
    return exists ? selection : null;
  }, [selection, currentDesign]);

  useEffect(() => {
    if (!placementMode) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setPlacementMode(false);
        notify({ kind: "info", message: "Globe placement cancelled." });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [placementMode, notify]);

  const dirty = currentDesign !== null && isDesignDirty(currentDesign, savedFingerprint);
  const fingerprint = useMemo(
    () => (currentDesign !== null ? designFingerprint(currentDesign) : ""),
    [currentDesign],
  );
  const reportIsCurrent = useMemo(
    () =>
      evaluationReport !== null &&
      currentDesign !== null &&
      evaluationReport.designId === currentDesign.id &&
      evaluationReport.fingerprint === fingerprint,
    [evaluationReport, currentDesign, fingerprint],
  );
  const baselineDesign = useMemo(
    () => (currentDesign !== null ? baselineForDesign(currentDesign) : null),
    [currentDesign],
  );
  const savedCurrent = useMemo(
    () => designs.find((entry) => entry.id === currentDesign?.id) ?? null,
    [designs, currentDesign],
  );

  const confirmDiscard = useCallback(
    (action: string): boolean => {
      if (!dirty) return true;
      if (typeof window === "undefined") return false;
      return window.confirm(
        `You have unsaved changes to "${currentDesign?.name ?? "this design"}". ${action} will discard those unsaved draft changes. Continue?`,
      );
    },
    [dirty, currentDesign?.name],
  );

  const notifyError = useCallback(
    (message: string, detail: string) => {
      notify({ kind: "error", message, detail });
    },
    [notify],
  );

  const handleSave = (): void => {
    const saved = useDesignStore.getState().saveCurrentDesign();
    if (saved) {
      notify({ kind: "success", message: "Design saved.", detail: "Saved designs and reports are stored separately from the active simulation in this browser." });
    } else {
      notifyError("Design could not be saved.", "Browser storage is unavailable or rejected the write.");
    }
  };

  const handleDuplicate = (): void => {
    const copy = useDesignStore.getState().duplicateCurrentDesign();
    if (copy === null) return;
    setSelection(null);
    setPreviewTimeSeconds(0);
    setStage("objectives");
    notify({
      kind: "info",
      message: `Duplicated as "${copy.name}".`,
      detail: "The copy is an unsaved draft with a new id. Evaluate and save it to compare alternatives.",
    });
  };

  const handleResetBaseline = (): void => {
    if (currentDesign === null) return;
    if (!confirmDiscard("Resetting to baseline")) return;
    const ok = useDesignStore.getState().resetToBaseline();
    if (!ok) return;
    setSelection(null);
    setPlacementMode(false);
    setPreviewTimeSeconds(0);
    setStage("objectives");
    notify({
      kind: "info",
      message: "Draft reset to baseline.",
      detail: currentDesign.challengeId !== null
        ? "Challenge starting conditions, budget, constraints, objectives, disruptions, and infrastructure were restored in the draft."
        : "Baseline infrastructure was restored; your budget, constraints, objectives, disruptions, and evaluation settings were preserved. Saved versions were not overwritten.",
    });
  };

  const handleNewBaseline = (): void => {
    if (!confirmDiscard("Starting a new baseline design")) return;
    const design = useDesignStore.getState().startFromBaseline();
    setSelection(null);
    setPlacementMode(false);
    setPreviewTimeSeconds(0);
    setStage("objectives");
    notify({ kind: "info", message: `Started ${design.name}.`, detail: "New draft created with the Global Ground Network baseline; it is unsaved until you save." });
  };

  const handleNewBlank = (): void => {
    if (!confirmDiscard("Starting a new blank design")) return;
    useDesignStore.getState().startBlank();
    setSelection(null);
    setPlacementMode(false);
    setPreviewTimeSeconds(0);
    setStage("objectives");
    notify({ kind: "info", message: "Started a blank design draft." });
  };

  const handleOpenDesign = (id: string): void => {
    if (id === "" || id === currentDesign?.id) return;
    if (!confirmDiscard("Opening another saved design")) return;
    const opened = useDesignStore.getState().openDesign(id);
    if (!opened) {
      notifyError("Design could not be opened.", "The saved design was not found in storage.");
      return;
    }
    setSelection(null);
    setPlacementMode(false);
    setPreviewTimeSeconds(0);
    setStage("objectives");
  };

  const handleOperateSaved = (): void => {
    const target = savedCurrent;
    if (target === null) return;
    const config = designToConfiguration(target);
    const simulation = useSimulationStore.getState();
    simulation.loadWorkingScenario(config, `Operated design: ${target.name}`);
    useInterfaceStore.getState().selectEntity(null);
    useInterfaceStore.getState().clearAnalysisVisuals();
    if (router !== null) router.push("/operations");
    notify({
      kind: "info",
      message: `Operating saved design "${target.name}".`,
      detail:
        "Loaded into an isolated working scenario for Operations Control. The saved design and its reports are unchanged; operational edits never overwrite saved designs.",
    });
  };

  const handleDeleteSaved = (): void => {
    const target = savedCurrent;
    if (target === null) return;
    if (typeof window !== "undefined" && !window.confirm(`Delete saved design "${target.name}" and its saved reports? This cannot be undone.`)) {
      return;
    }
    const removed = useDesignStore.getState().deleteDesign(target.id);
    if (!removed) {
      notifyError("Design could not be deleted.", "Storage rejected the request.");
      return;
    }
    setSelection(null);
    setPlacementMode(false);
    setStage("objectives");
    notify({ kind: "info", message: `Deleted saved design "${target.name}".` });
  };

  const handleStartChallenge = (challengeId: DesignChallengeId): void => {
    if (!confirmDiscard("Starting a challenge")) return;
    const design = useDesignStore.getState().startChallenge(challengeId);
    setSelection(null);
    setPlacementMode(false);
    setPreviewTimeSeconds(0);
    setStage("objectives");
    notify({
      kind: "info",
      message: `Started ${design.name}.`,
      detail: "The draft now uses this challenge's starting conditions. Read the objective, constraints, and criteria, then evaluate to check completion.",
    });
  };

  const handleRunEvaluation = (): void => {
    const snapshot = useDesignStore.getState().currentDesign;
    if (snapshot === null) return;
    if (placementMode) setPlacementMode(false);
    evaluation.run(snapshot, {
      onResult: (report: DesignEvaluationReport) => {
        useDesignStore.getState().setEvaluationReport(report);
        setStage("evaluate");
        if (report.valid) {
          notify({
            kind: "success",
            message: "Evaluation complete.",
            detail: `Measured cost ${report.cost.totalCost.toFixed(0)} units, ${report.constraintViolations.length} constraint violation(s). The active simulation was not changed.`,
          });
        } else {
          notify({
            kind: "warning",
            message: "Invalid design report produced.",
            detail: report.constraintViolations.join(" ") || "Fix validation issues and evaluate again.",
          });
        }
      },
      onError: (message) => {
        notifyError("Evaluation failed.", message);
      },
    });
  };

  const handleRunOptimization = (settings: Partial<DesignOptimizationSettings>): void => {
    const snapshot = useDesignStore.getState().currentDesign;
    if (snapshot === null) return;
    optimizer.run(snapshot, settings, {
      onResult: (result: DesignOptimizationResult) => {
        useDesignStore.getState().setProposedOptimization(result);
        if (result.bestDesign !== null) {
          notify({
            kind: "info",
            message: "Optimization proposal ready.",
            detail: "Best-found configuration is shown as a proposal and in violet in the 3D preview. Your draft has not been changed; review and Accept or Reject.",
          });
        } else {
          notify({
            kind: "warning",
            message: "No feasible configuration found.",
            detail: "The optimizer respected your constraints and limits; see the proposal panel for reasons. Your draft was not changed.",
          });
        }
      },
      onError: (message) => notifyError("Optimization failed.", message),
    });
  };

  const handleApplyProposal = (): void => {
    const applied = useDesignStore.getState().acceptOptimizationProposal();
    if (applied) {
      setSelection(null);
      setStage("simulate");
      notify({
        kind: "success",
        message: "Optimization proposal applied to the draft.",
        detail: "The design is now an unsaved draft change. Run evaluation again and save when you are satisfied.",
      });
    } else {
      notifyError(
        "Proposal could not be applied.",
        "The draft changed after the optimization started (or no feasible proposal exists), so the proposal is stale or invalid. Run optimization again.",
      );
    }
  };

  const handleRejectProposal = (): void => {
    useDesignStore.getState().rejectOptimizationProposal();
    notify({ kind: "info", message: "Optimization proposal dismissed." });
  };

  const handleSaveReport = (): void => {
    const saved = useDesignStore.getState().saveEvaluationReport();
    if (saved !== null) {
      notify({
        kind: "success",
        message: "Report saved.",
        detail: "Saved reports are stored separately and can be compared in Stage 5.",
      });
    } else {
      notifyError("Report could not be saved.", "Evaluate a current design first, or browser storage rejected the write.");
    }
  };

  const handleRemoveSavedReport = (id: string): void => {
    if (typeof window !== "undefined" && !window.confirm("Delete this saved report? The design and other reports are unaffected.")) {
      return;
    }
    if (useDesignStore.getState().removeSavedReport(id)) {
      notify({ kind: "info", message: "Saved report deleted." });
    }
  };

  const handleSelectFromScene = (next: DesignSceneSelection | null): void => {
    setSelection(next);
    if (next !== null && stage !== "build" && stage !== "orbital") {
      setStage("build");
    }
  };

  const handlePlaceGroundStation = (latitudeDeg: number, longitudeDeg: number): void => {
    const current = useDesignStore.getState().currentDesign;
    if (current === null) return;
    try {
      const result = addDesignGroundStation(current, { latitudeDeg, longitudeDeg });
      useDesignStore.getState().updateCurrentDesign(() => result.design);
      setSelection({ kind: "ground-station", id: result.station.id });
      setPlacementMode(false);
      setStage("build");
      notify({
        kind: "success",
        message: `Placed ${result.station.name} at ${latitudeDeg.toFixed(2)}°, ${longitudeDeg.toFixed(2)}°.`,
        detail: "The new station is marked Added and remains an unsaved draft change until you save.",
      });
    } catch (error) {
      notifyError("Could not place ground station.", error instanceof Error ? error.message : String(error));
    }
  };

  const currentStageIndex = STAGES.findIndex((entry) => entry.id === stage);
  const goPrevious = (): void => {
    const previous = STAGES[currentStageIndex - 1];
    if (previous !== undefined) setStage(previous.id);
  };
  const goNext = (): void => {
    const next = STAGES[currentStageIndex + 1];
    if (next !== undefined) setStage(next.id);
  };

  const scenePanel =
    currentDesign !== null && baselineDesign !== null ? (
      <div
        ref={sceneRef}
        className="rounded-lg border border-line bg-panel/50 p-2 lg:sticky lg:top-3"
        data-explain-id="design-scene-panel"
      >
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink">
              <Orbit aria-hidden="true" className="h-3.5 w-3.5 text-accent" /> 3D design preview
            </span>
            <ExplanationButton explanationId="design-scene" mode="chip" />
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSceneCollapsed((value) => !value)}
              className="cf-btn h-7 text-[9px]"
              aria-expanded={!sceneCollapsed}
            >
              {sceneCollapsed ? "Show preview" : "Hide preview"}
            </button>
            <LayerControls />
          </div>
        </div>
        {!sceneCollapsed ? (
          <>
            <div className="relative h-[280px] overflow-hidden rounded-md border border-line/70 bg-[#03060c] sm:h-[330px] lg:h-[430px]">
              <DesignScene
                design={currentDesign}
                baselineDesign={baselineDesign}
                proposedDesign={proposedOptimization?.bestDesign ?? null}
                previewTimeSeconds={previewTimeSeconds}
                selected={activeSelection}
                onSelect={handleSelectFromScene}
                placementMode={placementMode}
                onPlaceGroundStation={handlePlaceGroundStation}
              />
              {placementMode ? (
                <div className="pointer-events-none absolute inset-x-2 top-2 rounded border border-accent/45 bg-abyss/90 px-2 py-1.5 text-center text-[9px] text-accent-strong backdrop-blur">
                  Click the globe to place a new ground station · Esc cancels
                </div>
              ) : null}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-ink-faint">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-400" /> Existing</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#22c55e]" /> Added</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#f59e0b]" /> Modified</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-[#c084fc] bg-transparent" /> Proposed (not applied)</span>
            </div>
            <div className="mt-1.5 grid gap-1.5">
              <label className="flex items-center gap-2 text-[9px] text-ink-muted">
                <span className="shrink-0 font-medium">Preview time</span>
                <input
                  type="range"
                  min={0}
                  max={1800}
                  step={30}
                  value={Math.min(1800, previewTimeSeconds)}
                  onChange={(event) => setPreviewTimeSeconds(Number(event.target.value))}
                  className="min-w-0 flex-1 cursor-pointer accent-sky-400"
                  aria-label="Design preview simulation time in seconds"
                />
                <span className="w-12 shrink-0 text-right font-mono text-ink">T+{previewTimeSeconds}s</span>
              </label>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[9px] text-ink-faint">
                <span className="font-mono">
                  {formatUtcTimestamp(currentDesign.epochUnixSeconds + previewTimeSeconds)} · epoch + {previewTimeSeconds}s
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewTimeSeconds(0)}
                  className="cursor-pointer text-[9px] text-accent-strong underline decoration-dotted underline-offset-2"
                >
                  Back to epoch
                </button>
              </div>
            </div>
            <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
              Positions come from the circular orbital propagator at the selected preview time; active links come from the real network model using this draft. Layer toggles change presentation only. Select a satellite or station marker to inspect and edit it. Unsaved draft changes are marked in the panels; the active simulation is never touched.
            </p>
            {(proposedOptimization !== null || dirty) ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {dirty ? <Badge tone="warn">Unsaved draft</Badge> : null}
                {proposedOptimization?.bestDesign != null ? <Badge tone="proposed">Optimizer preview</Badge> : null}
                {reportIsCurrent ? <Badge tone="good">Evaluation current</Badge> : evaluationReport !== null ? <Badge tone="warn">Evaluation stale</Badge> : null}
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-[9px] text-ink-faint">Preview hidden. Use Show preview to view actual positions, links, and coverage for this draft.</p>
        )}
      </div>
    ) : null;

  return (
    <div className="h-full overflow-y-auto" data-explain-id="design-workspace">
      <div className="mx-auto w-full max-w-[1500px] px-3 pb-16 pt-4 sm:px-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-ink">Engineering Design Laboratory</h1>
              <ExplanationButton explanationId="design-workspace" mode="chip" />
            </div>
            <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-ink-muted">
              Design your own space infrastructure, evaluate it with the real orbital, network, resilience, and disruption engines in isolated simulations, optimize it with a constraint-aware heuristic, test failures, and compare alternatives. Costs are illustrative relative units; no design is changed silently.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {currentDesign !== null ? (
              <>
                {dirty ? <Badge tone="warn">Unsaved changes</Badge> : <Badge tone="good">Saved</Badge>}
                <button type="button" onClick={handleSave} className="cf-btn cf-btn-primary h-8 text-[10px]" data-explain-id="design-save-button">
                  <Save aria-hidden="true" className="h-3.5 w-3.5" /> Save design
                </button>
                <button type="button" onClick={handleDuplicate} className="cf-btn h-8 text-[10px]" data-explain-id="design-duplicate-button">
                  <Copy aria-hidden="true" className="h-3.5 w-3.5" /> Duplicate
                </button>
                <button type="button" onClick={handleResetBaseline} className="cf-btn h-8 text-[10px]" data-explain-id="design-reset-button">
                  <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" /> Reset to baseline
                </button>
              </>
            ) : null}
          </div>
        </header>

        <section className="mt-3 rounded-lg border border-line bg-panel/45 p-2.5" aria-label="Design library" data-explain-id="design-library">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[190px] flex-1">
              <span className="cf-section-label">Saved designs ({designs.length})</span>
              <select
                aria-label="Saved designs"
                value={savedCurrent !== null ? savedCurrent.id : ""}
                onChange={(event) => handleOpenDesign(event.target.value)}
                className="cf-input mt-1 h-8 w-full text-[11px]"
              >
                {savedCurrent === null ? <option value="">Current draft (not saved yet)</option> : null}
                {designs.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} · {entry.satellites.length} sat · {entry.groundStations.length} GS · {entry.updatedAtIso.replace("T", " ").slice(0, 16)}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={handleNewBaseline} className="cf-btn h-8 text-[10px]">
              New baseline
            </button>
            <button type="button" onClick={handleNewBlank} className="cf-btn h-8 text-[10px]">
              New blank
            </button>
            <button type="button" onClick={handleDeleteSaved} disabled={savedCurrent === null} className="cf-btn cf-btn-danger h-8 text-[10px]">
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Delete saved
            </button>
            <button
              type="button"
              onClick={handleOperateSaved}
              disabled={savedCurrent === null}
              className="cf-btn cf-btn-primary h-8 text-[10px] disabled:cursor-not-allowed disabled:opacity-50"
              title="Load the saved design into Operations Control without overwriting saved data"
            >
              <Play aria-hidden="true" className="h-3.5 w-3.5" /> Operate saved design
            </button>
            <span className="self-center text-[9px] text-ink-faint">
              {reports.length} saved report{reports.length === 1 ? "" : "s"}
            </span>
          </div>
          {currentDesign !== null ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-ink-faint">
              <span>Draft id: <span className="font-mono text-ink-muted">{currentDesign.id}</span></span>
              <span>{dirty ? "Unsaved edits are kept only in this working draft until Save design." : "Draft matches the saved version."}</span>
              {currentDesign.challengeId !== null ? (
                <span className="text-accent-strong">Challenge: {getDesignChallenge(currentDesign.challengeId).shortName}</span>
              ) : null}
              {evaluationReport !== null ? (
                <span className={reportIsCurrent ? "text-signal" : "text-warn"}>
                  {reportIsCurrent ? "Evaluation report matches this draft." : "Evaluation report is from an earlier draft version."}
                </span>
              ) : (
                <span>No evaluation yet.</span>
              )}
            </div>
          ) : null}
        </section>

        {currentDesign === null ? (
          <section className="mt-4 rounded-lg border border-line bg-panel/40 p-6 text-center">
            <h2 className="text-[14px] font-semibold text-ink">No design is open</h2>
            <p className="mx-auto mt-1 max-w-xl text-[11px] leading-relaxed text-ink-muted">
              Start from the Global Ground Network baseline, begin with a blank design, or pick one of the four engineering challenges. Saved designs remain available in the library above.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={handleNewBaseline} className="cf-btn cf-btn-primary h-8 text-[10px]">Start from baseline</button>
              <button type="button" onClick={handleNewBlank} className="cf-btn h-8 text-[10px]">Create blank design</button>
            </div>
          </section>
        ) : (
          <>
            <div className="mt-3 flex flex-col-reverse gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(330px,42%)] lg:items-start">
              <div className="min-w-0 space-y-3">
                <nav
                  aria-label="Engineering design stages"
                  className="sticky top-0 z-10 -mx-3 border-y border-line bg-abyss/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5 lg:mx-0 lg:rounded-lg lg:border lg:px-2"
                  data-explain-id="design-stage-navigation"
                >
                  <ol className="flex gap-1 overflow-x-auto">
                    {STAGES.map((entry) => {
                      const Icon = entry.icon;
                      const active = stage === entry.id;
                      return (
                        <li key={entry.id} className="shrink-0">
                          <button
                            type="button"
                            aria-current={active ? "step" : undefined}
                            onClick={() => setStage(entry.id)}
                            className={cn(
                              "inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-[10px] transition-colors",
                              active
                                ? "border-accent/50 bg-accent/[0.11] font-medium text-accent-strong"
                                : "border-transparent text-ink-muted hover:bg-white/[0.04] hover:text-ink",
                            )}
                            title={entry.description}
                          >
                            <span className={cn("inline-flex h-4 w-4 items-center justify-center rounded-full border text-[8px] font-semibold", active ? "border-accent/60 text-accent-strong" : "border-line text-ink-faint")}>
                              {entry.index}
                            </span>
                            <Icon aria-hidden="true" className="h-3 w-3" />
                            <span className="sm:hidden">{entry.shortLabel}</span>
                            <span className="hidden sm:inline">{entry.label}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </nav>

                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[13px] font-semibold text-ink">
                      Stage {STAGES[currentStageIndex]?.index}: {STAGES[currentStageIndex]?.label}
                    </h2>
                    <p className="mt-0.5 max-w-3xl text-[10px] leading-relaxed text-ink-faint">
                      {STAGES[currentStageIndex]?.description} Stages are not locked: move freely between earlier and later stages and edit your design at any time.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setStage("evaluate")} className="cf-btn h-7 text-[10px]">
                      <FileText aria-hidden="true" className="h-3 w-3" /> Compare / reports
                    </button>
                    <button type="button" onClick={handleRunEvaluation} disabled={evaluation.state.running} className="cf-btn cf-btn-primary h-7 text-[10px]">
                      <Play aria-hidden="true" className="h-3 w-3" /> Evaluate
                    </button>
                  </div>
                </div>

                {evaluation.state.running ? (
                  <div className="rounded-lg border border-accent/30 bg-accent/[0.05] px-3 py-2" role="status" aria-live="polite">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10px] text-accent-strong">
                        <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 animate-pulse" />
                        Evaluating in isolated engine: {evaluation.state.label || "starting"} ({evaluation.state.stage || "validate"})
                      </div>
                      <button type="button" onClick={evaluation.cancel} className="cf-btn cf-btn-danger h-7 text-[9px]">
                        Cancel evaluation
                      </button>
                    </div>
                  </div>
                ) : null}

                {stage === "objectives" ? (
                  <ObjectivesStage design={currentDesign} onStartChallenge={handleStartChallenge} />
                ) : null}
                {stage === "build" ? (
                  <InfrastructureStage
                    design={currentDesign}
                    baselineDesign={baselineDesign ?? currentDesign}
                    selected={activeSelection}
                    onSelect={setSelection}
                    onConfigureOrbit={(satelliteId) => {
                      setSelection({ kind: "satellite", id: satelliteId });
                      setStage("orbital");
                    }}
                    placementMode={placementMode}
                    onStartGlobePlacement={() => {
                      setPlacementMode(true);
                      setSceneCollapsed(false);
                      setStage("build");
                      sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                    }}
                    onCancelGlobePlacement={() => {
                      setPlacementMode(false);
                      notify({ kind: "info", message: "Globe placement cancelled." });
                    }}
                  />
                ) : null}
                {stage === "orbital" ? (
                  <OrbitalNetworkStage design={currentDesign} selected={activeSelection} onSelect={setSelection} />
                ) : null}
                {stage === "simulate" ? (
                  <SimulateStage
                    design={currentDesign}
                    designFingerprint={fingerprint}
                    evaluationState={evaluation.state}
                    onRunEvaluation={handleRunEvaluation}
                    onCancelEvaluation={evaluation.cancel}
                    report={evaluationReport}
                    reportIsCurrent={reportIsCurrent}
                    optimizationState={optimizer.state}
                    onRunOptimization={handleRunOptimization}
                    onCancelOptimization={optimizer.cancel}
                    proposal={proposedOptimization}
                    onApplyProposal={handleApplyProposal}
                    onRejectProposal={handleRejectProposal}
                    onOpenReport={() => setStage("evaluate")}
                  />
                ) : null}
                {stage === "evaluate" ? (
                  <EvaluateCompareStage
                    designName={currentDesign.name}
                    report={evaluationReport}
                    reportIsCurrent={reportIsCurrent}
                    onRunEvaluation={handleRunEvaluation}
                    onSaveReport={handleSaveReport}
                    savedReports={reports}
                    onRemoveSavedReport={handleRemoveSavedReport}
                  />
                ) : null}

                <div className="flex items-center justify-between gap-2 border-t border-line/60 pt-2.5">
                  <button type="button" onClick={goPrevious} disabled={currentStageIndex <= 0} className="cf-btn h-8 text-[10px]">
                    <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" /> Previous stage
                  </button>
                  <span className="text-[9px] text-ink-faint">
                    Stage {currentStageIndex + 1} of {STAGES.length} · {dirty ? "unsaved draft" : "saved draft"}
                  </span>
                  <button type="button" onClick={goNext} disabled={currentStageIndex >= STAGES.length - 1} className="cf-btn h-8 text-[10px]">
                    Next stage <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {scenePanel}
            </div>

            <footer className="mt-8 border-t border-line/70 pt-3 text-[9px] leading-relaxed text-ink-faint">
              <div className="flex items-start gap-1.5">
                <Layers aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
                <p>
                  Design ratings, costs, and optimization results are simplified engineering-model outputs. Costs are illustrative relative units; coverage uses a sampled geographic grid; circular orbits only (eccentricity 0); disruption targets are deterministic; the optimizer reports the best feasible candidate found, not a proof of global optimality. Evaluation and optimization run in isolated engines and never mutate the active simulation. Layer toggles affect presentation only. Equivalent designs with identical evaluation conditions produce reproducible reports.
                </p>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
