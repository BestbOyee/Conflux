"use client";

import { useMemo, useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { useSustainabilityStore } from "@/store/sustainabilityStore";
import { cn } from "@/lib/utils/cn";
import {
  SUSTAINABILITY_EXPERIMENTS,
  evaluateAllSustainabilityExperiments,
} from "@/lib/sustainability/experiments/sustainabilityExperiments";
import type { SustainabilityExperimentId } from "@/types/sustainability";
import { Collapsible } from "@/components/ui/Collapsible";
import {
  BadgeChip,
  ConceptLinkButton,
  InlineNotice,
  LabelMuted,
  SectionCard,
  smallButtonClass,
} from "./ui";

const EXPERIMENT_CONCEPT_IDS: Record<SustainabilityExperimentId, readonly string[]> = {
  "sus-crowded-orbit": ["orbital-population", "orbital-density", "orbital-object-classification"],
  "sus-close-approach": ["conjunction-screening", "miss-distance", "relative-velocity"],
  "sus-avoid-collision": ["orbital-maneuver", "miss-distance", "engineering-tradeoffs"],
  "sus-future-orbit": ["long-term-orbital-sustainability", "debris-mitigation"],
};

export function ExperimentsPanel() {
  const activity = useSustainabilityStore((state) => state.activity);
  const resetActivity = useSustainabilityStore((state) => state.resetActivity);
  const setActiveTab = useSustainabilityStore((state) => state.setActiveTab);
  const loadHypotheticalPopulation = useSustainabilityStore((state) => state.loadHypotheticalPopulation);
  const [confirmReset, setConfirmReset] = useState(false);

  const progressList = useMemo(
    () => evaluateAllSustainabilityExperiments(activity),
    [activity],
  );
  const progressById = useMemo(
    () => new Map(progressList.map((progress) => [progress.experimentId, progress])),
    [progressList],
  );
  const completedTotal = progressList.filter((progress) => progress.completed).length;

  const setupButton = (experimentId: SustainabilityExperimentId) => {
    switch (experimentId) {
      case "sus-crowded-orbit":
        return (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                loadHypotheticalPopulation();
                setActiveTab("environment");
              }}
              className={smallButtonClass(true)}
            >
              Load hypothetical population & open Orbital Environment
            </button>
            <button type="button" onClick={() => setActiveTab("environment")} className={smallButtonClass()}>
              Open Orbital Environment
            </button>
          </div>
        );
      case "sus-close-approach":
        return (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setActiveTab("conjunctions")} className={smallButtonClass(true)}>
              Open Conjunction Screening
            </button>
            <button type="button" onClick={() => setActiveTab("environment")} className={smallButtonClass()}>
              Load or filter objects first
            </button>
          </div>
        );
      case "sus-avoid-collision":
        return (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setActiveTab("avoidance")} className={smallButtonClass(true)}>
              Open Avoidance Laboratory
            </button>
            <button type="button" onClick={() => setActiveTab("conjunctions")} className={smallButtonClass()}>
              Open Conjunctions to select an event
            </button>
          </div>
        );
      case "sus-future-orbit":
      default:
        return (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setActiveTab("sustainability")} className={smallButtonClass(true)}>
              Open Sustainability Modeling
            </button>
            <button type="button" onClick={() => setActiveTab("environment")} className={smallButtonClass()}>
              Inspect orbital population first
            </button>
          </div>
        );
    }
  };

  return (
    <div className="space-y-2.5">
      <InlineNotice tone="info">
        <span className="font-medium text-ink">Guided experiments use the actual calculation systems.</span> Progress is recorded
        only from actions you perform and results that are actually calculated: inspected objects, filters, screening runs,
        evaluated maneuvers, simulated debris events, scenario runs and challenge evaluations. No experiment is completed by
        pressing a checkbox, and every assumption is labeled.
      </InlineNotice>

      <SectionCard
        title="Experiment progress"
        subtitle={`${completedTotal} of ${SUSTAINABILITY_EXPERIMENTS.length} guided experiments completed from recorded actions.`}
        right={
          confirmReset ? (
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => {
                  resetActivity();
                  setConfirmReset(false);
                }}
                className={smallButtonClass(true)}
              >
                Confirm reset
              </button>
              <button type="button" onClick={() => setConfirmReset(false)} className={smallButtonClass()}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              disabled={activity.inspectedObjectIds.length === 0 && activity.screeningRuns === 0 && activity.maneuverEvaluations === 0 && activity.sustainabilityRuns === 0 && activity.debrisEventsGenerated === 0}
              className={smallButtonClass()}
            >
              <RotateCcw aria-hidden="true" className="h-3 w-3" />
              Reset progress
            </button>
          )
        }
      >
        <div className="space-y-1.5">
          {SUSTAINABILITY_EXPERIMENTS.map((experiment) => {
            const progress = progressById.get(experiment.id)!;
            const percent = Math.round((progress.completedCount / progress.totalCount) * 100);
            return (
              <div key={experiment.id} className="rounded border border-line/60 bg-void/25 px-2 py-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-medium text-ink">{experiment.title}</span>
                  <span className="flex items-center gap-1.5 text-[9px] text-ink-faint">
                    <span className="font-mono">{progress.completedCount}/{progress.totalCount}</span>
                    <BadgeChip tone={progress.completed ? "real" : "neutral"}>
                      {progress.completed ? "COMPLETED" : "IN PROGRESS"}
                    </BadgeChip>
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-void/60" role="progressbar" aria-label={`${experiment.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                  <div className={cn("h-full rounded transition-[width]", progress.completed ? "bg-signal" : "bg-accent")} style={{ width: `${percent}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-1.5 text-[8px] leading-relaxed text-ink-faint">
          Activity snapshot: {activity.inspectedObjectIds.length} object(s) inspected · {activity.screeningRuns} screening run(s) ·
          {" "}{activity.maneuverEvaluations} maneuver evaluation(s) · {activity.debrisEventsGenerated} simulated debris event(s) ·
          {" "}{activity.sustainabilityRuns} sustainability run(s) · {activity.explanationsOpened.length} concept explanation(s) opened.
        </p>
      </SectionCard>

      {SUSTAINABILITY_EXPERIMENTS.map((experiment, index) => {
        const progress = progressById.get(experiment.id)!;
        return (
          <SectionCard
            key={experiment.id}
            title={experiment.title}
            subtitle={`${experiment.subtitle} · ${experiment.difficulty} · about ${experiment.estimatedMinutes} min`}
            right={
              <BadgeChip tone={progress.completed ? "real" : "neutral"}>
                {progress.completed ? "COMPLETED" : `${progress.completedCount}/${progress.totalCount}`}
              </BadgeChip>
            }
          >
            <p className="text-[10px] leading-relaxed text-ink-muted">{experiment.shortDescription}</p>
            <div className="mt-1.5">{setupButton(experiment.id)}</div>

            <div className="mt-2">
              <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Completion criteria (from recorded actions)</div>
              <ul className="mt-1 space-y-1">
                {progress.criteria.map((criterion) => (
                  <li
                    key={criterion.id}
                    className={cn(
                      "flex items-start gap-1.5 rounded border px-2 py-1.5 text-[9px] leading-snug",
                      criterion.complete
                        ? "border-signal/35 bg-signal/[0.04]"
                        : "border-line/60 bg-void/20",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                        criterion.complete ? "border-signal/50 text-signal" : "border-line text-ink-faint",
                      )}
                    >
                      {criterion.complete ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />}
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block font-medium", criterion.complete ? "text-ink" : "text-ink-muted")}>
                        {criterion.label}{" "}
                        <span className={criterion.complete ? "text-signal" : "text-ink-faint"}>
                          ({criterion.complete ? "Complete" : "Not yet"})
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[8px] leading-snug text-ink-faint">{criterion.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <Collapsible
              title="Instructions, learning objectives & background"
              description="Expand for step-by-step guidance and the concepts behind this experiment."
              defaultOpen={index === 0}
              className="mt-2"
            >
              <div className="space-y-2">
                <div>
                  <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Learning objectives</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
                    {experiment.learningObjectives.map((objective, index) => (
                      <li key={index}>{objective}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Steps</div>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-[9px] leading-relaxed text-ink-muted">
                    {experiment.instructions.map((instruction, index) => (
                      <li key={index}>{instruction}</li>
                    ))}
                  </ol>
                </div>
                <p className="rounded border border-line bg-void/25 px-2 py-1.5 text-[9px] leading-relaxed text-ink-muted">
                  {experiment.explanation}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {EXPERIMENT_CONCEPT_IDS[experiment.id].map((conceptId) => (
                    <ConceptLinkButton key={conceptId} explanationId={conceptId} />
                  ))}
                </div>
              </div>
            </Collapsible>
            <LabelMuted className="mt-1.5 block">
              {progress.completed
                ? "All criteria met from your recorded actions. Review the assumptions and limitations in the relevant tab before interpreting results."
                : `Recorded actions only: ${progress.completedCount} of ${progress.totalCount} criteria complete.`}
            </LabelMuted>
          </SectionCard>
        );
      })}
    </div>
  );
}
