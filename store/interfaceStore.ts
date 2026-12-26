/**
 * Presentation-only interface state: mobile navigation drawer, workspace mode,
 * contextual panel tab, current object selection, analytical highlights,
 * proposed infrastructure preview, visualization layers, and onboarding flags.
 * No simulation values live here, and visualization layers never change the
 * engine or network state.
 */

import { create } from "zustand";
import type { AnalysisHighlight, ProposedInfrastructurePreview } from "@/types/analysis";
import type { OrbitalCongestionThresholds } from "@/types/environment";
import type { EntitySelection } from "@/types/simulation";
import { DEFAULT_PRESELECTED_SATELLITE_ID } from "@/lib/scenarios/scenarioRegistry";
import {
  DEFAULT_LAYER_VISIBILITY,
  type InspectorTabId,
  type LayerVisibility,
  type VisualizationLayerId,
  type WorkspaceMode,
} from "@/types/interface";

export const LAYER_PREFERENCES_STORAGE_KEY = "conflux:layer-preferences:v1";

function isLayerVisibility(value: unknown): value is Partial<LayerVisibility> {
  return typeof value === "object" && value !== null;
}

function readSavedLayers(): LayerVisibility | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAYER_PREFERENCES_STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isLayerVisibility(parsed)) return null;
    const result: LayerVisibility = { ...DEFAULT_LAYER_VISIBILITY };
    for (const key of Object.keys(DEFAULT_LAYER_VISIBILITY) as VisualizationLayerId[]) {
      const candidate = (parsed as Record<string, unknown>)[key];
      if (typeof candidate === "boolean") result[key] = candidate;
    }
    return result;
  } catch {
    return null;
  }
}

export interface InterfaceStore {
  /** Mobile navigation drawer visibility. Desktop sidebar is always shown. */
  isSidebarOpen: boolean;
  workspaceMode: WorkspaceMode;
  inspectorTab: InspectorTabId;
  selectedEntity: EntitySelection | null;
  /** Selected autonomous agent inspected through the contextual inspector. Presentation only. */
  selectedAgentId: string | null;
  /** Selected infrastructure group key (orbital plane). Presentation only. */
  selectedGroupKey: string | null;
  /** When true, the 3D scene highlights nodes in the latest event's impact set. */
  highlightAffected: boolean;
  /** Phase 5 analytical highlight shown in the 3D scene. */
  analysisHighlight: AnalysisHighlight | null;
  /** Phase 5 proposed/optimizer infrastructure preview shown in the 3D scene. */
  previewInfrastructure: ProposedInfrastructurePreview | null;
  /** Independent 3D visualization layers. Presentation only. */
  layerVisibility: LayerVisibility;
  /** True after the user has saved or reset layer preferences in this session. */
  hasSavedLayerPreferences: boolean;
  /** Optional user-defined orbital congestion thresholds; null uses scenario defaults. */
  congestionThresholds: OrbitalCongestionThresholds | null;
  /** True while the onboarding dialog is opened manually or automatically. */
  onboardingOpen: boolean;
  onboardingDismissed: boolean;
  /** Guided experiment selected in the Experiments catalog. */
  selectedGuidedTrackId: string | null;
  /** Concept explanation currently shown in the shared explanation dialog. */
  activeExplanationId: string | null;
  /** Persistent "What am I looking at?" help panel visibility. */
  whatAmILookingAtOpen: boolean;
  /** Monotonic counter; increments request a smooth camera recenter in the 3D scene. */
  viewResetNonce: number;
  setSidebarOpen(open: boolean): void;
  toggleSidebar(): void;
  setWorkspaceMode(mode: WorkspaceMode): void;
  setInspectorTab(tab: InspectorTabId): void;
  selectEntity(selection: EntitySelection | null): void;
  selectAgent(agentId: string | null): void;
  selectGroup(groupKey: string | null): void;
  setHighlightAffected(highlight: boolean): void;
  setAnalysisHighlight(highlight: AnalysisHighlight | null): void;
  setPreviewInfrastructure(preview: ProposedInfrastructurePreview | null): void;
  clearAnalysisVisuals(): void;
  setLayerVisible(layer: VisualizationLayerId, visible: boolean): void;
  applyLayerVisibility(partial: Partial<LayerVisibility>): void;
  toggleLayer(layer: VisualizationLayerId): void;
  saveLayerPreferences(): boolean;
  resetLayerPreferences(): void;
  applySavedLayerPreferences(): boolean;
  setCongestionThresholds(thresholds: OrbitalCongestionThresholds | null): void;
  resetCongestionThresholds(): void;
  setOnboardingOpen(open: boolean): void;
  dismissOnboarding(): void;
  reopenOnboarding(): void;
  setSelectedGuidedTrackId(trackId: string | null): void;
  openExplanation(explanationId: string): void;
  closeExplanation(): void;
  setWhatAmILookingAtOpen(open: boolean): void;
  toggleWhatAmILookingAt(): void;
  requestViewReset(): void;
}

