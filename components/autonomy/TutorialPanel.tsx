"use client";

import { X } from "lucide-react";
import { evaluateAutonomyTutorial } from "@/lib/agents/experiments/autonomyExperiments";
import { useAutonomyStore, type AutonomyWorkspaceTab } from "@/store/autonomyStore";
import { cn } from "@/lib/utils/cn";
import { smallButtonClass } from "@/components/real-world/ui";

const STEP_TAB: Record<string, AutonomyWorkspaceTab> = {
  "create-agent": "laboratory",
  "assign-infrastructure": "laboratory",
  "define-objective": "configuration",
  "select-autonomy": "configuration",
  "start-simulation": "network",
  "inspect-decision": "decisions",
  "resolve-approval": "missions",
  "evaluate-outcome": "decisions",
};

export function TutorialPanel() {
  const tutorialOpen = useAutonomyStore((state) => state.tutorialOpen);
  const closeTutorial = useAutonomyStore((state) => state.closeTutorial);
  const setActiveTab = useAutonomyStore((state) => state.setActiveTab);
  const activity = useAutonomyStore((state) => state.activity);
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const open = tutorialOpen;
  if (!open || snapshot === null) return null;
  const tutorial = evaluateAutonomyTutorial({ activity, snapshot });
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Autonomous systems tutorial">
      <div className="cf-panel flex max-h-[92vh] w-full max-w-[560px] flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-accent">Phase 14 tutorial</div>
            <h2 className="text-[13px] font-semibold text-ink">Operate an autonomous space system</h2>
            <p className="mt-0.5 text-[9px] leading-relaxed text-ink-faint">
              Completion is based on actual interactions with the runtime, decisions, and approvals, not on clicking through this dialog.
            </p>
          </div>
          <button type="button" onClick={closeTutorial} aria-label="Close tutorial" className={smallButtonClass()}>
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-[9px] text-ink-muted">
            <span>{tutorial.completedCount} of {tutorial.steps.length} steps complete</span>
            <span className={tutorial.completed ? "text-signal" : "text-ink-faint"}>{tutorial.completed ? "✓ Tutorial complete" : "In progress"}</span>
          </div>
          <div className="mb-2 h-1.5 overflow-hidden rounded bg-void">
            <div className="h-full rounded bg-accent transition-all" style={{ width: `${Math.round((tutorial.completedCount / tutorial.steps.length) * 100)}%` }} />
          </div>
          <ol className="space-y-1.5">
            {tutorial.steps.map((step, index) => (
              <li key={step.id} className={cn("rounded border p-2", step.complete ? "border-signal/40 bg-signal/[0.04]" : "border-line bg-void/25")}>
                <div className="flex items-start gap-2">
                  <span aria-hidden="true" className={cn("mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[8px] font-semibold", step.complete ? "border-signal bg-signal/15 text-signal" : "border-line text-ink-faint")}>
                    {step.complete ? "✓" : index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className={cn("text-[10px] font-medium", step.complete ? "text-signal" : "text-ink")}>{step.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab(STEP_TAB[step.id] ?? "laboratory");
                          closeTutorial();
                        }}
                        className="text-[8px] text-accent hover:underline"
                      >
                        Go to area
                      </button>
                    </div>
                    <p className="mt-0.5 text-[8px] leading-relaxed text-ink-faint">{step.description}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-2 rounded border border-line/70 bg-abyss/30 p-2 text-[8px] leading-relaxed text-ink-faint">
            Agent behavior is a deterministic educational model. Agents observe actual simulation state, use typed messages over modeled links, respect capabilities and constraints, and execute approved actions only through existing simulation and operations controls. They are not real spacecraft autonomy.
          </div>
        </div>
        <div className="flex justify-end gap-1 border-t border-line px-3 py-2">
          <button type="button" onClick={closeTutorial} className={smallButtonClass(true)}>
            Continue to workspace
          </button>
        </div>
      </div>
    </div>
  );
}
