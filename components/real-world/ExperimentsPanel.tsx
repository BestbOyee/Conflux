"use client";

import { CheckCircle2, Circle, RotateCcw } from "lucide-react";
import {
  REAL_WORLD_EXPERIMENTS,
  evaluateRealWorldExperiment,
} from "@/lib/real-world/experiments/realWorldExperiments";
import { useRealWorldStore, type RealWorldTab } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import { DataLabelBadge, SectionCard, smallButtonClass } from "./ui";

const SETUP_TAB_BY_EXPERIMENT: Record<string, RealWorldTab> = {
  "rw-explore-infrastructure": "catalog",
  "rw-predict-pass": "passes",
  "rw-real-orbits-hypothetical-networks": "twin",
  "rw-build-better-constellation": "compare",
};

export function ExperimentsPanel() {
  const activity = useRealWorldStore((state) => state.activity);
  const setActiveTab = useRealWorldStore((state) => state.setActiveTab);
  const resetActivity = useRealWorldStore((state) => state.resetActivity);

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] leading-relaxed text-ink-muted">
          Four guided experiments use actual retrieved or cached catalog records and real CONFLUX calculations.
          Progress comes from your recorded actions in this workspace, not from fabricated results.
        </p>
        <button type="button" onClick={resetActivity} className={cn(smallButtonClass(), "shrink-0")} title="Clear experiment progress">
          <RotateCcw aria-hidden="true" className="h-3 w-3" />
          Reset
        </button>
      </div>

      {REAL_WORLD_EXPERIMENTS.map((experiment, index) => {
        const progress = evaluateRealWorldExperiment(experiment.id, activity);
        const setupTab = SETUP_TAB_BY_EXPERIMENT[experiment.id] ?? "catalog";
        return (
          <SectionCard
            key={experiment.id}
            title={`Experiment ${String.fromCharCode(65 + index)} · ${experiment.title}`}
            subtitle={`${experiment.subtitle} · ${experiment.difficulty} · ~${experiment.estimatedMinutes} min`}
            right={
              <span
                className={cn(
                  "cf-badge",
                  progress.completed ? "cf-badge-operational" : progress.completedCount > 0 ? "cf-badge-degraded" : "cf-badge-inactive",
                )}
              >
                {progress.completed ? "Completed" : `${progress.completedCount}/${progress.totalCount}`}
              </span>
            }
          >
            <p className="text-[10px] leading-relaxed text-ink-muted">{experiment.shortDescription}</p>

            <div className="mt-2">
              <div className="flex items-center justify-between text-[9px] text-ink-faint">
                <span>Progress</span>
                <span>
                  {progress.completedCount} of {progress.totalCount} criteria
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className={cn("h-full rounded-full", progress.completed ? "bg-emerald-400" : "bg-sky-400")}
                  style={{ width: `${progress.totalCount === 0 ? 0 : (progress.completedCount / progress.totalCount) * 100}%` }}
                />
              </div>
            </div>

            <div className="mt-2 text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Learning objectives</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
              {experiment.learningObjectives.map((objective) => (
                <li key={objective}>{objective}</li>
              ))}
            </ul>

            <details className="mt-2 rounded border border-line bg-void/25 px-2 py-1.5">
              <summary className="cursor-pointer text-[10px] font-medium text-ink-muted">Instructions and criteria</summary>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[9px] leading-relaxed text-ink-muted">
                {experiment.instructions.map((instruction) => (
                  <li key={instruction}>{instruction}</li>
                ))}
              </ol>
              <ul className="mt-2 space-y-1">
                {progress.criteria.map((criterion) => (
                  <li key={criterion.id} className="flex items-start gap-1.5 text-[9px] leading-relaxed">
                    {criterion.complete ? (
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-ink-faint" />
                    )}
                    <span className={criterion.complete ? "text-ink-muted" : "text-ink-faint"}>
                      {criterion.label} — {criterion.detail}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">{experiment.explanation}</p>
            </details>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => setActiveTab(setupTab)} className={cn(smallButtonClass(true))}>
                {experiment.setupAction}
              </button>
              <DataLabelBadge label="REAL DATA" />
              <DataLabelBadge label="CALCULATED" />
              <DataLabelBadge label="SIMULATED" />
              <DataLabelBadge label="ASSUMED" />
            </div>
          </SectionCard>
        );
      })}
    </div>
  );
}