export const useInterfaceStore = create<InterfaceStore>()((set) => ({
  isSidebarOpen: false,
  workspaceMode: "simulation",
  inspectorTab: "inspect",
  selectedEntity: { kind: "satellite", id: DEFAULT_PRESELECTED_SATELLITE_ID },
  selectedAgentId: null,
  selectedGroupKey: null,
  highlightAffected: true,
  analysisHighlight: null,
  previewInfrastructure: null,
  layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
  hasSavedLayerPreferences: false,
  congestionThresholds: null,
  onboardingOpen: false,
  onboardingDismissed: false,
  selectedGuidedTrackId: null,
  activeExplanationId: null,
  whatAmILookingAtOpen: false,
  viewResetNonce: 0,

  setSidebarOpen(open) {
    set({ isSidebarOpen: open });
  },

  toggleSidebar() {
    set((state) => ({ isSidebarOpen: !state.isSidebarOpen }));
  },

  setWorkspaceMode(mode) {
    set({ workspaceMode: mode, isSidebarOpen: false });
  },

  setInspectorTab(tab) {
    set({ inspectorTab: tab });
  },

  selectEntity(selection) {
    set({ selectedEntity: selection, selectedAgentId: null, selectedGroupKey: null });
  },

  selectAgent(agentId) {
    set({ selectedAgentId: agentId, selectedGroupKey: null });
  },

  selectGroup(groupKey) {
    set({ selectedGroupKey: groupKey, selectedAgentId: null });
  },

  setHighlightAffected(highlight) {
    set({ highlightAffected: highlight });
  },

  setAnalysisHighlight(highlight) {
    set({ analysisHighlight: highlight });
  },

  setPreviewInfrastructure(preview) {
    set({ previewInfrastructure: preview });
  },

  clearAnalysisVisuals() {
    set({ analysisHighlight: null, previewInfrastructure: null });
  },

  setLayerVisible(layer, visible) {
    set((state) => ({ layerVisibility: { ...state.layerVisibility, [layer]: visible } }));
  },

  applyLayerVisibility(partial) {
    set((state) => ({ layerVisibility: { ...state.layerVisibility, ...partial } }));
  },

  toggleLayer(layer) {
    set((state) => ({
      layerVisibility: { ...state.layerVisibility, [layer]: !state.layerVisibility[layer] },
    }));
  },

  saveLayerPreferences() {
    if (typeof window === "undefined") {
      return false;
    }
    try {
      window.localStorage.setItem(
        LAYER_PREFERENCES_STORAGE_KEY,
        JSON.stringify({ ...useInterfaceStore.getState().layerVisibility }),
      );
      set({ hasSavedLayerPreferences: true });
      return true;
    } catch {
      return false;
    }
  },

  resetLayerPreferences() {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(LAYER_PREFERENCES_STORAGE_KEY);
      } catch {
        // Storage can be blocked; resetting the in-memory layers still applies.
      }
    }
    set({
      layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
      hasSavedLayerPreferences: false,
    });
  },

  applySavedLayerPreferences() {
    const saved = readSavedLayers();
    if (saved === null) {
      set({ hasSavedLayerPreferences: false });
      return false;
    }
    set({ layerVisibility: saved, hasSavedLayerPreferences: true });
    return true;
  },

  setCongestionThresholds(thresholds) {
    set({ congestionThresholds: thresholds === null ? null : { ...thresholds } });
  },

  resetCongestionThresholds() {
    set({ congestionThresholds: null });
  },

  setOnboardingOpen(open) {
    set({ onboardingOpen: open });
  },

  dismissOnboarding() {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("conflux:onboarding-dismissed:v1", "1");
      } catch {
        // Ignore storage failures; the dialog still closes for this session.
      }
    }
    set({ onboardingOpen: false, onboardingDismissed: true });
  },

  reopenOnboarding() {
    set({ onboardingOpen: true });
  },

  setSelectedGuidedTrackId(trackId) {
    set({ selectedGuidedTrackId: trackId });
  },

  openExplanation(explanationId) {
    set({ activeExplanationId: explanationId });
  },

  closeExplanation() {
    set({ activeExplanationId: null });
  },

  setWhatAmILookingAtOpen(open) {
    set({ whatAmILookingAtOpen: open });
  },

  toggleWhatAmILookingAt() {
    set((state) => ({ whatAmILookingAtOpen: !state.whatAmILookingAtOpen }));
  },

  requestViewReset() {
    set((state) => ({ viewResetNonce: state.viewResetNonce + 1 }));
  },
}));
