"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import {
  FlaskConical,
  GitBranch,
  ListChecks,
  Network,
  Play,
  RotateCcw,
  Settings2,
  Pause,
  ShieldAlert,
  StepForward,
  X,
} from "lucide-react";
import { useAutonomyStore, type AutonomyWorkspaceTab } from "@/store/autonomyStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useRealWorldStore } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import { smallButtonClass } from "@/components/real-world/ui";
import { AgentConfigurationPanel } from "./AgentConfigurationPanel";
import { AgentNetworkPanel } from "./AgentNetworkPanel";
import { AutonomyLaboratoryPanel } from "./AutonomyLaboratoryPanel";
import { DecisionAnalysisPanel } from "./DecisionAnalysisPanel";
import { MissionCoordinationPanel } from "./MissionCoordinationPanel";
import { TutorialPanel } from "./TutorialPanel";
import {
  LIFECYCLE_COLORS,
  LIFECYCLE_GLYPHS,
  NATURAL_LIFECYCLE_LABELS,
  formatPercent,
} from "./agentUi";

const EarthScene = dynamic(() => import("@/components/space/EarthScene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#03060c] text-[10px] text-ink-faint">
      Loading 3D Earth and agent overlay…
    </div>
  ),
});

const TABS: readonly { id: AutonomyWorkspaceTab; label: string; shortLabel: string; icon: typeof Network }[] = [
  { id: "network", label: "Agent Network", shortLabel: "Network", icon: Network },
  { id: "configuration", label: "Agent Configuration", shortLabel: "Configure", icon: Settings2 },
  { id: "missions", label: "Mission Coordination", shortLabel: "Missions", icon: ListChecks },
  { id: "decisions", label: "Decision Analysis", shortLabel: "Decisions", icon: GitBranch },
  { id: "laboratory", label: "Autonomy Laboratory", shortLabel: "Laboratory", icon: FlaskConical },
];

const LEGEND_STATES = [
  "observing",
  "executing",
  "coordinating",
  "awaiting-approval",
  "blocked",
  "degraded",
  "failed",
] as const;

function OperationalOverview() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  if (snapshot === null) return null;
  const summary = snapshot.summary;
  const metrics: Array<{ label: string; value: string; tone?: string }> = [
    { label: "Total active agents", value: String(summary.totalAgents) },
    { label: "Operating normally", value: String(summary.normalAgents), tone: "text-signal" },
    { label: "Handling a task", value: String(summary.handlingTaskAgents), tone: "text-cyan-300" },
    { label: "Awaiting coordination", value: String(summary.awaitingCoordinationAgents), tone: "text-sky-300" },
    { label: "Degraded or failed", value: String(summary.degradedAgents + summary.failedAgents), tone: summary.degradedAgents + summary.failedAgents > 0 ? "text-warn" : undefined },
    { label: "Mission completion", value: formatPercent(summary.missionCompletionFraction) },
  ];
  return (
    <div className="pointer-events-auto w-[min(330px,calc(100vw-1rem))] rounded-lg border border-line bg-abyss/88 p-2.5 shadow-lg backdrop-blur-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[8px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Autonomous Systems</div>
          <h2 className="mt-0.5 text-[12px] font-semibold leading-tight text-ink">Agent operations overview</h2>
        </div>
        <span className="rounded border border-violet-400/40 bg-violet-400/10 px-1.5 py-0.5 font-mono text-[7px] font-semibold uppercase tracking-[0.08em] text-violet-200">
          SIMULATED
        </span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5 text-[9px]">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded border border-line bg-void/35 px-1.5 py-1.5">
            <div className="text-[7px] uppercase leading-tight tracking-[0.05em] text-ink-faint">{metric.label}</div>
            <div className={cn("mt-0.5 font-mono text-[13px] leading-none text-ink", metric.tone)}>{metric.value}</div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-1 text-[8px] text-ink-faint">
        <div>
          Decisions recorded: <span className="font-mono text-ink-muted">{summary.decisionsRecorded}</span>
        </div>
        <div>
          Messages delivered: <span className="font-mono text-ink-muted">{summary.messagesDelivered}</span>
        </div>
        <div>
          Calls awaiting approval: <span className={cn("font-mono", summary.pendingApprovals > 0 ? "text-warn" : "text-ink-muted")}>{summary.pendingApprovals}</span>
        </div>
        <div>
          Coordination overhead: <span className="font-mono text-ink-muted">{snapshot.metrics.coordinationOverhead.toFixed(2)}</span>
        </div>
      </div>
      <div className="mt-1.5 border-t border-line/70 pt-1 text-[7px] leading-relaxed text-ink-faint">
        Deterministic simulated agents. Not real spacecraft autonomy. Actions use existing simulation and operations controls.
      </div>
    </div>
  );
}

