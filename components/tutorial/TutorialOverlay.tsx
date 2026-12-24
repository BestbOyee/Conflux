"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  X,
} from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { ALL_TUTORIAL_MISSIONS } from "@/lib/tutorial/allTutorialMissions";
import {
  getMissionById,
  getMissionStep,
  getNextMissionId,
  isStepSkippable,
} from "@/lib/tutorial/tutorialEngine";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type {
  TutorialMission,
  TutorialProgress,
  TutorialStep,
  TutorialTarget,
} from "@/types/tutorial";
import { useAcademyLauncher } from "./useAcademyLauncher";

interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function sameRect(left: RectBox | null, right: RectBox | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  return (
    Math.abs(left.left - right.left) < 1 &&
    Math.abs(left.top - right.top) < 1 &&
    Math.abs(left.width - right.width) < 1 &&
    Math.abs(left.height - right.height) < 1
  );
}

function findVisibleTarget(target: TutorialTarget | undefined): HTMLElement | null {
  if (target === undefined || typeof document === "undefined") return null;
  for (const selector of target.selectors) {
    let elements: NodeListOf<HTMLElement>;
    try {
      elements = document.querySelectorAll<HTMLElement>(selector);
    } catch {
      continue;
    }
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const intersectsViewport =
        rect.right > 0 && rect.bottom > 0 && rect.left < viewportWidth && rect.top < viewportHeight;
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        intersectsViewport &&
        element.getClientRects().length > 0 &&
        window.getComputedStyle(element).visibility !== "hidden"
      ) {
        return element;
      }
    }
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function cardPlacement(rect: RectBox | null, cardHeight: number): CSSProperties {
  const cardWidth = 352;
  if (typeof window === "undefined") {
    return { right: 12, bottom: 12, width: cardWidth };
  }
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const margin = 12;
  const gap = 12;
  const pad = 8;
  const isMobile = viewportWidth < 640;

  if (rect === null) {
    if (isMobile) {
      return { left: margin, right: margin, bottom: margin, maxHeight: "60dvh" };
    }
    return { right: margin, bottom: margin, width: cardWidth, maxHeight: viewportHeight - margin * 2 };
  }

  if (isMobile) {
    const targetCenterY = rect.top + rect.height / 2;
    const placeAtTop = targetCenterY > viewportHeight * 0.55;
    if (placeAtTop) {
      return {
        top: 62,
        left: margin,
        right: margin,
        maxHeight: Math.max(160, rect.top - 62 - gap),
      };
    }
    return {
      left: margin,
      right: margin,
      bottom: margin,
      maxHeight: Math.max(160, viewportHeight - rect.top - rect.height - margin - gap),
    };
  }

  const rightSpace = viewportWidth - rect.left - rect.width - pad;
  const leftSpace = rect.left - pad;
  const belowSpace = viewportHeight - rect.top - rect.height - pad;
  const aboveSpace = rect.top - pad;
  const height = Math.min(cardHeight > 0 ? cardHeight : 320, viewportHeight - margin * 2);
  const vertical = clamp(rect.top, margin, viewportHeight - height - margin);
  const width = Math.min(cardWidth, viewportWidth - margin * 2);

  if (rightSpace >= width + gap + margin) {
    return { left: rect.left + rect.width + pad + gap, top: vertical, width, maxHeight: viewportHeight - margin * 2 };
  }
  if (leftSpace >= width + gap + margin) {
    return { left: rect.left - pad - gap - width, top: vertical, width, maxHeight: viewportHeight - margin * 2 };
  }
  const left = clamp(rect.left, margin, viewportWidth - width - margin);
  if (belowSpace >= 220) {
    return {
      left,
      top: rect.top + rect.height + pad + gap,
      width,
      maxHeight: Math.max(160, viewportHeight - (rect.top + rect.height) - pad - gap - margin),
    };
  }
  if (aboveSpace >= 220) {
    return {
      left,
      top: Math.max(margin, rect.top - pad - gap - height),
      width,
      maxHeight: Math.max(160, aboveSpace - gap),
    };
  }
  return { right: margin, bottom: margin, width, maxHeight: viewportHeight - margin * 2 };
}

function PausedPill({ mission }: { mission: TutorialMission }) {
  const resumeSession = useTutorialStore((state) => state.resumeSession);
  return (
    <div className="fixed bottom-3 left-3 z-[75] max-w-[calc(100vw-1.5rem)]">
      <button
        type="button"
        onClick={resumeSession}
        className="cf-btn cf-btn-primary h-9 border-accent/45 bg-abyss/95 px-3 text-[11px] shadow-lg shadow-black/40 backdrop-blur"
      >
        <Play aria-hidden="true" className="h-3.5 w-3.5" />
        Resume Academy: {mission.title}
      </button>
    </div>
  );
}

