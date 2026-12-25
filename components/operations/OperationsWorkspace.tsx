"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  CalendarClock,
  ChartNoAxesCombined,
  FlaskConical,
  GraduationCap,
  Pause,
  Play,
  RotateCcw,
  Satellite,
  ShieldAlert,
  SlidersHorizontal,
  StepForward,
  Target,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SimulationViewport } from "@/components/simulation/SimulationViewport";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { buildOperationsOverview } from "@/lib/operations/analytics/OperationalMetrics";
import { OPERATIONS_SPEED_PRESETS } from "@/lib/operations/core/OperationsConfig";
import { formatElapsedSeconds, formatSpeedDescription, formatSpeedMultiplier } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useAcademyLauncher } from "@/components/tutorial/useAcademyLauncher";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import { AnalyticsPanel } from "./AnalyticsPanel";
import { AssetsPanel, type AssetScheduleRequest } from "./AssetsPanel";
import { ChallengesPanel } from "./ChallengesPanel";
import { MaintenancePanel } from "./MaintenancePanel";
import { MissionPanel } from "./MissionPanel";
import { ResourcesPanel } from "./ResourcesPanel";
import { AvoidanceManeuverReview } from "./AvoidanceManeuverReview";
import { AutonomyOperationsPanel } from "./AutonomyOperationsPanel";
import { SchedulePanel } from "./SchedulePanel";
import { SupportPanel } from "./SupportPanel";
import { InlineNotice, SectionCard, StatusBadge, simClock, simDuration } from "./ui";

type OperationsTabId =
  | "missions"
  | "schedule"
  | "assets"
  | "maintenance"
  | "resources"
  | "support"
  | "analytics"
  | "challenges"
  | "autonomy";

const TABS: readonly { id: OperationsTabId; label: string; shortLabel: string; icon: LucideIcon }[] = [
  { id: "missions", label: "Missions", shortLabel: "Missions", icon: Target },
  { id: "schedule", label: "Schedule & Timeline", shortLabel: "Schedule", icon: CalendarClock },
  { id: "assets", label: "Assets", shortLabel: "Assets", icon: Satellite },
  { id: "maintenance", label: "Maintenance", shortLabel: "Maintenance", icon: Wrench },
  { id: "resources", label: "Communication Resources", shortLabel: "Resources", icon: SlidersHorizontal },
  { id: "support", label: "Decision Support", shortLabel: "Support", icon: ShieldAlert },
  { id: "analytics", label: "Operational Analytics", shortLabel: "Analytics", icon: ChartNoAxesCombined },
  { id: "challenges", label: "Operations Challenges", shortLabel: "Challenges", icon: FlaskConical },
  { id: "autonomy", label: "Autonomous Operations", shortLabel: "Autonomy", icon: Bot },
];

