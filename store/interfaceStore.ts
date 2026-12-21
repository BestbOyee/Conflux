/**
 * Presentation-only interface state: mobile navigation drawer and the current
 * object selection. No simulation values live here.
 */

import { create } from "zustand";
import type { EntitySelection } from "@/types/simulation";

export interface InterfaceStore {
  /** Mobile navigation drawer visibility. Desktop sidebar is always shown. */
  isSidebarOpen: boolean;
  selectedEntity: EntitySelection | null;
  /** When true, the 3D scene highlights nodes in the latest event's impact set. */
  highlightAffected: boolean;
  setSidebarOpen(open: boolean): void;
  toggleSidebar(): void;
  selectEntity(selection: EntitySelection | null): void;
  setHighlightAffected(highlight: boolean): void;
}

export const useInterfaceStore = create<InterfaceStore>()((set) => ({
  isSidebarOpen: false,
  selectedEntity: null,
  highlightAffected: true,

  setSidebarOpen(open) {
    set({ isSidebarOpen: open });
  },

  toggleSidebar() {
    set((state) => ({ isSidebarOpen: !state.isSidebarOpen }));
  },

  selectEntity(selection) {
    set({ selectedEntity: selection });
  },

  setHighlightAffected(highlight) {
    set({ highlightAffected: highlight });
  },
}));