function ControlsOverlay() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const startSimulation = useAutonomyStore((state) => state.startSimulation);
  const tickFromSimulation = useAutonomyStore((state) => state.tickFromSimulation);
  const pauseAll = useAutonomyStore((state) => state.pauseAll);
  const resumeAll = useAutonomyStore((state) => state.resumeAll);
  const setAutonomyEnabled = useAutonomyStore((state) => state.setAutonomyEnabled);
  const resetRuntime = useAutonomyStore((state) => state.resetRuntime);
  const openTutorial = useAutonomyStore((state) => state.openTutorial);
  const setActiveTab = useAutonomyStore((state) => state.setActiveTab);
  const simulationRunning = useSimulationStore((state) => state.clockState.running);
  if (snapshot === null) return null;
  const pending = snapshot.summary.pendingApprovals;
  return (
    <div className="pointer-events-auto flex max-w-[min(360px,calc(100vw-1rem))] flex-col items-end gap-1.5">
      <div className="flex flex-wrap justify-end gap-1 rounded-lg border border-line bg-abyss/88 p-1.5 shadow-lg backdrop-blur-sm">
        <button type="button" onClick={openTutorial} className={smallButtonClass()} title="Open interactive tutorial">
          Tutorial
        </button>
        <button
          type="button"
          onClick={() => {
            if (simulationRunning) {
              useSimulationStore.getState().pause();
            } else {
              startSimulation();
            }
          }}
          className={smallButtonClass(simulationRunning)}
          title={simulationRunning ? "Pause simulation clock" : "Start simulation clock"}
        >
          {simulationRunning ? <Pause aria-hidden="true" className="h-3 w-3" /> : <Play aria-hidden="true" className="h-3 w-3" />}
          {simulationRunning ? "Pause sim" : "Start sim"}
        </button>
        <button type="button" onClick={() => tickFromSimulation({ force: true })} className={smallButtonClass()} title="Run one agent decision cycle now">
          <StepForward aria-hidden="true" className="h-3 w-3" />
          Step agents
        </button>
        <button
          type="button"
          onClick={() => (snapshot.pausedAll ? resumeAll() : pauseAll())}
          className={smallButtonClass(snapshot.pausedAll)}
          title={snapshot.pausedAll ? "Resume all agents" : "Pause all agents"}
        >
          {snapshot.pausedAll ? "Resume agents" : "Pause all"}
        </button>
        <button
          type="button"
          onClick={() => setAutonomyEnabled(!snapshot.autonomyEnabled)}
          className={smallButtonClass(!snapshot.autonomyEnabled)}
          title={snapshot.autonomyEnabled ? "Disable autonomy for operational actions" : "Enable autonomy within configured rules"}
        >
          {snapshot.autonomyEnabled ? "Disable autonomy" : "Enable autonomy"}
        </button>
        <button type="button" onClick={resetRuntime} className={smallButtonClass()} title="Reset agents, tasks, and decision history for the active scenario">
          <RotateCcw aria-hidden="true" className="h-3 w-3" />
          Reset
        </button>
      </div>
      <button
        type="button"
        onClick={() => setActiveTab("missions")}
        className={cn(
          "pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-medium shadow-lg backdrop-blur-sm transition-colors",
          pending > 0
            ? "border-warn/55 bg-warn/15 text-warn hover:bg-warn/20"
            : "border-line bg-abyss/88 text-ink-muted hover:text-ink",
        )}
        title="Pending approvals are highlighted until a human approves, rejects, or overrides them"
      >
        <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
        Pending approvals <span className="font-mono">{pending}</span>
      </button>
      <div className="rounded border border-line/70 bg-abyss/85 px-2 py-1 text-[8px] leading-relaxed text-ink-faint shadow backdrop-blur-sm">
        <span className="text-ink-muted">Mode:</span>{" "}
        {snapshot.mode === "isolated-digital-twin"
          ? "Isolated Digital Twin · sourced records untouched"
          : "Active simulation · actions via existing controls"}{" "}
        · Cycle T+{snapshot.lastCycleAtSimSeconds === null ? "—" : snapshot.lastCycleAtSimSeconds.toFixed(0)} s every {snapshot.scheduling.decisionIntervalSeconds} s
        · Autonomous operation {snapshot.autonomyEnabled ? "enabled" : "disabled"}
      </div>
    </div>
  );
}