function MissionCompleteCard({
  mission,
  progress,
}: {
  mission: TutorialMission;
  progress: TutorialProgress;
}) {
  const router = useRouter();
  const exit = useTutorialStore((state) => state.exit);
  const { startMission, replayMission } = useAcademyLauncher();
  const nextMissionId = getNextMissionId(mission.id);
  const nextMission = getMissionById(nextMissionId);
  const missionStepIds = new Set(mission.steps.map((step) => step.id));
  const skippedCount = progress.skippedStepIds.filter((stepId) => missionStepIds.has(stepId)).length;

  const openAcademy = (): void => {
    exit();
    router.push("/academy");
  };

  return (
    <section
      aria-label="Academy mission complete"
      role="dialog"
      aria-modal="false"
      className="cf-scroll-region fixed bottom-3 left-3 right-3 z-[85] max-h-[70dvh] overflow-y-auto rounded-lg border border-signal/35 bg-abyss/97 p-4 shadow-2xl shadow-black/55 backdrop-blur sm:left-auto sm:w-[23rem]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-signal/35 bg-signal/10">
            <Trophy aria-hidden="true" className="h-4 w-4 text-signal" />
          </div>
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-signal">
              Academy mission complete
            </div>
            <h2 className="mt-0.5 text-[13px] font-semibold text-ink">{mission.title}</h2>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close mission complete"
          onClick={exit}
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-ink-muted" aria-live="polite">
        {mission.completionSummary}
      </p>
      {skippedCount > 0 ? (
        <p className="mt-1.5 text-[9px] text-warn">
          {skippedCount} optional {skippedCount === 1 ? "step was" : "steps were"} skipped.
        </p>
      ) : null}

      {mission.concepts.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {mission.concepts.map((conceptId) => (
            <ExplanationButton key={conceptId} explanationId={conceptId} mode="chip" />
          ))}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {nextMission !== null ? (
          <button
            type="button"
            onClick={() => startMission(nextMission.id)}
            className="cf-btn cf-btn-primary h-8 flex-1"
          >
            Next mission
            <ArrowRight aria-hidden="true" className="h-3 w-3" />
          </button>
        ) : (
          <button type="button" onClick={openAcademy} className="cf-btn cf-btn-primary h-8 flex-1">
            <GraduationCap aria-hidden="true" className="h-3.5 w-3.5" />
            Open Academy
          </button>
        )}
        <button
          type="button"
          onClick={() => replayMission(mission.id)}
          className="cf-btn h-8"
        >
          <RotateCcw aria-hidden="true" className="h-3 w-3" />
          Replay mission
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {nextMission !== null ? (
          <button type="button" onClick={openAcademy} className="cf-btn h-7 text-[9px]">
            Academy catalog
          </button>
        ) : null}
        <button type="button" onClick={exit} className="cf-btn h-7 text-[9px]">
          Explore freely
        </button>
        <span className="text-[9px] leading-snug text-ink-faint">
          This was a guided Academy mission using the real experiment engine.
        </span>
      </div>
    </section>
  );
}

function ActiveStepCard({
  mission,
  step,
  progress,
}: {
  mission: TutorialMission;
  step: TutorialStep;
  progress: TutorialProgress;
}) {
  const pause = useTutorialStore((state) => state.pause);
  const exit = useTutorialStore((state) => state.exit);
  const continueStep = useTutorialStore((state) => state.continueStep);
  const skipStep = useTutorialStore((state) => state.skipStep);
  const activeScenarioId = useSimulationStore((state) => state.activeScenarioId);
  const satelliteCount = useSimulationStore((state) => state.simulationState.satellites.length);
  const stationCount = useSimulationStore((state) => state.simulationState.groundStations.length);
  const [rect, setRect] = useState<RectBox | null>(null);
  const [cardHeight, setCardHeight] = useState(320);
  const cardRef = useRef<HTMLDivElement>(null);

  const stepIndex = mission.steps.findIndex((entry) => entry.id === step.id);
  const stepNumber = stepIndex >= 0 ? stepIndex + 1 : 1;
  const requirement = step.simulationRequirement;
  const requirementMet =
    requirement === undefined ||
    ((requirement.scenarioId === undefined || requirement.scenarioId === activeScenarioId) &&
      (requirement.minSatellites === undefined || satelliteCount >= requirement.minSatellites) &&
      (requirement.minGroundStations === undefined ||
        stationCount >= requirement.minGroundStations));

  useEffect(() => {
    let active = true;
    const measure = (): void => {
      if (!active) return;
      const targetElement = findVisibleTarget(step.target);
      if (targetElement === null) {
        setRect((previous) => (previous === null ? previous : null));
      } else {
        const bounding = targetElement.getBoundingClientRect();
        const next: RectBox = {
          left: bounding.left,
          top: bounding.top,
          width: bounding.width,
          height: bounding.height,
        };
        setRect((previous) => (sameRect(previous, next) ? previous : next));
      }
      const height = cardRef.current?.offsetHeight ?? 0;
      if (height > 0) {
        setCardHeight((previous) => (Math.abs(previous - height) < 1 ? previous : height));
      }
    };

    const initialTarget = findVisibleTarget(step.target);
    if (initialTarget !== null && typeof initialTarget.scrollIntoView === "function") {
      initialTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    measure();
    const interval = window.setInterval(measure, 300);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && cardRef.current !== null) {
      observer = new ResizeObserver(measure);
      observer.observe(cardRef.current);
    }
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      observer?.disconnect();
    };
  }, [step.id, step.target, progress.stepComplete]);

  const style = cardPlacement(rect, cardHeight);
  const progressPercent = Math.round((stepNumber / Math.max(1, mission.steps.length)) * 100);

  return (
    <>
      {rect !== null ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[80] rounded-md border-2 border-accent/85 motion-safe:animate-pulse"
          style={{
            left: Math.max(4, rect.left - 7),
            top: Math.max(4, rect.top - 7),
            width: rect.width + 14,
            height: rect.height + 14,
            boxShadow: "0 0 0 9999px rgba(2, 4, 10, 0.5)",
          }}
        />
      ) : null}

      <section
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-label={`Academy tutorial: ${mission.title}`}
        data-explain-id="tutorial-card"
        className="cf-panel cf-scroll-region pointer-events-auto fixed z-[85] overflow-y-auto border-accent/35 bg-abyss/97 p-3.5 shadow-2xl shadow-black/60 backdrop-blur"
        style={style}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-accent">
              <GraduationCap aria-hidden="true" className="h-3 w-3 shrink-0" />
              <span className="truncate">
                Academy · Mission {mission.order} of {ALL_TUTORIAL_MISSIONS.length}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[10px] font-medium text-ink-muted">
              {mission.title}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              aria-label="Pause tutorial"
              title="Pause tutorial"
              onClick={pause}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
            >
              <Pause aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Exit tutorial"
              title="Exit tutorial (progress is saved)"
              onClick={exit}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-2.5">
          <div className="flex items-center justify-between gap-2 font-mono text-[9px] text-ink-faint">
            <span>
              Step {stepNumber} of {mission.steps.length}
            </span>
            <span>{progressPercent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Mission step progress"
            aria-valuemin={0}
            aria-valuemax={mission.steps.length}
            aria-valuenow={stepNumber}
            className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]"
          >
            <div
              className="h-full rounded-full bg-accent/80 transition-[width] duration-200 motion-reduce:transition-none"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <div aria-live="polite">
          <h2 className="mt-3 text-[13px] font-semibold leading-snug text-ink">{step.title}</h2>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink">{step.instruction}</p>
          {step.detail !== undefined ? (
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-muted">{step.detail}</p>
          ) : null}
        </div>

        {step.explanationIds !== undefined && step.explanationIds.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">Concepts</span>
            {step.explanationIds.map((explanationId) => (
              <ExplanationButton key={explanationId} explanationId={explanationId} mode="chip" />
            ))}
          </div>
        ) : null}

        {!requirementMet && step.simulationRequirement !== undefined ? (
          <p className="mt-2.5 rounded border border-warn/35 bg-warn/[0.07] px-2 py-1.5 text-[10px] leading-relaxed text-warn">
            This step needs {step.simulationRequirement.description} Restart this mission from
            CONFLUX Academy to load the right scenario.
          </p>
        ) : null}

        {progress.stepComplete ? (
          <p className="mt-2.5 flex items-start gap-1.5 rounded border border-signal/30 bg-signal/[0.08] px-2 py-1.5 text-[10px] leading-relaxed text-signal">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
            <span>Validated: {step.completionMessage}</span>
          </p>
        ) : step.hint !== undefined ? (
          <p className="mt-2.5 text-[9px] leading-relaxed text-ink-faint">{step.hint}</p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={continueStep}
            disabled={!progress.stepComplete}
            className="cf-btn cf-btn-primary h-8 flex-1 text-[11px] disabled:cursor-not-allowed"
          >
            Continue
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
          {!progress.stepComplete && isStepSkippable(step) ? (
            <button type="button" onClick={skipStep} className="cf-btn h-8">
              Skip step
            </button>
          ) : null}
        </div>
        <p className="mt-1.5 text-[9px] leading-snug text-ink-faint">
          {progress.stepComplete
            ? "Continue advances to the next guided step."
            : "Continue unlocks only after the real action or state is validated."}
        </p>
      </section>
    </>
  );
}

/**
 * Compact guided overlay. Spotlight and card are presentation only; the
 * application remains usable while Academy is active.
 */
export function TutorialOverlay() {
  const progress = useTutorialStore((state) => state.progress);
  const mission = getMissionById(progress.activeMissionId);
  if (mission === null) return null;
  if (progress.paused) return <PausedPill mission={mission} />;
  if (!progress.overlayVisible) return null;
  if (progress.activeStepId === null) {
    return <MissionCompleteCard mission={mission} progress={progress} />;
  }
  const step = getMissionStep(mission.id, progress.activeStepId);
  if (step === null) return null;
  return <ActiveStepCard mission={mission} step={step} progress={progress} />;
}
