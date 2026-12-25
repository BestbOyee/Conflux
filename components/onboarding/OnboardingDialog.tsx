"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { DraftingCompass, FlaskConical, GraduationCap, Orbit, X } from "lucide-react";
import { useClientReady } from "@/hooks/useClientReady";
import { MISSING_SATELLITE_EXPERIMENT_ID } from "@/lib/scenarios/disruptionExperiments";
import { environmentHref } from "@/lib/navigation/environments";
import { useDesignStore } from "@/store/designStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import { useAcademyLauncher } from "@/components/tutorial/useAcademyLauncher";

const STORAGE_KEY = "conflux:onboarding-dismissed:v1";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * First-time guidance. Non-blocking and dismissible; appears once until
 * dismissed and is reachable again from the header help button. Offers the
 * three entry points: Start Learning, Explore a Simulation, and Start Building.
 * Skipping keeps onboarding accessible later from the ? button.
 */
export function OnboardingDialog() {
  const router = useRouter();
  const ready = useClientReady();
  const onboardingOpen = useInterfaceStore((state) => state.onboardingOpen);
  const onboardingDismissed = useInterfaceStore((state) => state.onboardingDismissed);
  const dismissOnboarding = useInterfaceStore((state) => state.dismissOnboarding);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const clearAnalysisVisuals = useInterfaceStore((state) => state.clearAnalysisVisuals);
  const loadScenario = useSimulationStore((state) => state.loadScenario);
  const notify = useFeedbackStore((state) => state.notify);
  const { startMission } = useAcademyLauncher();

  const open = onboardingOpen || (ready && !onboardingDismissed && !readDismissed());

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") dismissOnboarding();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, dismissOnboarding]);

  // If a learner is already in an active Academy mission, do not cover it with
  // the welcome card when both states overlap.
  const tutorialActive = useTutorialStore(
    (state) =>
      state.progress.activeMissionId !== null &&
      state.progress.overlayVisible &&
      !state.progress.paused,
  );

  if (!open || tutorialActive) return null;

  const startLearning = (): void => {
    dismissOnboarding();
    startMission("space-environment");
  };

  const startSimulation = (): void => {
    dismissOnboarding();
    clearAnalysisVisuals();
    selectEntity(null);
    loadScenario(MISSING_SATELLITE_EXPERIMENT_ID);
    setWorkspaceMode("simulation");
    setInspectorTab("inspect");
    router.push("/simulation");
    notify({
      kind: "info",
      message: "The Missing Satellite loaded.",
      detail: "Select a satellite, then disable it from the inspector. This is a normal experiment.",
    });
  };

  const startBuilding = (): void => {
    dismissOnboarding();
    const designStore = useDesignStore.getState();
    if (designStore.currentDesign === null) {
      designStore.startFromBaseline();
    }
    setWorkspaceMode("design");
    setInspectorTab("inspect");
    router.push(environmentHref("engineering", "designer"));
    notify({
      kind: "info",
      message: "Engineering Designer open.",
      detail: "Edit the baseline infrastructure and evaluate it in isolation; the active simulation is unchanged.",
    });
  };

  const skip = (): void => {
    dismissOnboarding();
  };

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="onboarding-title"
      aria-describedby="onboarding-message"
      data-explain-id="onboarding"
      className="cf-scroll-region fixed bottom-3 left-3 right-3 z-[65] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-lg border border-line-strong bg-abyss/97 p-4 shadow-2xl shadow-black/60 backdrop-blur sm:left-auto sm:right-4 sm:w-[25rem]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/[0.08]">
            <Orbit aria-hidden="true" className="h-4.5 w-4.5 text-accent" strokeWidth={1.75} />
          </div>
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-accent">
              Welcome to CONFLUX
            </div>
            <h2 id="onboarding-title" className="mt-0.5 text-[15px] font-semibold tracking-tight text-ink">
              Explore interconnected space infrastructure
            </h2>
          </div>
        </div>
        <button
          type="button"
          aria-label="Dismiss welcome guide"
          onClick={dismissOnboarding}
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <p id="onboarding-message" className="mt-3 text-[12px] leading-relaxed text-ink-muted">
        Choose how to begin. You can skip this guide and reopen it later from the ? button.
      </p>

      <div className="mt-3.5 space-y-2">
        <button
          type="button"
          autoFocus
          onClick={startLearning}
          className="cf-btn cf-btn-primary h-10 w-full justify-start px-3 text-left"
        >
          <GraduationCap aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="min-w-0">
            <span className="block text-[11px] font-medium">Start Learning</span>
            <span className="block text-[10px] text-accent/75">
              Begin the introductory guided tutorial
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={startSimulation}
          className="cf-btn h-10 w-full justify-start px-3 text-left"
        >
          <FlaskConical aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="min-w-0">
            <span className="block text-[11px] font-medium">Explore a Simulation</span>
            <span className="block text-[10px] text-ink-faint">
              Open The Missing Satellite — about two minutes
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={startBuilding}
          className="cf-btn h-10 w-full justify-start px-3 text-left"
        >
          <DraftingCompass aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="min-w-0">
            <span className="block text-[11px] font-medium">Start Building</span>
            <span className="block text-[10px] text-ink-faint">
              Open the Infrastructure Designer with a baseline design
            </span>
          </span>
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={skip}
          className="cursor-pointer text-[10px] text-ink-faint transition-colors hover:text-ink-muted"
        >
          Skip for now
        </button>
        <span className="text-[9px] text-ink-faint">Tutorial guidance is optional.</span>
      </div>
    </section>
  );
}