function SceneLegend() {
  return (
    <div className="pointer-events-auto rounded-lg border border-line/70 bg-abyss/85 px-2 py-1.5 text-[8px] leading-relaxed text-ink-faint shadow backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
        {LEGEND_STATES.map((state) => (
          <span key={state} className="inline-flex items-center gap-1">
            <span aria-hidden="true" style={{ color: LIFECYCLE_COLORS[state] }}>
              {LIFECYCLE_GLYPHS[state]}
            </span>
            {NATURAL_LIFECYCLE_LABELS[state]}
          </span>
        ))}
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
        <span className="text-cyan-300">— delivered coordination line</span>
        <span className="text-yellow-300">⇢ queued message line</span>
        <span>rings = agents assigned to actual satellites and stations</span>
        <span>labels appear for selected and alert agents</span>
      </div>
    </div>
  );
}

function NoticeStrip() {
  const notice = useAutonomyStore((state) => state.notice);
  const error = useAutonomyStore((state) => state.error);
  const clearNotice = useAutonomyStore((state) => state.clearNotice);
  if (notice === null && error === null) return null;
  return (
    <div className={cn("flex items-start justify-between gap-2 border-b px-3 py-1.5 text-[9px] leading-relaxed", error !== null ? "border-danger/35 bg-danger/[0.08] text-danger" : "border-line bg-panel/35 text-ink-muted")}>
      <span>{error ?? notice}</span>
      <button type="button" onClick={clearNotice} aria-label="Dismiss message" className="shrink-0 text-ink-faint hover:text-ink">
        <X aria-hidden="true" className="h-3 w-3" />
      </button>
    </div>
  );
}

export function AutonomyWorkspace() {
  const activeTab = useAutonomyStore((state) => state.activeTab);
  const setActiveTab = useAutonomyStore((state) => state.setActiveTab);
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const initialized = useAutonomyStore((state) => state.initialized);
  const activeScenarioId = useSimulationStore((state) => state.activeScenarioId);

  useEffect(() => {
    const store = useAutonomyStore.getState();
    if (!store.initialized || store.snapshot === null) {
      store.initializeRuntime();
    } else if (store.snapshot.mode === "active-simulation" && store.initializedScenarioId !== activeScenarioId) {
      store.initializeRuntime();
    }
  }, [activeScenarioId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const store = useAutonomyStore.getState();
      if (store.snapshot?.mode !== "isolated-digital-twin") return;
      const twin = useRealWorldStore.getState().twinSnapshot;
      if (twin !== null && twin.clockRunning) {
        useRealWorldStore.getState().tickPlayback(0.5);
        store.tickFromSimulation();
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden lg:flex-row">
      <div className="relative h-[46vh] min-h-[340px] w-full shrink-0 overflow-hidden bg-[#03060c] lg:h-auto lg:min-h-0 lg:flex-1">
        {initialized && snapshot !== null ? (
          <EarthScene />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#03060c] text-[10px] text-ink-faint">Preparing agent runtime and 3D Earth…</div>
        )}

        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-2 p-2">
          <div className="flex min-h-0 items-start justify-between gap-2">
            <div className="min-h-0 max-h-full overflow-y-auto pr-0.5">
              <OperationalOverview />
            </div>
            <ControlsOverlay />
          </div>
          <div className="flex flex-wrap items-end justify-between gap-1.5">
            <SceneLegend />
          </div>
        </div>
      </div>

      <aside className="flex min-h-0 w-full flex-1 flex-col border-t border-line bg-abyss/95 lg:w-[530px] lg:flex-none lg:border-l lg:border-t-0 xl:w-[580px]">
        <NoticeStrip />
        <nav aria-label="Autonomous Systems sections" className="flex shrink-0 flex-wrap gap-0.5 border-b border-line bg-panel/30 px-2 py-1.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? "page" : undefined}
                title={tab.label}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-[10px] transition-colors",
                  active
                    ? "bg-accent/[0.14] font-medium text-accent-strong"
                    : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
                )}
              >
                <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span className="hidden xl:inline">{tab.label}</span>
                <span className="xl:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {activeTab === "network" ? <AgentNetworkPanel /> : null}
          {activeTab === "configuration" ? <AgentConfigurationPanel /> : null}
          {activeTab === "missions" ? <MissionCoordinationPanel /> : null}
          {activeTab === "decisions" ? <DecisionAnalysisPanel /> : null}
          {activeTab === "laboratory" ? <AutonomyLaboratoryPanel /> : null}
        </div>
      </aside>

      <TutorialPanel />
    </div>
  );
}
