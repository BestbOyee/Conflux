"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock3,
  FlaskConical,
  GraduationCap,
  HelpCircle,
  Play,
  RotateCcw,
} from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SCENARIO_SUMMARIES } from "@/lib/scenarios/scenarioRegistry";
import { ALL_TUTORIAL_MISSIONS } from "@/lib/tutorial/allTutorialMissions";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type { TutorialMission } from "@/types/tutorial";
import { useAcademyLauncher } from "./useAcademyLauncher";

type MissionStatus = "completed" | "in-progress" | "not-started";

const STATUS_BADGES: Record<MissionStatus, { label: string; className: string }> = {
  completed: { label: "Completed", className: "cf-badge cf-badge-operational" },
  "in-progress": { label: "In progress", className: "cf-badge cf-badge-selected" },
  "not-started": { label: "Not started", className: "cf-badge cf-badge-inactive" },
};

/**
 * CONFLUX Academy home. Six guided missions over the real simulation engine
 * and registered scenarios. Clearly separate from normal open-ended
 * experiments; progress can be resumed, replayed, or reset independently.
 */
export function AcademyCatalog() {
  const router = useRouter();
  const progress = useTutorialStore((state) => state.progress);
  const resetProgress = useTutorialStore((state) => state.resetProgress);
  const setWhatAmILookingAtOpen = useInterfaceStore((state) => state.setWhatAmILookingAtOpen);
  const notify = useFeedbackStore((state) => state.notify);
  const { startMission, replayMission, resumeMission } = useAcademyLauncher();
  const [confirmReset, setConfirmReset] = useState(false);

  const completedCount = ALL_TUTORIAL_MISSIONS.filter((mission) =>
    progress.completedMissionIds.includes(mission.id),
  ).length;
  const activeMission = ALL_TUTORIAL_MISSIONS.find(
    (mission) =>
      progress.activeMissionId === mission.id &&
      progress.activeStepId !== null &&
      !progress.completedMissionIds.includes(mission.id),
  ) ?? null;

  const statusFor = (mission: TutorialMission): MissionStatus => {
    if (progress.completedMissionIds.includes(mission.id)) return "completed";
    if (progress.activeMissionId === mission.id && progress.activeStepId !== null) {
      return "in-progress";
    }
    return "not-started";
  };

  const scenarioName = (scenarioId: string | undefined): string | null => {
    if (scenarioId === undefined) return null;
    if (scenarioId === "working-scenario") return "Working scenario";
    return SCENARIO_SUMMARIES.find((summary) => summary.id === scenarioId)?.name ?? scenarioId;
  };

  return (
    <div className="h-full overflow-y-auto" data-explain-id="academy-catalog">
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-4 sm:px-6">
        <header className="cf-panel p-4 sm:p-5" data-explain-id="academy-catalog">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 max-w-3xl">
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-accent">
                <GraduationCap aria-hidden="true" className="h-4 w-4" />
                CONFLUX Academy
              </div>
              <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-ink">
                Learn space infrastructure by running the real simulation
              </h1>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
                Six short interactive missions guide you from reading the 3D Earth to disrupting a
                network, measuring resilience, and comparing redesigned constellations. Every step
                is validated against the actual application state; nothing here is a static slide
                deck or fake demonstration.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="cf-badge cf-badge-selected">Academy = guided tutorial</span>
                <span className="cf-badge">Experiments = open-ended normal experiments</span>
                <span className="text-[9px] leading-snug text-ink-faint">
                  Missions reuse registered scenarios from the scenario registry.
                </span>
              </div>
            </div>

            <div className="w-full max-w-xs shrink-0 rounded-lg border border-line bg-void/35 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="cf-section-label">Tutorial progress</span>
                <span className="font-mono text-[11px] tabular-nums text-ink">
                  {completedCount}/{ALL_TUTORIAL_MISSIONS.length}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-accent/80 transition-[width] duration-200 motion-reduce:transition-none"
                  style={{ width: `${(completedCount / ALL_TUTORIAL_MISSIONS.length) * 100}%` }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {activeMission !== null ? (
                  <button
                    type="button"
                    onClick={() => resumeMission(activeMission.id)}
                    className="cf-btn cf-btn-primary h-8 flex-1"
                  >
                    <Play aria-hidden="true" className="h-3 w-3" />
                    Resume mission
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setWhatAmILookingAtOpen(true)}
                  className="cf-btn h-8"
                >
                  <HelpCircle aria-hidden="true" className="h-3 w-3" />
                  What am I looking at?
                </button>
              </div>
              <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
                Progress is saved in this browser separately from simulation state and saved
                scenario configurations.
              </p>
            </div>
          </div>
        </header>

        <section className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]" aria-label="Academy missions">
          <div className="space-y-3">
            {[...ALL_TUTORIAL_MISSIONS]
              .sort((left, right) => left.order - right.order)
              .map((mission) => {
                const status = statusFor(mission);
                const badge = STATUS_BADGES[status];
                const linkedScenario = scenarioName(mission.linkedScenarioId);
                return (
                  <article
                    key={mission.id}
                    className="cf-panel p-4"
                    data-explain-id="mission-card"
                    aria-label={`Academy mission ${mission.order}: ${mission.title}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-accent/30 bg-accent/[0.08] font-mono text-[10px] font-semibold text-accent-strong">
                            {mission.order}
                          </span>
                          <span className={badge.className}>{badge.label}</span>
                          <span className="cf-badge normal-case tracking-normal">Academy mission</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[9px] text-ink-faint">
                            <Clock3 aria-hidden="true" className="h-3 w-3" />~{mission.estimatedMinutes} min
                          </span>
                        </div>
                        <h2 className="mt-2 text-[15px] font-semibold tracking-tight text-ink">
                          {mission.title}
                        </h2>
                        <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-accent/85">
                          {mission.tagline}
                        </p>
                        <p className="mt-1.5 max-w-2xl text-[11px] leading-relaxed text-ink-muted">
                          {mission.summary}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {status === "in-progress" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => resumeMission(mission.id)}
                              className="cf-btn cf-btn-primary h-8"
                            >
                              <Play aria-hidden="true" className="h-3 w-3" />
                              Resume mission
                            </button>
                            <button
                              type="button"
                              onClick={() => replayMission(mission.id)}
                              className="cf-btn h-8"
                            >
                              <RotateCcw aria-hidden="true" className="h-3 w-3" />
                              Replay
                            </button>
                          </>
                        ) : status === "completed" ? (
                          <button
                            type="button"
                            onClick={() => replayMission(mission.id)}
                            className="cf-btn h-8"
                          >
                            <RotateCcw aria-hidden="true" className="h-3 w-3" />
                            Replay mission
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startMission(mission.id)}
                            className="cf-btn cf-btn-primary h-8"
                          >
                            <Play aria-hidden="true" className="h-3 w-3" />
                            Start mission
                            <ArrowRight aria-hidden="true" className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <div className="cf-panel-inset p-2.5">
                        <h3 className="cf-section-label">What you will be able to do</h3>
                        <p className="mt-1 text-[10px] leading-relaxed text-ink-muted">{mission.outcome}</p>
                        {linkedScenario !== null ? (
                          <div className="mt-2 border-t border-line/60 pt-2">
                            <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                              <FlaskConical aria-hidden="true" className="h-3 w-3" />
                              Tutorial exercise using a registered scenario
                            </div>
                            <div className="mt-0.5 text-[10px] font-medium text-ink">{linkedScenario}</div>
                            <div className="mt-0.5 font-mono text-[9px] text-ink-faint">
                              {mission.linkedScenarioId}
                            </div>
                          </div>
                        ) : (
                          <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
                            Uses your current simulation scenario, or loads The Global Ground Network
                            if no ground stations are present.
                          </p>
                        )}
                      </div>

                      <div className="cf-panel-inset p-2.5">
                        <h3 className="cf-section-label">Steps · {mission.steps.length}</h3>
                        <ol className="mt-1.5 space-y-1">
                          {mission.steps.map((step, index) => {
                            const skipped = progress.skippedStepIds.includes(step.id);
                            const current = progress.activeMissionId === mission.id && progress.activeStepId === step.id;
                            const complete =
                              status === "completed" ||
                              (progress.activeMissionId === mission.id &&
                                mission.steps.findIndex((entry) => entry.id === step.id) <
                                  mission.steps.findIndex((entry) => entry.id === progress.activeStepId));
                            return (
                              <li
                                key={step.id}
                                className="flex items-center gap-1.5 text-[10px] leading-snug"
                              >
                                {complete ? (
                                  <CheckCircle2 aria-hidden="true" className="h-3 w-3 shrink-0 text-signal" />
                                ) : (
                                  <Circle aria-hidden="true" className="h-3 w-3 shrink-0 text-ink-faint" />
                                )}
                                <span className={current ? "text-accent-strong" : "text-ink-muted"}>
                                  {index + 1}. {step.title}
                                </span>
                                {skipped ? <span className="text-[8px] text-warn">skipped</span> : null}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    </div>

                    {mission.concepts.length > 0 ? (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <span className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">Concepts</span>
                        {mission.concepts.map((conceptId) => (
                          <ExplanationButton key={conceptId} explanationId={conceptId} mode="chip" />
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })}
          </div>

          <aside className="space-y-3">
            <section className="cf-panel p-3.5">
              <div className="flex items-center gap-2">
                <BookOpen aria-hidden="true" className="h-4 w-4 text-accent" />
                <h2 className="text-[12px] font-semibold text-ink">How Academy works</h2>
              </div>
              <ul className="mt-2.5 space-y-2 text-[10px] leading-relaxed text-ink-muted">
                <li>
                  <span className="font-medium text-ink">1. Read the short instruction.</span> The
                  card highlights the real control or object to use.
                </li>
                <li>
                  <span className="font-medium text-ink">2. interact with the real app.</span> Rotate
                  the globe, select a satellite, disable it, open analytics, or run the optimizer.
                </li>
                <li>
                  <span className="font-medium text-ink">3. Continue after validation.</span> Continue
                  unlocks only when the engine state or your real action satisfies the step.
                </li>
              </ul>
              <p className="mt-2.5 text-[9px] leading-relaxed text-ink-faint">
                You can pause or exit at any time. Resume from this page. Optional steps can be
                skipped; core interaction steps cannot.
              </p>
            </section>

            <section className="cf-panel p-3.5">
              <h2 className="text-[12px] font-semibold text-ink">Tutorial vs experiment</h2>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-muted">
                Academy missions are guided tutorials with validated steps and progress. Normal
                experiments in the Experiments workspace are open-ended investigations of the same
                scenarios.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => router.push("/experiments")}
                  className="cf-btn h-8"
                >
                  <FlaskConical aria-hidden="true" className="h-3 w-3" />
                  Open experiments
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/simulation")}
                  className="cf-btn h-8"
                >
                  Open simulation
                </button>
              </div>
            </section>

            <section className="cf-panel p-3.5">
              <h2 className="text-[12px] font-semibold text-ink">Starting a mission</h2>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-muted">
                Starting or replaying a mission may load its linked registered experiment and reset
                simulated time to T+00:00:00. An in-memory working scenario is not preserved.
                Saved scenario configurations are never modified by tutorial progress.
              </p>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="cf-btn h-8 mt-2.5"
              >
                <RotateCcw aria-hidden="true" className="h-3 w-3" />
                Reset tutorial progress
              </button>
            </section>
          </aside>
        </section>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset tutorial progress?"
        description="This clears completed Academy missions, skipped steps, and the saved tutorial position. Simulation state and saved scenario configurations are not changed."
        confirmLabel="Reset progress"
        onConfirm={() => {
          resetProgress();
          setConfirmReset(false);
          notify({
            kind: "info",
            message: "Tutorial progress reset.",
            detail: "Simulation state and saved scenarios were not changed.",
          });
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
