"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Orbit, X } from "lucide-react";
import { useClientReady } from "@/hooks/useClientReady";
import { MISSING_SATELLITE_EXPERIMENT_ID } from "@/lib/scenarios/disruptionExperiments";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

const STORAGE_KEY = "conflux:onboarding-dismissed:v1";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * First-time guidance. Appears once until dismissed, is reachable again from
 * the header help button, and recommends the simplest guided experiment.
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

  const open = onboardingOpen || (ready && !onboardingDismissed && !readDismissed());

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") dismissOnboarding();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, dismissOnboarding]);

  if (!open) return null;

  const startExperiment = (): void => {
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
      detail: "Select a satellite, then disable it from the inspector.",
    });
  };

  const openExperiments = (): void => {
    dismissOnboarding();
    setWorkspaceMode("experiments");
    router.push("/experiments");
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center overflow-y-auto p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      aria-describedby="onboarding-message"
    >
      <button
        type="button"
        aria-label="Dismiss welcome guide"
        className="absolute inset-0 cursor-pointer bg-black/70 backdrop-blur-sm"
        onClick={() => dismissOnboarding()}
      />
      <div className="cf-panel relative z-10 my-auto w-full max-w-xl border-line-strong bg-panel p-5 shadow-2xl shadow-black/60">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/[0.08]">
              <Orbit aria-hidden="true" className="h-4.5 w-4.5 text-accent" strokeWidth={1.75} />
            </div>
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-accent">
                Welcome to CONFLUX
              </div>
              <h2 id="onboarding-title" className="mt-0.5 text-[16px] font-semibold tracking-tight text-ink">
                Space infrastructure is an interconnected system
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss welcome guide"
            onClick={() => dismissOnboarding()}
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-white/5 hover:text-ink"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <p id="onboarding-message" className="mt-3 text-[12px] leading-relaxed text-ink">
          When one component changes, the consequences can spread throughout the network.
          CONFLUX simulates satellites, ground stations, and their live communication links so
          you can see those consequences directly.
        </p>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {[
            {
              title: "Read the 3D Earth",
              body: "The globe is the live orbital model. Drag to rotate, scroll or pinch to zoom. Links appear only when the network model permits them.",
            },
            {
              title: "Select any object",
              body: "Click or tap a satellite, ground station, or link to inspect it. Use the kind lists and filters in Infrastructure to inspect without the 3D view.",
            },
            {
              title: "Control time",
              body: "Play, pause, change the time rate, and reset below the viewport. Events apply once at their simulation time; history is not scrubbed.",
            },
            {
              title: "Introduce a disruption",
              body: "Disable a satellite, station, or link from its inspector or the Disruption panel. Then inspect affected links and the event causal chain.",
            },
          ].map((item) => (
            <div key={item.title} className="cf-panel-inset p-2.5">
              <div className="text-[11px] font-semibold text-ink">{item.title}</div>
              <p className="mt-0.5 text-[10px] leading-relaxed text-ink-muted">{item.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 rounded-md border border-accent/25 bg-accent/[0.05] p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-accent-strong">
            <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
            Recommended first experiment
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">The Missing Satellite</span> takes about two
            minutes: disable one satellite and trace which links, stations, and coverage change.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" autoFocus onClick={startExperiment} className="cf-btn cf-btn-primary">
              Start The Missing Satellite
            </button>
            <button type="button" onClick={openExperiments} className="cf-btn">
              Browse experiments
            </button>
            <button type="button" onClick={() => dismissOnboarding()} className="cf-btn">
              Explore on my own
            </button>
          </div>
        </div>

        <p className="mt-3 text-[9px] leading-relaxed text-ink-faint">
          You can reopen this guide at any time from the help button in the header.
        </p>
      </div>
    </div>
  );
}