function OperationsTimeControls() {
  const running = useSimulationStore((s) => s.clockState.running);
  const speed = useSimulationStore((s) => s.clockState.speedMultiplier);
  const start = useSimulationStore((s) => s.start);
  const pause = useSimulationStore((s) => s.pause);
  const reset = useSimulationStore((s) => s.reset);
  const step = useSimulationStore((s) => s.step);
  const setSpeed = useSimulationStore((s) => s.setSpeed);
  const selectEntity = useInterfaceStore((s) => s.selectEntity);
  const clearAnalysisVisuals = useInterfaceStore((s) => s.clearAnalysisVisuals);
  const notify = useFeedbackStore((s) => s.notify);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleReset = (): void => {
    reset();
    selectEntity(null);
    clearAnalysisVisuals();
    setConfirmReset(false);
    notify({
      kind: "info",
      message: "Scenario reset to T+00:00:00.",
      detail: "Initial scenario infrastructure, operations schedule, telemetry, and events restored.",
    });
  };

  return (
    <>
      <div
        data-tutorial-id="operations-time-controls"
        data-explain-id="simulation-controls"
        className="flex flex-wrap items-center gap-x-2.5 gap-y-2"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={running ? pause : start}
            aria-label={running ? "Pause simulation" : "Resume simulation"}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/15 px-3 text-[11px] font-semibold text-accent-strong transition-colors hover:bg-accent/20"
          >
            {running ? <Pause aria-hidden="true" className="h-3.5 w-3.5" /> : <Play aria-hidden="true" className="h-3.5 w-3.5" />}
            {running ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            onClick={step}
            aria-label="Advance one fixed simulation step"
            title="Advance one fixed simulation step"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted hover:border-line-strong hover:text-ink"
          >
            <StepForward aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            aria-label="Reset simulation to T+00:00:00"
            title="Reset simulation (asks to confirm)"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted hover:border-line-strong hover:text-ink"
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Time rate</span>
          <div
            role="group"
            aria-label="Operational time acceleration"
            className="inline-flex flex-wrap items-center rounded-md border border-line bg-void/40 p-0.5"
          >
            {OPERATIONS_SPEED_PRESETS.map((option) => {
              const active = speed === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setSpeed(option)}
                  aria-pressed={active}
                  title={`${formatSpeedMultiplier(option)} = ${formatSpeedDescription(option)}`}
                  className={cn(
                    "h-7 cursor-pointer rounded px-1.5 font-mono text-[10px] leading-none tabular-nums transition-colors",
                    active ? "bg-accent/15 text-accent-strong" : "text-ink-faint hover:text-ink",
                  )}
                >
                  {formatSpeedMultiplier(option)}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={confirmReset}
        title="Reset simulation?"
        description="This restores the active scenario's initial infrastructure, clears all events and active disruptions, resets scheduled operations events and telemetry, and sets simulated time to T+00:00:00. It cannot be undone."
        confirmLabel="Reset simulation"
        onConfirm={handleReset}
        onCancel={() => setConfirmReset(false)}
      />
    </>
  );
}

function OverviewBar() {
  const state = useSimulationStore((s) => s.simulationState);
  const overview = useMemo(() => buildOperationsOverview(state), [state]);
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-6" aria-label="Operational overview">
      {overview.metrics.map((metric) => (
        <div key={metric.id} className="min-w-0 rounded-md border border-line bg-void/30 px-2 py-1.5">
          <div className="truncate text-[9px] uppercase tracking-[0.06em] text-ink-faint">{metric.label}</div>
          <div className="mt-0.5 truncate font-mono text-[11px] font-medium tabular-nums text-ink" title={metric.value}>
            {metric.value}
          </div>
          <div className="mt-0.5 hidden text-[9px] leading-snug text-ink-faint lg:block">{metric.detail}</div>
        </div>
      ))}
    </div>
  );
}

export function OperationsWorkspace() {
  const state = useSimulationStore((s) => s.simulationState);
  const activeScenario = useSimulationStore((s) => s.activeScenario);
  const clockTime = useSimulationStore((s) => s.clockState.timeSeconds);
  const ensureOperationsRun = useOperationsStore((s) => s.ensureOperationsRun);
  const notify = useFeedbackStore((s) => s.notify);
  const tutorialProgress = useTutorialStore((s) => s.progress);
  const { startMission } = useAcademyLauncher();

  const [activeTab, setActiveTab] = useState<OperationsTabId>("assets");
  const [scheduleRequest, setScheduleRequest] = useState<AssetScheduleRequest | null>(null);
  const [maintenanceRequest, setMaintenanceRequest] = useState<{
    targetKind: "satellite" | "ground-station";
    targetId: string;
    nonce: number;
  } | null>(null);
  const [showPanelHelp, setShowPanelHelp] = useState(false);

  const operations = state.operations ?? null;
  const hasOperations = operations !== null;

  // Ensure Operations Control always has an active operations layer. Scenarios
  // with an operations setup start with one; sandbox scenarios start one on
  // first entry or after a reset.
  useEffect(() => {
    if (hasOperations) return;
    ensureOperationsRun();
  }, [hasOperations, activeScenario.id, ensureOperationsRun]);

  // Tutorial: record real simulated-time progress while the advance-time step is active.
  const lastClockRef = useRef(clockTime);
  useEffect(() => {
    if (
      tutorialProgress.activeMissionId === "operations-control" &&
      tutorialProgress.activeStepId === "ops-advance-time" &&
      !tutorialProgress.stepComplete &&
      clockTime > lastClockRef.current + 1e-6
    ) {
      useTutorialStore.getState().recordAction("advance-time");
    }
    lastClockRef.current = clockTime;
  }, [clockTime, tutorialProgress.activeMissionId, tutorialProgress.activeStepId, tutorialProgress.stepComplete]);

  // Event notifications: notify once when an operations-engine event appears in history.
  const lastEventIdRef = useRef<string | null>(
    state.eventHistory.length > 0 ? state.eventHistory[state.eventHistory.length - 1]!.id : null,
  );
  useEffect(() => {
    const history = state.eventHistory;
    const lastId = lastEventIdRef.current;
    const lastIndex = lastId === null ? -1 : history.findIndex((record) => record.id === lastId);
    const newRecords = lastIndex >= 0 ? history.slice(lastIndex + 1) : history.slice(-1);
    for (const record of newRecords) {
      if (
        record.id.startsWith("ops-ops-evt") ||
        record.id.startsWith("ops-apply-") ||
        record.id.startsWith("ops-preview-")
      ) {
        const failed = record.eventType.includes("FAILED") || record.description.toLowerCase().includes("fail");
        notify({
          kind: failed ? "warning" : "info",
          message: failed ? "Operational event failed" : "Operational event executed",
          detail: `${record.description} at ${simClock(record.occurredAtSimSeconds)}.`,
        });
      }
    }
    if (history.length > 0) lastEventIdRef.current = history[history.length - 1]!.id;
  }, [state.eventHistory, notify]);

  const openScheduleFromAsset = (request: AssetScheduleRequest): void => {
    setScheduleRequest(request);
    setActiveTab("schedule");
  };

  const openMaintenanceFromAsset = (targetKind: "satellite" | "ground-station", targetId: string): void => {
    setMaintenanceRequest({ targetKind, targetId, nonce: Date.now() });
    setActiveTab("maintenance");
  };

  const openTutorial = (): void => {
    const active =
      tutorialProgress.activeMissionId === "operations-control" &&
      tutorialProgress.activeStepId !== null &&
      !tutorialProgress.completedMissionIds.includes("operations-control");
    startMission("operations-control", { replay: !active });
  };

  const scenarioIsChallenge = activeScenario.operationsChallengeId !== undefined && activeScenario.operationsChallengeId !== null;

  return (
    <section
      aria-label="Operations Control workspace"
      className="flex h-full min-h-0 flex-col overflow-y-auto lg:overflow-hidden"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-panel/60 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[11px] font-semibold tracking-tight text-ink">Operations Control</span>
          <span className="cf-badge truncate">{activeScenario.name}</span>
          {operations !== null ? (
            <StatusBadge status={operations.completed ? "completed" : "active"} />
          ) : (
            <span className="cf-badge cf-badge-inactive">starting operations</span>
          )}
          {operations !== null ? (
            <span className="font-mono text-[9px] tabular-nums text-ink-faint">
              {formatElapsedSeconds(state.simulationTimeSeconds)} / {simDuration(operations.durationSimSeconds)}
            </span>
          ) : null}
          {operations !== null && !operations.completed ? (
            <span className="font-mono text-[9px] tabular-nums text-ink-faint">
              ends {simClock(operations.durationSimSeconds)} ({simDuration(Math.max(0, operations.durationSimSeconds - state.simulationTimeSeconds))} left)
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OperationsTimeControls />
          <button
            type="button"
            onClick={openTutorial}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line px-2.5 text-[10px] text-ink-muted transition-colors hover:border-accent/40 hover:text-accent-strong"
            title="Start the short guided Operations Control tutorial"
          >
            <GraduationCap aria-hidden="true" className="h-3.5 w-3.5" />
            Guided tutorial
          </button>
        </div>
      </div>

      {operations !== null && operations.completed ? (
        <div className="shrink-0 border-b border-warn/30 bg-warn/[0.06] px-3 py-1.5 text-[10px] text-ink-muted sm:px-4">
          Operational period ended at {simClock(operations.completedAtSimSeconds ?? operations.durationSimSeconds)}; the
          clock auto-paused. Inspect results, analytics, and challenges, or reset the scenario to operate again. Scheduled
          events that had not executed were cancelled.
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-w-0 shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:shrink">
          <div
            data-tutorial-id="operations-viewport"
            className="relative h-[46dvh] min-h-[260px] shrink-0 lg:h-auto lg:min-h-0 lg:flex-1"
          >
            <SimulationViewport />
          </div>
          <div className="shrink-0 border-t border-line bg-panel/70 p-2">
            <OverviewBar />
          </div>
        </div>

        <aside
          aria-label="Operations panel"
          className="flex w-full min-w-0 shrink-0 flex-col border-t border-line bg-panel/30 lg:min-h-0 lg:w-[29rem] lg:border-l lg:border-t-0 xl:w-[33rem]"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-2.5 py-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                Operations panel
              </span>
              <ExplanationButton explanationId="operations-control" mode="chip" />
            </div>
            <button
              type="button"
              onClick={() => setShowPanelHelp((value) => !value)}
              className="cursor-pointer text-[9px] text-ink-faint hover:text-ink"
            >
              {showPanelHelp ? "Hide quick help" : "Quick help"}
            </button>
          </div>
          {showPanelHelp ? (
            <div className="shrink-0 border-b border-line px-2.5 py-2 text-[10px] leading-relaxed text-ink-muted">
              Select any satellite, station, or link in the 3D viewport to inspect it. Use the tabs to plan missions,
              schedule events, manage assets, plan maintenance, allocate communication resources, review warnings and
              tested interventions, read analytics, or run an operations challenge. Every change goes through the same
              simulation engine; scheduled events execute only on simulated time.
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <ExplanationButton explanationId="mission-planning" mode="chip" />
                <ExplanationButton explanationId="resource-allocation" mode="chip" />
                <ExplanationButton explanationId="maintenance-scheduling" mode="chip" />
              </div>
            </div>
          ) : null}

          <div
            role="tablist"
            aria-label="Operations panels"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-2 py-1.5"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-tutorial-id={`operations-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 text-[10px] transition-colors",
                    active
                      ? "border-accent/45 bg-accent/[0.09] text-accent-strong"
                      : "border-transparent text-ink-muted hover:bg-white/[0.04] hover:text-ink",
                  )}
                  title={tab.label}
                >
                  <Icon aria-hidden="true" className="h-3 w-3" />
                  {tab.shortLabel}
                </button>
              );
            })}
          </div>

          <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-2.5">
            {!scenarioIsChallenge && activeTab === "assets" && operations === null ? (
              <SectionCard title="Starting operations" subtitle="Preparing the operations layer for this scenario.">
                <InlineNotice tone="info">Operations state is starting from the current scenario.</InlineNotice>
              </SectionCard>
            ) : null}
            {activeTab === "missions" ? <MissionPanel /> : null}
            {activeTab === "schedule" ? (
              <SchedulePanel
                key={scheduleRequest?.nonce ?? "schedule-default"}
                initialRequest={scheduleRequest}
              />
            ) : null}
            {activeTab === "assets" ? (
              <AssetsPanel onOpenSchedule={openScheduleFromAsset} onOpenMaintenance={openMaintenanceFromAsset} />
            ) : null}
            {activeTab === "maintenance" ? (
              <MaintenancePanel
                key={maintenanceRequest?.nonce ?? "maintenance-default"}
                initialTarget={maintenanceRequest}
              />
            ) : null}
            {activeTab === "resources" ? (
              <>
                <ResourcesPanel />
                <div className="mt-3">
                  <AvoidanceManeuverReview />
                </div>
              </>
            ) : null}
            {activeTab === "support" ? <SupportPanel /> : null}
            {activeTab === "analytics" ? <AnalyticsPanel /> : null}
            {activeTab === "challenges" ? <ChallengesPanel /> : null}
            {activeTab === "autonomy" ? <AutonomyOperationsPanel /> : null}
          </div>
        </aside>
      </div>
    </section>
  );
}
