"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useSimulationClockDriver } from "@/hooks/useSimulationClock";
import { pickDefaultEntitySelection } from "@/lib/simulation/selection/defaultEntity";
import { environmentForPathname } from "@/lib/navigation/environments";
import { recordRecentEnvironment } from "@/lib/storage/recentWorkStorage";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { ExplanationDialog } from "@/components/education/ExplanationDialog";
import { WhatAmILookingAt } from "@/components/education/WhatAmILookingAt";
import { OnboardingDialog } from "@/components/onboarding/OnboardingDialog";
import { ToastRegion } from "@/components/ui/ToastRegion";
import { TutorialOverlay } from "@/components/tutorial/TutorialOverlay";
import { TutorialProvider } from "@/components/tutorial/TutorialProvider";
import { AutonomyRuntimeTicker } from "@/components/autonomy/AutonomyRuntimeTicker";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

/**
 * Application shell: persistent navigation, page header, feedback region,
 * onboarding guide, and the single requestAnimationFrame driver for the
 * simulation clock. The driver lives here so simulated time keeps running
 * while the user visits other sections.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  useSimulationClockDriver();
  const pathname = usePathname();

  const isSidebarOpen = useInterfaceStore((state) => state.isSidebarOpen);
  const workspaceMode = useInterfaceStore((state) => state.workspaceMode);
  const setSidebarOpen = useInterfaceStore((state) => state.setSidebarOpen);
  const applySavedLayerPreferences = useInterfaceStore(
    (state) => state.applySavedLayerPreferences,
  );
  const activeScenarioId = useSimulationStore((state) => state.activeScenarioId);
  const lastScenarioIdRef = useRef(activeScenarioId);

  useEffect(() => {
    applySavedLayerPreferences();
    useEarthStore.getState().applySavedSettings();
  }, [applySavedLayerPreferences]);

  // Record the last canonical environment for the landing screen resume card.
  useEffect(() => {
    const environment = environmentForPathname(pathname, workspaceMode);
    if (environment !== null) recordRecentEnvironment(environment);
  }, [pathname, workspaceMode]);

  // Clean teardown on scenario change: old highlights and selections must not
  // leak into the new scenario. Pick a fresh default connected to the new state.
  useEffect(() => {
    if (lastScenarioIdRef.current === activeScenarioId) {
      return;
    }
    lastScenarioIdRef.current = activeScenarioId;
    const simulationState = useSimulationStore.getState().simulationState;
    const iface = useInterfaceStore.getState();
    iface.clearAnalysisVisuals();
    iface.selectEntity(
      pickDefaultEntitySelection(
        simulationState.satellites,
        simulationState.groundStations,
        simulationState.links,
      ),
    );
  }, [activeScenarioId]);

  useEffect(() => {
    if (!isSidebarOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSidebarOpen, setSidebarOpen]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-abyss text-ink">
      <Sidebar className="hidden w-56 shrink-0 lg:flex" />

      {isSidebarOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 cursor-pointer bg-black/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw]">
            <Sidebar className="flex w-full" onNavigate={() => setSidebarOpen(false)} />
            <button
              type="button"
              aria-label="Close navigation"
              className="absolute right-3 top-3.5 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-white/[0.05] hover:text-ink"
              onClick={() => setSidebarOpen(false)}
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>

      <AutonomyRuntimeTicker />
      <TutorialProvider />
      <ToastRegion />
      <WhatAmILookingAt />
      <OnboardingDialog />
      <TutorialOverlay />
      <ExplanationDialog />
    </div>
  );
}
